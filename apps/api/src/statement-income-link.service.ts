import { Injectable, Logger } from "@nestjs/common";
import { FinancialTransactionType, prisma, ReconciliationStatus } from "@bbos/database";
import { cleanTaxId } from "./bank-statement-itau";
import { FinanceService } from "./finance.service";
import { sameTaxId } from "./statement-matching";
import { pickLooseIncomes, wrongPayerLines, type LooseIncome } from "./statement-income-link";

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

  /**
   * Desfaz baixa do extrato feita no pedido de outro cliente (CNPJ/CPF do Pix
   * diferente do cliente do pedido). O título volta a ficar em aberto e cada Pix
   * vira entrada avulsa do pagador verdadeiro, que o sync abaixo liga ao pedido certo.
   */
  async repairWrongPayers(since: Date) {
    const payments = await prisma.payment.findMany({
      where: { idempotencyKey: { startsWith: "stmt:" }, accountsReceivableId: { not: null }, createdAt: { gte: since } },
      include: { accountsReceivable: { include: { customer: true, salesOrder: { select: { code: true } } } } },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    const keyOf = (key: string) => {
      const parts = key.split(":");
      return { accountId: parts[1] ?? "", externalId: parts.slice(2, -1).join(":") };
    };
    if (!payments.length) return 0;
    const lines = await prisma.bankTransaction.findMany({
      where: { OR: payments.map((p) => ({ financialAccountId: keyOf(p.idempotencyKey).accountId, externalId: keyOf(p.idempotencyKey).externalId })) },
    });
    let undone = 0;
    for (const payment of payments) {
      const receivable = payment.accountsReceivable!;
      const { accountId, externalId } = keyOf(payment.idempotencyKey);
      const line = lines.find((l) => l.financialAccountId === accountId && l.externalId === externalId);
      const lineTaxId = cleanTaxId(line?.reference ?? "");
      const owner = { amount: Number(payment.amount), receivableTaxId: cleanTaxId(receivable.customer.taxId ?? ""), receivableStatus: String(receivable.status), orderCode: receivable.salesOrder?.code ?? "" };
      // Só quando os dois documentos existem e são de empresas/pessoas diferentes.
      if (!line || !owner.receivableTaxId || !lineTaxId || sameTaxId(owner.receivableTaxId, lineTaxId)) continue;
      const siblings = await prisma.bankTransaction.findMany({
        where: { financialAccountId: accountId, transactionDate: line.transactionDate, reference: line.reference },
        include: { reconciliationItem: true },
      });
      const group = wrongPayerLines(owner, { taxId: lineTaxId }, siblings.map((s) => ({ id: s.id, amount: Number(s.amount), taxId: cleanTaxId(s.reference ?? ""), notes: s.reconciliationItem?.notes ?? "" })));
      if (!group) {
        this.logger.warn(`Baixa do extrato em cliente diferente não pôde ser desfeita sozinha (${owner.orderCode}).`);
        continue;
      }
      try {
        await prisma.$transaction(async (tx) => {
          const current = await tx.payment.findUnique({ where: { id: payment.id } });
          const ar = await tx.accountsReceivable.findUnique({ where: { id: receivable.id } });
          if (!current || !ar || String(ar.status) === "PAID") return;
          await tx.financialTransaction.deleteMany({ where: { paymentId: payment.id } });
          await tx.payment.delete({ where: { id: payment.id } });
          const open = Math.round((Number(ar.openAmount) + Number(payment.amount)) * 100) / 100;
          await tx.accountsReceivable.update({
            where: { id: ar.id },
            data: { openAmount: open, status: (open >= Number(ar.amount) ? "OPEN" : "PARTIALLY_PAID") as any, paymentDate: null },
          });
          for (const g of group) {
            const bank = siblings.find((s) => s.id === g.id)!;
            const income = await tx.financialTransaction.create({
              data: {
                companyId: payment.companyId,
                financialAccountId: accountId,
                type: FinancialTransactionType.RECEIPT,
                amount: bank.amount,
                category: "Venda sem pedido no BBOS",
                description: `${LEARN_PREFIX} · ${bank.counterparty || bank.description} · CNPJ/CPF ${g.taxId || "-"}`,
                occurredAt: bank.transactionDate,
              },
            });
            const item = bank.reconciliationItem;
            if (!item) continue;
            await tx.reconciliationItem.update({
              where: { id: item.id },
              data: { financialTransactionId: income.id, customerId: null, notes: `Baixa desfeita: o Pix não era do cliente de ${owner.orderCode} · aguardando o pedido certo` },
            });
            await tx.reconciliationEvent.create({
              data: {
                companyId: payment.companyId,
                reconciliationItemId: item.id,
                financialTransactionId: income.id,
                statusFrom: item.status,
                statusTo: ReconciliationStatus.MATCHED,
                matchedAmount: bank.amount,
                difference: 0,
                action: "STATEMENT_WRONG_PAYER_UNDONE",
                actor: "BBOS (extrato automático)",
              },
            });
          }
          undone++;
        });
        this.logger.log(`Baixa do extrato desfeita: ${owner.orderCode} recebeu Pix de outro cliente.`);
      } catch (error) {
        this.logger.warn(`Falha ao desfazer baixa do extrato (${owner.orderCode}): ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return undone;
  }

  /** Roda a cada 5 minutos: pedidos em aberto cujo Pix já entrou pelo extrato recebem a baixa sozinhos. */
  async sync(now = new Date(), force = false) {
    if (!force && now.getTime() < this.nextSyncAt) return 0;
    this.nextSyncAt = now.getTime() + SYNC_INTERVAL_MS;
    const since = new Date(now.getTime() - 120 * 86_400_000);
    await this.repairWrongPayers(since).catch((error) => this.logger.warn(`Revisão das baixas do extrato falhou: ${error instanceof Error ? error.message : String(error)}`));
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
