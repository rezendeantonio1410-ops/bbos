import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import {
  FinancialTransactionType,
  Prisma,
  prisma,
  ReceivableStatus,
} from "@bbos/database";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { SalesOrderPaymentsService } from "./sales-order-payments.service";
import { releaseSalesCommission } from "./sales-commission";
import { belongsToBankLine, reopenReceivable, settleReceivable } from "./group-payer-settlement";
import { planFixes, type FixLine, type FixManual, type FixReceivable } from "./reconciliation-fixes";

const normalize = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

@Controller("finance/reconciliation-assisted")
export class FinanceAssistedReconciliationController {
  private readonly db = prisma;

  constructor(
    private readonly auth: AuthService,
    private readonly salesOrderPayments: SalesOrderPaymentsService,
  ) {}

  private async actor(req: Request) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  private async context(id: string, companyId: string) {
    const item = await this.db.reconciliationItem.findFirst({
      where: { id, companyId },
      include: { bankTransaction: true },
    });
    if (!item)
      throw new BadRequestException("Item de conciliação não encontrado.");
    if (!item.bankTransactionId || !item.bankTransaction)
      throw new BadRequestException(
        "Este item não nasceu de uma movimentação bancária.",
      );
    if (item.direction !== "IN" || item.bankTransaction.direction !== "CREDIT")
      throw new BadRequestException(
        "A baixa assistida de clientes exige um crédito bancário de entrada.",
      );
    if (item.financialTransactionId)
      throw new BadRequestException(
        "Este item já está vinculado a um lançamento financeiro.",
      );
    return item;
  }

  private async candidatesFor(id: string, companyId: string) {
    const item = await this.context(id, companyId);
    const bankTransaction = item.bankTransaction;
    if (!bankTransaction)
      throw new BadRequestException(
        "Movimentação bancária inválida para baixa assistida.",
      );

    const rows = await this.db.accountsReceivable.findMany({
      where: {
        companyId,
        status: { notIn: [ReceivableStatus.PAID, ReceivableStatus.CANCELLED] },
        openAmount: item.amount,
      },
      include: { customer: true, salesOrder: true },
      orderBy: { dueDate: "asc" },
      take: 20,
    });

    const haystack = normalize(
      [
        item.documentReference,
        item.counterpartyName,
        item.description,
        bankTransaction.reference,
        bankTransaction.counterparty,
        bankTransaction.description,
      ]
        .filter(Boolean)
        .join(" "),
    );

    const candidates = rows
      .map((receivable) => {
        const orderCode = normalize(receivable.salesOrder?.code);
        const orderNumber = normalize(receivable.salesOrder?.orderNumber);
        const customer = normalize(receivable.customer.name);
        const referenceMatch = Boolean(
          (orderCode && haystack.includes(orderCode)) ||
          (orderNumber && haystack.includes(orderNumber)),
        );
        const customerMatch = Boolean(
          customer &&
          (haystack.includes(customer) ||
            customer
              .split(" ")
              .filter((part) => part.length >= 4)
              .some((part) => haystack.includes(part))),
        );
        const daysFromDue = Math.abs(
          Math.round(
            (item.occurredAt.getTime() - receivable.dueDate.getTime()) /
              86400000,
          ),
        );
        const dateMatch = daysFromDue <= 30;
        const score =
          60 +
          (referenceMatch ? 30 : 0) +
          (customerMatch ? 20 : 0) +
          (dateMatch ? 10 : 0);
        const strong = referenceMatch || (customerMatch && dateMatch);
        return {
          receivableId: receivable.id,
          customerId: receivable.customerId,
          customer: receivable.customer.name,
          salesOrderId: receivable.salesOrderId,
          orderNumber:
            receivable.salesOrder?.orderNumber ??
            receivable.salesOrder?.code ??
            null,
          dueDate: receivable.dueDate,
          amount: Number(receivable.amount),
          openAmount: Number(receivable.openAmount),
          referenceMatch,
          customerMatch,
          dateMatch,
          score,
          strong,
        };
      })
      .sort((a, b) => b.score - a.score);

    const strong = candidates.filter((candidate) => candidate.strong);
    const autoEligible = strong.length === 1;
    return {
      item: {
        id: item.id,
        bankTransactionId: item.bankTransactionId,
        occurredAt: item.occurredAt,
        amount: Number(item.amount),
        description: item.description,
        counterparty: item.counterpartyName ?? bankTransaction.counterparty,
        reference: item.documentReference ?? bankTransaction.reference,
      },
      autoEligible,
      reason: autoEligible
        ? "Há um único título com valor exato e identificação forte."
        : strong.length > 1
          ? "Mais de um título possui identificação forte; decisão humana necessária."
          : "Nenhum título possui identificação forte suficiente para baixa automática.",
      candidates,
    };
  }

  /**
   * Acertos sugeridos: pagamentos no lugar errado que o sistema já sabe
   * consertar (Pix contado duas vezes, parcela lançada como venda sem pedido,
   * linha solta com a baixa ainda no pedido). Só lê; cada acerto é aplicado
   * pelo POST :id/group-payer com o corpo indicado.
   */
  @Get("fixes")
  async fixes(@Req() req: Request) {
    const actor = await this.actor(req);
    const companyId = actor.companyId;
    const since = new Date(Date.now() - 120 * 86_400_000);
    const iso = (date: Date) => date.toISOString().slice(0, 10);
    const label = (order: { code: string; orderNumber: string | null } | null | undefined, fallback: string) =>
      order?.code ?? order?.orderNumber ?? fallback;
    const cleanTax = (value: string | null | undefined) => String(value ?? "").replace(/[^0-9A-Z]/gi, "").toUpperCase();
    // Pedido feito pelo parceiro no portal (ex.: distribuidor para o cliente final) costuma ser pago pelo parceiro.
    const payerInclude = {
      payerCustomer: { select: { name: true, taxId: true } },
      createdByStorefrontPartner: { select: { name: true, legalName: true, taxId: true } },
    } as const;
    type PayerOrder = { payerCustomer: { name: string; taxId: string | null } | null; createdByStorefrontPartner: { name: string; legalName: string | null; taxId: string | null } | null } | null | undefined;
    const payersOf = (order: PayerOrder) => [
      ...(order?.payerCustomer ? [{ name: order.payerCustomer.name, taxId: cleanTax(order.payerCustomer.taxId) }] : []),
      ...(order?.createdByStorefrontPartner
        ? [{ name: order.createdByStorefrontPartner.legalName ?? order.createdByStorefrontPartner.name, taxId: cleanTax(order.createdByStorefrontPartner.taxId) }]
        : []),
    ];

    const manualRows = await this.db.payment.findMany({
      where: {
        companyId,
        paidAt: { gte: since },
        accountsReceivableId: { not: null },
        OR: [
          { idempotencyKey: { startsWith: "sales-order:manual-pix:" } },
          { idempotencyKey: { startsWith: "storefront-payment:" } },
        ],
        transaction: { is: { reconciliationItem: { is: null } } },
      },
      include: { accountsReceivable: { include: { salesOrder: { include: payerInclude }, customer: true } } },
      take: 200,
    });
    const manual: FixManual[] = manualRows.map((row) => ({
      paymentId: row.id,
      receivableId: row.accountsReceivableId!,
      label: label(row.accountsReceivable?.salesOrder, "pedido"),
      customer: row.accountsReceivable?.customer.name ?? "",
      taxId: cleanTax(row.accountsReceivable?.customer.taxId),
      payers: payersOf(row.accountsReceivable?.salesOrder),
      amount: Number(row.amount),
      paidAt: iso(row.paidAt),
    }));
    const manualCents = new Set(manual.map((m) => Math.round(m.amount * 100)));

    const items = await this.db.reconciliationItem.findMany({
      where: {
        companyId,
        direction: "IN",
        bankTransactionId: { not: null },
        occurredAt: { gte: since },
        status: { not: "IGNORED" },
      },
      include: { bankTransaction: true, financialTransaction: true },
      orderBy: { occurredAt: "asc" },
      take: 1500,
    });
    const lines: FixLine[] = [];
    for (const item of items) {
      const amountCents = Math.round(Number(item.amount) * 100);
      const ft = item.financialTransaction;
      const loose = Boolean(ft && !ft.paymentId && ft.type === FinancialTransactionType.RECEIPT && ft.category === "Venda sem pedido no BBOS");
      const open = item.status !== "MATCHED";
      // Só abre o contexto (consultas extras) das linhas que podem virar acerto.
      if (!open && !loose && !manualCents.has(amountCents)) continue;
      let current: FixLine["current"] = [];
      let relink: FixLine["relink"] = null;
      try {
        const context = await this.groupContext(item.id, companyId);
        current = context.payments
          .filter((payment) => payment.accountsReceivableId)
          .map((payment) => ({
            receivableId: payment.accountsReceivableId!,
            label: label(payment.accountsReceivable?.salesOrder, "pedido"),
            amount: Number(payment.amount),
          }));
        const back = await this.relinkCandidate(this.db, context.item, context.payments);
        if (back) relink = { label: current[0]?.label ?? "pedido", customer: context.payments[0]?.accountsReceivable?.customer?.name ?? null };
      } catch {
        continue; // linha usada em conta a pagar ou lançada de outro jeito: fica para a pessoa
      }
      const meta = (item.bankTransaction?.rawMetadata ?? {}) as { taxId?: string };
      lines.push({
        id: item.id,
        amount: Number(item.amount),
        occurredAt: iso(item.occurredAt),
        status: item.status,
        taxId: String(meta.taxId ?? "").replace(/[^0-9A-Z]/gi, "").toUpperCase(),
        counterparty: item.counterpartyName ?? item.bankTransaction?.counterparty ?? item.description,
        current,
        loose,
        relink,
      });
    }

    const receivableRows = await this.db.accountsReceivable.findMany({
      where: { companyId, status: { notIn: [ReceivableStatus.PAID, ReceivableStatus.CANCELLED] }, openAmount: { gt: 0 } },
      include: { customer: true, salesOrder: { include: payerInclude } },
      take: 500,
    });
    const receivables: FixReceivable[] = receivableRows.map((row) => ({
      id: row.id,
      label: label(row.salesOrder, "título"),
      customer: row.customer.name,
      taxId: cleanTax(row.customer.taxId),
      payers: payersOf(row.salesOrder),
      open: Number(row.openAmount),
      total: Number(row.amount),
      dueDate: iso(row.dueDate),
    }));

    const byId = new Map(items.map((item) => [item.id, item]));
    return planFixes({ lines, manual, receivables }).map((fix) => {
      const item = byId.get(fix.itemId)!;
      return { ...fix, amount: Number(item.amount), occurredAt: item.occurredAt };
    });
  }

  @Get(":id/candidates")
  async candidates(@Param("id") id: string, @Req() req: Request) {
    const actor = await this.actor(req);
    return this.candidatesFor(id, actor.companyId);
  }

  @Post(":id/settle")
  async settle(@Param("id") id: string, @Req() req: Request) {
    const actor = await this.actor(req);
    const preview = await this.candidatesFor(id, actor.companyId);
    const target = preview.candidates.filter((candidate) => candidate.strong);
    if (!preview.autoEligible || target.length !== 1)
      throw new BadRequestException({
        code: "RECONCILIATION_REQUIRES_REVIEW",
        message: preview.reason,
        candidates: preview.candidates,
      });

    const receivableId = target[0]!.receivableId;
    return this.db.$transaction(
      async (tx) => {
        const itemRows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "ReconciliationItem" WHERE id=${id} AND "companyId"=${actor.companyId} FOR UPDATE
        `;
        if (!itemRows.length)
          throw new BadRequestException("Item de conciliação não encontrado.");
        const item = await tx.reconciliationItem.findUnique({
          where: { id },
          include: { bankTransaction: true },
        });
        if (!item || !item.bankTransactionId || !item.bankTransaction)
          throw new BadRequestException(
            "Movimentação bancária inválida para baixa assistida.",
          );
        if (item.financialTransactionId)
          return {
            idempotent: true,
            reconciliationItemId: id,
            financialTransactionId: item.financialTransactionId,
          };

        const bankTransaction = item.bankTransaction;

        await tx.$queryRaw`SELECT id FROM "AccountsReceivable" WHERE id=${receivableId} FOR UPDATE`;
        const receivable = await tx.accountsReceivable.findFirst({
          where: { id: receivableId, companyId: actor.companyId },
        });
        if (!receivable)
          throw new BadRequestException("Conta a receber não encontrada.");
        if (Number(receivable.openAmount) !== Number(item.amount))
          throw new BadRequestException(
            "O saldo do título mudou; refaça a análise antes da baixa.",
          );
        if (
          receivable.status === ReceivableStatus.PAID ||
          receivable.status === ReceivableStatus.CANCELLED
        )
          throw new BadRequestException(
            "O título não está mais disponível para baixa.",
          );

        const idempotencyKey = `BANK_RECEIPT:${item.bankTransactionId}`;
        const existingPayment = await tx.payment.findUnique({
          where: { idempotencyKey },
        });
        if (existingPayment) {
          const existingTransaction = await tx.financialTransaction.findUnique({
            where: { paymentId: existingPayment.id },
          });
          return {
            idempotent: true,
            reconciliationItemId: id,
            paymentId: existingPayment.id,
            financialTransactionId: existingTransaction?.id ?? null,
          };
        }

        const payment = await tx.payment.create({
          data: {
            companyId: actor.companyId,
            accountsReceivableId: receivable.id,
            financialAccountId: bankTransaction.financialAccountId,
            amount: item.amount,
            paidAt: item.occurredAt,
            method: "BANK_RECONCILIATION",
            notes: `Baixa automática assistida pela conciliação ${item.id}`,
            idempotencyKey,
          },
        });
        const transaction = await tx.financialTransaction.create({
          data: {
            companyId: actor.companyId,
            financialAccountId: bankTransaction.financialAccountId,
            paymentId: payment.id,
            type: FinancialTransactionType.RECEIPT,
            amount: item.amount,
            category: "RECEBIMENTO",
            description: `Recebimento conciliado ${receivable.id}`,
            occurredAt: item.occurredAt,
          },
        });
        await tx.accountsReceivable.update({
          where: { id: receivable.id },
          data: {
            openAmount: 0,
            status: ReceivableStatus.PAID,
            paymentDate: item.occurredAt,
          },
        });
        if (receivable.salesOrderId) {
          await releaseSalesCommission(tx, {
            salesOrderId: receivable.salesOrderId,
            paidAt: item.occurredAt,
          });
        }
        await tx.reconciliationItem.update({
          where: { id: item.id },
          data: {
            financialTransactionId: transaction.id,
            matchedAmount: item.amount,
            difference: 0,
            status: "MATCHED",
            matchedAt: new Date(),
            customerId: receivable.customerId,
          },
        });
        await tx.bankTransaction.update({
          where: { id: item.bankTransactionId },
          data: { reconciliationStatus: "MATCHED" },
        });
        await tx.reconciliationEvent.create({
          data: {
            companyId: actor.companyId,
            reconciliationItemId: item.id,
            financialTransactionId: transaction.id,
            statusFrom: item.status,
            statusTo: "MATCHED",
            matchedAmount: item.amount,
            difference: 0,
            action: "ASSISTED_RECEIVABLE_SETTLEMENT",
            actor: actor.name,
          },
        });
        return {
          idempotent: false,
          reconciliationItemId: item.id,
          receivableId: receivable.id,
          paymentId: payment.id,
          financialTransactionId: transaction.id,
          status: "MATCHED",
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  /** Desfaz as baixas que esta linha do extrato fez (os títulos voltam a ficar em aberto) e apaga a entrada avulsa. */
  private async undoLine(
    tx: Prisma.TransactionClient,
    payments: Array<{ id: string; amount: Prisma.Decimal | number; accountsReceivableId: string | null }>,
    loose: { id: string } | null,
  ) {
    const undone: string[] = [];
    for (const payment of payments) {
      await tx.$queryRaw`SELECT id FROM "AccountsReceivable" WHERE id=${payment.accountsReceivableId} FOR UPDATE`;
      const old = await tx.accountsReceivable.findUnique({
        where: { id: payment.accountsReceivableId! },
        include: { salesOrder: true },
      });
      if (!old) continue;
      if (old.status === ReceivableStatus.PAID && old.salesOrder?.brokerId)
        throw new BadRequestException(
          `O pedido ${old.salesOrder.code} já liberou comissão de representante. Corrija pelo Contas a receber.`,
        );
      await tx.financialTransaction.deleteMany({ where: { paymentId: payment.id } });
      await tx.payment.delete({ where: { id: payment.id } });
      const reopened = reopenReceivable(
        { amount: Number(old.amount), openAmount: Number(old.openAmount) },
        Number(payment.amount),
      );
      await tx.accountsReceivable.update({
        where: { id: old.id },
        data: { openAmount: reopened.openAmount, status: reopened.status as ReceivableStatus, paymentDate: null },
      });
      undone.push(old.salesOrder?.code ?? old.salesOrder?.orderNumber ?? old.id);
    }
    if (loose) await tx.financialTransaction.delete({ where: { id: loose.id } });
    return undone;
  }

  /**
   * Pix já lançado à mão no pedido (botão "Confirmar Pix" do pedido) e ainda
   * sem linha do extrato: mesmo valor, até 7 dias de diferença.
   */
  private async manualPaymentsFor(
    tx: Prisma.TransactionClient,
    companyId: string,
    item: { amount: Prisma.Decimal | number; occurredAt: Date; financialAccountId?: string | null },
  ) {
    const day = 86_400_000;
    const rows = await tx.payment.findMany({
      where: {
        companyId,
        OR: [
          { idempotencyKey: { startsWith: "sales-order:manual-pix:" } },
          // Pedido da loja pago por Pix na chave CNPJ e confirmado à mão.
          ...(item.financialAccountId
            ? [{ idempotencyKey: { startsWith: "storefront-payment:" }, financialAccountId: item.financialAccountId }]
            : []),
        ],
        amount: Number(item.amount),
        paidAt: { gte: new Date(item.occurredAt.getTime() - 7 * day), lte: new Date(item.occurredAt.getTime() + 7 * day) },
        accountsReceivableId: { not: null },
        transaction: { is: { reconciliationItem: { is: null } } },
      },
      include: { accountsReceivable: { include: { salesOrder: true, customer: true } }, transaction: true },
      orderBy: { paidAt: "asc" },
      take: 20,
    });
    return rows.filter((row) => row.transaction && row.accountsReceivable);
  }

  /**
   * Linha que ficou pendente (alguém clicou em "Desfazer") mas cuja baixa no
   * pedido continua lá: basta ligar de novo a linha a esse pagamento.
   */
  private async relinkCandidate(
    tx: Prisma.TransactionClient,
    item: { id: string; status: string; amount: Prisma.Decimal | number; financialTransactionId: string | null },
    payments: Array<{ id: string; amount: Prisma.Decimal | number; transaction: { id: string } | null }>,
  ) {
    if (item.status === "MATCHED" || item.status === "IGNORED" || item.financialTransactionId) return null;
    if (payments.length !== 1) return null;
    const payment = payments[0];
    if (!payment?.transaction) return null;
    if (Math.round(Number(payment.amount) * 100) !== Math.round(Number(item.amount) * 100)) return null;
    const taken = await tx.reconciliationItem.findFirst({
      where: { financialTransactionId: payment.transaction.id, id: { not: item.id } },
      select: { id: true },
    });
    return taken ? null : payment;
  }

  /**
   * Pedidos da loja pagos por Pix na chave CNPJ que ainda esperam a
   * conferência: mesmo valor, feitos até 10 dias antes da linha do extrato.
   */
  private async storefrontPixFor(
    tx: Prisma.TransactionClient,
    companyId: string,
    item: { amount: Prisma.Decimal | number; occurredAt: Date },
  ) {
    const day = 86_400_000;
    const cents = Math.round(Number(item.amount) * 100);
    return tx.$queryRaw<Array<{ salesOrderId: string; code: string; customer: string | null; totalCents: number; createdAt: Date }>>`
      SELECT so.id AS "salesOrderId", sfo.code, sfo.delivery->>'name' AS customer,
             sfo."totalCents" AS "totalCents", sfo."createdAt" AS "createdAt"
        FROM "StorefrontOrder" sfo
        JOIN "SalesOrder" so ON so.code=sfo.code AND so."companyId"=sfo."companyId"
       WHERE sfo."companyId"=${companyId}
         AND sfo."paymentProvider"='PIX_CNPJ'
         AND sfo.status='AWAITING_PAYMENT'
         AND sfo."totalCents"=${cents}
         AND sfo."createdAt" BETWEEN ${new Date(item.occurredAt.getTime() - 10 * day)} AND ${new Date(item.occurredAt.getTime() + 2 * day)}
       ORDER BY sfo."createdAt" DESC
       LIMIT 10`;
  }

  /** Linha de entrada do extrato com o que ela já quitou (para trocar o pedido). */
  private async groupContext(id: string, companyId: string, tx: Prisma.TransactionClient = this.db) {
    const item = await tx.reconciliationItem.findFirst({
      where: { id, companyId },
      include: { bankTransaction: true, financialTransaction: true },
    });
    if (!item) throw new BadRequestException("Item de conciliação não encontrado.");
    const bank = item.bankTransaction;
    if (!bank || item.direction !== "IN" || bank.direction !== "CREDIT")
      throw new BadRequestException("Escolha uma entrada do extrato do banco.");
    const candidates = await tx.payment.findMany({
      where: {
        companyId,
        OR: [
          { idempotencyKey: `BANK_RECEIPT:${bank.id}` },
          { idempotencyKey: { startsWith: `GROUP_PAYER:${bank.id}:` } },
          ...(bank.externalId
            ? [{ idempotencyKey: { startsWith: `stmt:${bank.financialAccountId}:${bank.externalId}:` } }]
            : []),
          ...(item.financialTransaction?.paymentId ? [{ id: item.financialTransaction.paymentId }] : []),
        ],
      },
      include: { accountsReceivable: { include: { salesOrder: true, customer: true } }, transaction: true },
    });
    const payments = candidates.filter(
      (payment) =>
        payment.id === item.financialTransaction?.paymentId ||
        belongsToBankLine(payment.idempotencyKey, bank),
    );
    if (payments.some((payment) => !payment.accountsReceivableId))
      throw new BadRequestException(
        "Esta entrada já foi usada para pagar uma conta a pagar. Corrija pelo Contas a pagar.",
      );
    // Entrada avulsa (sem pedido) que será trocada pela baixa do pedido certo.
    const loose =
      item.financialTransaction && !item.financialTransaction.paymentId
        ? item.financialTransaction
        : null;
    if (loose && loose.type !== FinancialTransactionType.RECEIPT && loose.type !== FinancialTransactionType.TRANSFER_IN)
      throw new BadRequestException("Esta entrada está lançada de outro jeito; desfaça antes.");
    return { item, bank, payments, loose };
  }

  /** Pedidos em aberto (de qualquer cliente) que este Pix pode pagar. */
  @Get(":id/group-payer")
  async groupPayerOptions(@Param("id") id: string, @Req() req: Request) {
    const actor = await this.actor(req);
    const { item, payments } = await this.groupContext(id, actor.companyId);
    const amount = Number(item.amount);
    const current = payments.map((payment) => ({
      receivableId: payment.accountsReceivableId,
      orderNumber:
        payment.accountsReceivable?.salesOrder?.code ??
        payment.accountsReceivable?.salesOrder?.orderNumber ??
        null,
      customer: payment.accountsReceivable?.customer?.name ?? null,
      amount: Number(payment.amount),
    }));
    const currentIds = new Set(current.map((entry) => entry.receivableId));
    const rows = await this.db.accountsReceivable.findMany({
      where: {
        companyId: actor.companyId,
        status: { notIn: [ReceivableStatus.PAID, ReceivableStatus.CANCELLED] },
        openAmount: { gte: amount },
      },
      include: { customer: true, salesOrder: true },
      orderBy: { dueDate: "asc" },
      take: 200,
    });
    const options = rows
      .filter((row) => !currentIds.has(row.id))
      .map((row) => ({
        receivableId: row.id,
        orderNumber: row.salesOrder?.code ?? row.salesOrder?.orderNumber ?? null,
        customer: row.customer.name,
        dueDate: row.dueDate,
        openAmount: Number(row.openAmount),
        exact: Number(row.openAmount) === amount,
      }))
      .sort((a, b) => Number(b.exact) - Number(a.exact));
    const manual = (await this.manualPaymentsFor(this.db, actor.companyId, item)).map((row) => ({
      paymentId: row.id,
      orderNumber: row.accountsReceivable!.salesOrder?.code ?? row.accountsReceivable!.salesOrder?.orderNumber ?? null,
      customer: row.accountsReceivable!.customer.name,
      paidAt: row.paidAt,
      amount: Number(row.amount),
    }));
    const storefront = payments.length
      ? []
      : (await this.storefrontPixFor(this.db, actor.companyId, item)).map((row) => ({
          salesOrderId: row.salesOrderId,
          orderNumber: row.code,
          customer: row.customer?.trim() || null,
          createdAt: row.createdAt,
          amount: Number(row.totalCents) / 100,
        }));
    const back = await this.relinkCandidate(this.db, item, payments);
    const relink = back
      ? {
          paymentId: back.id,
          orderNumber: current[0]?.orderNumber ?? null,
          customer: current[0]?.customer ?? null,
          amount: Number(back.amount),
        }
      : null;
    return {
      item: {
        id: item.id,
        status: item.status,
        amount,
        occurredAt: item.occurredAt,
        description: item.description,
        counterparty: item.counterpartyName,
      },
      current,
      options,
      manual,
      relink,
      storefront,
    };
  }

  /**
   * Pago por empresa do grupo: o Pix quita o pedido escolhido. Se ele já tinha
   * quitado outro pedido, essa baixa é desfeita e o título volta a ficar em aberto.
   */
  @Post(":id/group-payer")
  async groupPayerSettle(
    @Param("id") id: string,
    @Body() body: { receivableId?: string; paymentId?: string; relink?: boolean; storefrontSalesOrderId?: string },
    @Req() req: Request,
  ) {
    const actor = await this.actor(req);
    const storefrontSalesOrderId = String(body?.storefrontSalesOrderId ?? "").trim();
    if (storefrontSalesOrderId) return this.confirmStorefrontPix(id, storefrontSalesOrderId, actor);
    if (body?.relink === true) return this.relinkLine(id, actor);
    const manualPaymentId = String(body?.paymentId ?? "").trim();
    if (manualPaymentId) return this.linkManualPayment(id, manualPaymentId, actor);
    const receivableId = String(body?.receivableId ?? "").trim();
    if (!receivableId) throw new BadRequestException("Escolha o pedido que este Pix pagou.");
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "ReconciliationItem" WHERE id=${id} AND "companyId"=${actor.companyId} FOR UPDATE`;
        const { item, bank, payments, loose } = await this.groupContext(id, actor.companyId, tx);
        const amount = Number(item.amount);
        if (payments.some((payment) => payment.accountsReceivableId === receivableId))
          throw new BadRequestException("Este Pix já está no pedido escolhido.");
        const paidBefore = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
        if (payments.length && Math.round(paidBefore * 100) !== Math.round(amount * 100))
          throw new BadRequestException(
            "Este Pix foi dividido entre mais de um pedido. Corrija pelo Contas a receber.",
          );

        // 1. Desfaz a baixa anterior (o título volta a ficar em aberto).
        const undone = await this.undoLine(tx, payments, loose);

        // 2. Baixa no pedido escolhido.
        await tx.$queryRaw`SELECT id FROM "AccountsReceivable" WHERE id=${receivableId} FOR UPDATE`;
        const target = await tx.accountsReceivable.findFirst({
          where: { id: receivableId, companyId: actor.companyId },
          include: { salesOrder: true },
        });
        if (!target) throw new BadRequestException("Pedido não encontrado.");
        if (target.status === ReceivableStatus.PAID || target.status === ReceivableStatus.CANCELLED)
          throw new BadRequestException("Este pedido não está mais em aberto.");
        const settled = settleReceivable({ openAmount: Number(target.openAmount) }, amount);
        if (!settled)
          throw new BadRequestException("O Pix é maior que o valor em aberto do pedido.");
        const orderLabel = target.salesOrder?.code ?? target.salesOrder?.orderNumber ?? target.id;
        const payer = item.counterpartyName ?? bank.counterparty ?? "empresa do grupo";
        const payment = await tx.payment.create({
          data: {
            companyId: actor.companyId,
            accountsReceivableId: target.id,
            financialAccountId: bank.financialAccountId,
            amount,
            paidAt: item.occurredAt,
            method: /PIX/i.test(bank.description) ? "PIX" : "BANK_TRANSFER",
            notes: `Pago por ${payer}, conferido por ${actor.name} na conciliação`.slice(0, 500),
            source: "BANK_RECONCILIATION",
            recordedByName: actor.name,
            idempotencyKey: `GROUP_PAYER:${bank.id}:${target.id}`,
          },
        });
        const transaction = await tx.financialTransaction.create({
          data: {
            companyId: actor.companyId,
            financialAccountId: bank.financialAccountId,
            paymentId: payment.id,
            type: FinancialTransactionType.RECEIPT,
            amount,
            category: "RECEBIMENTO",
            description: `Recebimento ${orderLabel} pago por ${payer}`.slice(0, 250),
            occurredAt: item.occurredAt,
          },
        });
        await tx.accountsReceivable.update({
          where: { id: target.id },
          data: {
            openAmount: settled.openAmount,
            status: settled.status as ReceivableStatus,
            paymentDate: settled.status === "PAID" ? item.occurredAt : undefined,
          },
        });
        if (settled.status === "PAID" && target.salesOrderId)
          await releaseSalesCommission(tx, { salesOrderId: target.salesOrderId, paidAt: item.occurredAt });

        const notes = `Baixa: ${orderLabel} · pago por ${payer}${undone.length ? ` · antes estava em ${undone.join(", ")}` : ""}`;
        await tx.reconciliationItem.update({
          where: { id: item.id },
          data: {
            financialTransactionId: transaction.id,
            matchedAmount: amount,
            difference: 0,
            status: "MATCHED",
            matchedAt: new Date(),
            customerId: target.customerId,
            notes: notes.slice(0, 500),
          },
        });
        await tx.bankTransaction.update({
          where: { id: bank.id },
          data: { reconciliationStatus: "MATCHED" },
        });
        await tx.reconciliationEvent.create({
          data: {
            companyId: actor.companyId,
            reconciliationItemId: item.id,
            financialTransactionId: transaction.id,
            statusFrom: item.status,
            statusTo: "MATCHED",
            matchedAmount: amount,
            difference: 0,
            action: "GROUP_PAYER_SETTLEMENT",
            actor: actor.name,
          },
        });
        return {
          orderNumber: orderLabel,
          status: settled.status,
          openAmount: settled.openAmount,
          undone,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  /**
   * O Pix do extrato é o mesmo que já foi confirmado à mão num pedido: desfaz
   * a baixa que a linha fez em outro pedido e liga a linha ao lançamento
   * manual, sem pagar duas vezes.
   */
  private async linkManualPayment(id: string, paymentId: string, actor: { companyId: string; name: string }) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "ReconciliationItem" WHERE id=${id} AND "companyId"=${actor.companyId} FOR UPDATE`;
        const { item, bank, payments, loose } = await this.groupContext(id, actor.companyId, tx);
        const manual = (await this.manualPaymentsFor(tx, actor.companyId, item)).find((row) => row.id === paymentId);
        if (!manual)
          throw new BadRequestException("Este lançamento não serve para este Pix (valor, data ou já ligado a outra linha).");
        const paidBefore = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
        if (payments.length && Math.round(paidBefore * 100) !== Math.round(Number(item.amount) * 100))
          throw new BadRequestException("Este Pix foi dividido entre mais de um pedido. Corrija pelo Contas a receber.");
        const undone = await this.undoLine(tx, payments, loose);
        const orderLabel =
          manual.accountsReceivable!.salesOrder?.code ?? manual.accountsReceivable!.salesOrder?.orderNumber ?? manual.accountsReceivableId!;
        const notes = `Baixa: ${orderLabel} · Pix já lançado no pedido${undone.length ? ` · antes estava em ${undone.join(", ")}` : ""}`;
        await tx.reconciliationItem.update({
          where: { id: item.id },
          data: {
            financialTransactionId: manual.transaction!.id,
            matchedAmount: item.amount,
            difference: 0,
            status: "MATCHED",
            matchedAt: new Date(),
            customerId: manual.accountsReceivable!.customerId,
            notes: notes.slice(0, 500),
          },
        });
        await tx.bankTransaction.update({ where: { id: bank.id }, data: { reconciliationStatus: "MATCHED" } });
        await tx.reconciliationEvent.create({
          data: {
            companyId: actor.companyId,
            reconciliationItemId: item.id,
            financialTransactionId: manual.transaction!.id,
            statusFrom: item.status,
            statusTo: "MATCHED",
            matchedAmount: item.amount,
            difference: 0,
            action: "MANUAL_PAYMENT_LINK",
            actor: actor.name,
          },
        });
        return { orderNumber: orderLabel, status: "PAID", openAmount: 0, undone };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
  /** Liga de novo a linha pendente à baixa que continua no pedido. */
  private async relinkLine(id: string, actor: { companyId: string; name: string }) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "ReconciliationItem" WHERE id=${id} AND "companyId"=${actor.companyId} FOR UPDATE`;
        const { item, bank, payments } = await this.groupContext(id, actor.companyId, tx);
        const payment = await this.relinkCandidate(tx, item, payments);
        if (!payment)
          throw new BadRequestException("Esta linha não tem um pagamento para religar. Escolha o pedido na lista.");
        const full = payments[0]!;
        const orderLabel =
          full.accountsReceivable?.salesOrder?.code ?? full.accountsReceivable?.salesOrder?.orderNumber ?? full.accountsReceivableId!;
        await tx.reconciliationItem.update({
          where: { id: item.id },
          data: {
            financialTransactionId: payment.transaction!.id,
            matchedAmount: item.amount,
            difference: 0,
            status: "MATCHED",
            matchedAt: new Date(),
            customerId: full.accountsReceivable?.customerId ?? item.customerId,
            notes: `Baixa: ${orderLabel} · religado`.slice(0, 500),
          },
        });
        await tx.bankTransaction.update({ where: { id: bank.id }, data: { reconciliationStatus: "MATCHED" } });
        await tx.reconciliationEvent.create({
          data: {
            companyId: actor.companyId,
            reconciliationItemId: item.id,
            financialTransactionId: payment.transaction!.id,
            statusFrom: item.status,
            statusTo: "MATCHED",
            matchedAmount: item.amount,
            difference: 0,
            action: "RELINKED",
            actor: actor.name,
          },
        });
        return { orderNumber: orderLabel, status: "PAID", openAmount: 0, undone: [] as string[] };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  /**
   * "Desfazer" completo: solta a linha do extrato e tira também o pagamento
   * do pedido, que volta a ficar em aberto.
   */
  @Post(":id/undo-payment")
  async undoWithPayment(@Param("id") id: string, @Req() req: Request) {
    const actor = await this.actor(req);
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "ReconciliationItem" WHERE id=${id} AND "companyId"=${actor.companyId} FOR UPDATE`;
        const { item, bank, payments, loose } = await this.groupContext(id, actor.companyId, tx);
        if (!payments.length && !loose && !item.financialTransactionId)
          throw new BadRequestException("Esta linha não tem pagamento para desfazer.");
        const undone = await this.undoLine(tx, payments, loose);
        const notes = undone.length ? `Baixa desfeita: ${undone.join(", ")}` : "Lançamento desfeito";
        await tx.reconciliationItem.update({
          where: { id: item.id },
          data: {
            financialTransactionId: null,
            matchedAmount: 0,
            difference: item.amount,
            status: "PENDING",
            matchedAt: null,
            notes: notes.slice(0, 500),
          },
        });
        await tx.bankTransaction.update({ where: { id: bank.id }, data: { reconciliationStatus: "PENDING" } });
        await tx.reconciliationEvent.create({
          data: {
            companyId: actor.companyId,
            reconciliationItemId: item.id,
            statusFrom: item.status,
            statusTo: "PENDING",
            matchedAmount: 0,
            difference: item.amount,
            action: "UNDONE_WITH_PAYMENT",
            actor: actor.name,
          },
        });
        return { undone };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
  /**
   * Pedido da loja pago por Pix na chave CNPJ: a linha do extrato é o
   * comprovante. Confirma o Pix no pedido (como o botão "Confirmar Pix
   * recebido") e liga a linha ao pagamento, trocando a entrada avulsa.
   */
  private async confirmStorefrontPix(
    id: string,
    salesOrderId: string,
    actor: { id: string; name: string; role: string; companyId: string },
  ) {
    const { item, bank, payments } = await this.groupContext(id, actor.companyId);
    if (payments.length)
      throw new BadRequestException("Esta linha já pagou outro pedido. Desfaça antes (Desfazer → tirar também o pagamento).");
    if (!item.financialAccountId) throw new BadRequestException("Linha do extrato sem conta bancária.");
    const order = (await this.storefrontPixFor(this.db, actor.companyId, item)).find((row) => row.salesOrderId === salesOrderId);
    if (!order) throw new BadRequestException("Este pedido da loja não serve para este Pix (valor, data ou já pago).");
    const day = bank.transactionDate.toISOString().slice(0, 10);
    const paidAt = new Date(`${day}T12:00:00.000Z`);
    await this.salesOrderPayments.confirmManualPix(
      salesOrderId,
      {
        financialAccountId: item.financialAccountId,
        reference: `Extrato ${day} · ${(item.counterpartyName ?? item.description).slice(0, 120)}`,
        paidAt: (paidAt.getTime() > Date.now() ? new Date() : paidAt).toISOString(),
      },
      { id: actor.id, name: actor.name, role: actor.role, companyId: actor.companyId },
    );
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "ReconciliationItem" WHERE id=${id} AND "companyId"=${actor.companyId} FOR UPDATE`;
        const fresh = await this.groupContext(id, actor.companyId, tx);
        if (fresh.payments.length) throw new BadRequestException("Esta linha mudou enquanto confirmava. Atualize a página.");
        const payment = await tx.payment.findFirst({
          where: {
            companyId: actor.companyId,
            idempotencyKey: { startsWith: "storefront-payment:" },
            accountsReceivable: { salesOrderId },
            transaction: { isNot: null },
          },
          include: { transaction: true, accountsReceivable: true },
          orderBy: { createdAt: "desc" },
        });
        if (!payment?.transaction)
          throw new BadRequestException("O Pix foi confirmado no pedido, mas o lançamento não apareceu. Use “Pago por terceiro” para ligar.");
        const taken = await tx.reconciliationItem.findFirst({ where: { financialTransactionId: payment.transaction.id } });
        if (taken && taken.id !== item.id) throw new BadRequestException("Este pagamento já está ligado a outra linha do extrato.");
        if (fresh.loose) await tx.financialTransaction.delete({ where: { id: fresh.loose.id } });
        await tx.reconciliationItem.update({
          where: { id: item.id },
          data: {
            financialTransactionId: payment.transaction.id,
            matchedAmount: item.amount,
            difference: 0,
            status: "MATCHED",
            matchedAt: new Date(),
            customerId: payment.accountsReceivable?.customerId ?? item.customerId,
            notes: `Baixa: ${order.code} · Pix da loja`.slice(0, 500),
          },
        });
        await tx.bankTransaction.update({ where: { id: bank.id }, data: { reconciliationStatus: "MATCHED" } });
        await tx.reconciliationEvent.create({
          data: {
            companyId: actor.companyId,
            reconciliationItemId: item.id,
            financialTransactionId: payment.transaction.id,
            statusFrom: item.status,
            statusTo: "MATCHED",
            matchedAmount: item.amount,
            difference: 0,
            action: "STOREFRONT_PIX_CONFIRMED",
            actor: actor.name,
          },
        });
        return { orderNumber: order.code, status: "PAID", openAmount: 0, undone: [] as string[] };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
