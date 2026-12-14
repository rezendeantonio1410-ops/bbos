import { Injectable, Logger } from "@nestjs/common";
import { FinancialTransactionType, prisma } from "@bbos/database";
import { cleanTaxId } from "./bank-statement-itau";
import { FinanceService } from "./finance.service";
import { pickLooseIncomes, type LooseIncome } from "./statement-income-link";

const LEARN_PREFIX = "Extrato bancário";
const SYNC_INTERVAL_MS = 5 * 60_000;
const OPEN = ["OPEN", "PARTIALLY_PAID", "OVERDUE"];

/**
 * Pix que entrou pelo extrato antes de o pedido existir ("venda sem pedido")
 * vira a baixa do pedido sozinho: mesmo cliente e soma exata do valor em aberto.
 */
@Injectable()
export class StatementIncomeLinkService {
  private readonly logger = new Logger(StatementIncomeLinkService.name);
  private nextSyncAt = 0;

  constructor(private readonly finance: FinanceService) {}

  private async looseIncomes(companyId: string, since: Date) {
    const rows = await prisma.financialTransaction.findMany({
      where: { companyId, type: FinancialTransactionType.RECEIPT, paymentId: null, description: { startsWith: LEARN_PREFIX }, occurredAt: { gte: since } },
      select: { id: true, amount: true, occurredAt: true, description: true },
      take: 500,
    });
    return rows.map((r): LooseIncome => ({ id: r.id, amount: Number(r.amount), occurredAt: r.occurredAt.toISOString(), description: r.description }));
  }

  private async openReceivable(companyId: string, orderId: string) {
    return prisma.accountsReceivable.findFirst({
      where: { companyId, salesOrderId: orderId, status: { in: OPEN as any }, openAmount: { gt: 0 } },
      include: { customer: true, salesOrder: { select: { createdAt: true } } },
      orderBy: { dueDate: "asc" },
    });
  }

  private pick(receivable: NonNullable<Awaited<ReturnType<StatementIncomeLinkService["openReceivable"]>>>, incomes: LooseIncome[]) {
    const around = receivable.salesOrder?.createdAt ?? receivable.createdAt;
    const since = around.getTime() - 30 * 86_400_000;
    return pickLooseIncomes(
      incomes.filter((i) => Date.parse(i.occurredAt) >= since),
      {
        taxId: cleanTaxId(receivable.customer.taxId ?? ""),
        names: [receivable.customer.name, receivable.customer.legalName, receivable.customer.tradeName].filter((n): n is string => Boolean(n)),
      },
      Number(receivable.openAmount),
      around.toISOString(),
    );
  }

  async findForOrder(companyId: string, orderId: string) {
    const receivable = await this.openReceivable(companyId, orderId);
    if (!receivable) return { openAmount: 0, incomes: [] as LooseIncome[] };
    const since = new Date((receivable.salesOrder?.createdAt ?? receivable.createdAt).getTime() - 30 * 86_400_000);
    return { openAmount: Number(receivable.openAmount), incomes: this.pick(receivable, await this.looseIncomes(companyId, since)) };
  }

  /** Cada Pix vira recebimento do título (mesma conta e data); a linha do extrato aponta para ele; a entrada avulsa sai. */
  async link(companyId: string, orderId: string, recordedBy: string, incomes?: LooseIncome[]) {
    const receivable = await this.openReceivable(companyId, orderId);
    if (!receivable) return { linked: 0, amount: 0 };
    const picked = incomes ?? (await this.findForOrder(companyId, orderId)).incomes;
    if (!picked.length) return { linked: 0, amount: 0 };
    const full = await prisma.financialTransaction.findMany({ where: { id: { in: picked.map((p) => p.id) }, companyId, paymentId: null } });
    let amount = 0;
    for (const income of full) {
      const date = income.occurredAt.toISOString().slice(0, 10).split("-").reverse().join("/");
      const result = await this.finance.receive(receivable.id, {
        financialAccountId: income.financialAccountId,
        amount: Number(income.amount),
        paidAt: income.occurredAt.toISOString(),
        method: "PIX",
        notes: `Baixa pelo extrato de ${date} (Pix recebido antes do pedido)`,
        idempotencyKey: `stmt-link:${income.id}`,
        recordedBy,
      }, companyId);
      const receipt = await prisma.financialTransaction.findFirst({ where: { paymentId: result.payment.id } });
      const item = await prisma.reconciliationItem.findFirst({ where: { financialTransactionId: income.id } });
      await prisma.$transaction([
        ...(item ? [prisma.reconciliationItem.update({ where: { id: item.id }, data: { financialTransactionId: null } })] : []),
        prisma.financialTransaction.delete({ where: { id: income.id } }),
        ...(item && receipt
          ? [prisma.reconciliationItem.update({
              where: { id: item.id },
              data: { financialTransactionId: receipt.id, customerId: receivable.customerId, notes: "Baixa do pedido · substitui a entrada avulsa" },
            })]
          : []),
      ]);
      amount += Number(income.amount);
    }
    return { linked: full.length, amount };
  }

  /** Roda a cada 5 minutos: pedidos em aberto cujo Pix já entrou pelo extrato recebem a baixa sozinhos. */
  async sync(now = new Date(), force = false) {
    if (!force && now.getTime() < this.nextSyncAt) return 0;
    this.nextSyncAt = now.getTime() + SYNC_INTERVAL_MS;
    const since = new Date(now.getTime() - 120 * 86_400_000);
    const companies = await prisma.financialTransaction.findMany({
      where: { type: FinancialTransactionType.RECEIPT, paymentId: null, description: { startsWith: LEARN_PREFIX }, occurredAt: { gte: since } },
      distinct: ["companyId"],
      select: { companyId: true },
    });
    let linked = 0;
    for (const { companyId } of companies) {
      const incomes = await this.looseIncomes(companyId, since);
      if (!incomes.length) continue;
      const receivables = await prisma.accountsReceivable.findMany({
        where: { companyId, salesOrderId: { not: null }, status: { in: OPEN as any }, openAmount: { gt: 0 }, createdAt: { gte: since } },
        include: { customer: true, salesOrder: { select: { createdAt: true } } },
        orderBy: { createdAt: "asc" },
        take: 300,
      });
      const used = new Set<string>();
      for (const receivable of receivables) {
        const picked = this.pick(receivable, incomes.filter((i) => !used.has(i.id)));
        if (!picked.length) continue;
        picked.forEach((i) => used.add(i.id));
        try {
          const result = await this.link(companyId, receivable.salesOrderId!, "BBOS (extrato automático)", picked);
          linked += result.linked;
        } catch (error) {
          this.logger.warn(`Baixa automática pelo extrato falhou: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
    return linked;
  }
}
