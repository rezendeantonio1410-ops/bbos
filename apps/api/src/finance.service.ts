import { MARKETPLACE_RELEASE_DAYS, marketplaceReleases } from "./marketplace-cash";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
} from "@nestjs/common";
import {
  CostNature,
  CostType,
  FinancialTransactionType,
  PayableStatus,
  Prisma,
  prisma,
  ReceivableStatus,
} from "@bbos/database";
import { randomUUID } from "node:crypto";
import {
  expenseAmount,
  expenseCostType,
  expenseDate,
  expensePaymentDate,
  expensePaymentMethod,
  monthlyOccurrence,
  recurrenceCount,
} from "./expense-policy";
import { releaseSalesCommission } from "./sales-commission";
import {
  DEFAULT_TAX_RATES,
  TAX_REGIMES,
  estimateTaxes,
  normalizeTaxRates,
  type TaxRegime,
} from "./finance-taxes";

const RECEIPT_METHODS = new Set([
  "PIX",
  "BANK_TRANSFER",
  "CASH",
  "CREDIT_CARD",
  "DEBIT_CARD",
  "BOLETO",
  "OTHER",
]);

function receiptDate(value?: string) {
  const parsed = value ? new Date(value) : new Date();
  if (Number.isNaN(parsed.getTime()))
    throw new BadRequestException("Data do recebimento inválida.");
  if (parsed.getTime() > Date.now() + 5 * 60 * 1000)
    throw new BadRequestException(
      "A data do recebimento não pode estar no futuro.",
    );
  return parsed;
}

function receiptAmount(value: number) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0)
    throw new BadRequestException("Valor recebido deve ser maior que zero.");
  const cents = Math.round(amount * 100);
  if (Math.abs(amount * 100 - cents) > 0.000001)
    throw new BadRequestException(
      "Informe o valor recebido com no máximo duas casas decimais.",
    );
  return cents / 100;
}

@Injectable()
export class FinanceService implements OnModuleDestroy {
  readonly database = prisma;
  onModuleDestroy() {
    return this.database.$disconnect();
  }

  /**
   * Saídas pagas nos últimos 30 dias, independentemente da data de início do
   * caixa: base dos "dias de caixa" (a lista de movimentos começa no extrato).
   */
  private async paidLast30Days(companyId?: string) {
    try {
      const result = await this.database.financialTransaction.aggregate({
        where: {
          ...(companyId ? { companyId } : {}),
          type: { in: ["PAYMENT", "TRANSFER_OUT"] },
          occurredAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
        },
        _sum: { amount: true },
      });
      return Number(result?._sum?.amount ?? 0);
    } catch {
      return null;
    }
  }

  /**
   * Vendas de marketplace ainda não importadas e ainda não liberadas: entram no
   * fluxo de caixa como "a liberar" (líquido, ~15 dias após a venda).
   */
  private async marketplaceProjection(companyId?: string) {
    if (!companyId) return [];
    try {
      const rows = await this.database.$queryRawUnsafe<any[]>(
        `SELECT COALESCE(moi."orderedAt",moi."firstSeenAt") AS "orderedAt",
                COALESCE(moi."grossAmount",0)::float AS gross,COALESCE(NULLIF(moi."feeAmount",0),(SELECT SUM(COALESCE((oi->>'sale_fee')::numeric,0)*COALESCE((oi->>'quantity')::numeric,1)) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) oi),0)::float AS fee,ch.name AS channel
           FROM "MarketplaceOrderInbox" moi
           JOIN "SalesChannel" ch ON ch.id=moi."salesChannelId"
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=NOW()-INTERVAL '${MARKETPLACE_RELEASE_DAYS + 1} days'`,
        companyId,
      );
      return marketplaceReleases(rows);
    } catch {
      return [];
    }
  }

  async summary(companyId?: string) {
    const start = companyId ? await this.getSettings(companyId) : null;
    // With a cash starting point, earlier movements are already in that balance.
    const since = start?.cashStartDate ? new Date(`${start.cashStartDate}T03:00:00Z`) : null; // 00:00 in São Paulo
    const [
      accounts,
      receivables,
      payables,
      transactions,
      transactionTotals,
      purchaseInstallments,
    ] = await Promise.all([
      this.database.financialAccount.findMany({
        where: { active: true, ...(companyId ? { companyId } : {}) },
      }),
      this.database.accountsReceivable.findMany({
        where: companyId ? { companyId } : undefined,
        include: {
          customer: { select: { name: true } },
          salesOrder: { select: { code: true, orderNumber: true } },
        },
      }),
      this.database.accountsPayable.findMany({
        where: companyId ? { companyId } : undefined,
        include: {
          supplier: { select: { name: true } },
          costCenter: { select: { name: true } },
        },
      }),
      this.database.financialTransaction.findMany({
        where: { ...(companyId ? { companyId } : {}), ...(since ? { occurredAt: { gte: since } } : {}) },
        orderBy: { occurredAt: "desc" },
        take: 200,
      }),
      this.database.financialTransaction.groupBy({
        by: ["type"],
        where: { ...(companyId ? { companyId } : {}), ...(since ? { occurredAt: { gte: since } } : {}) },
        _sum: { amount: true },
      }),
      this.database.greenCoffeePurchaseInstallment.findMany({
        where: {
          status: { in: ["PLANNED", "COMMITTED"] },
          // Installments with an account payable are already in the payables.
          accountsPayableId: null,
          // Due before the cash starting point: settled outside the bank (e.g. partner contribution).
          ...(since ? { dueDate: { gte: since } } : {}),
          ...(companyId ? { purchase: { companyId } } : {}),
        },
        include: {
          purchase: {
            select: {
              purchaseNumber: true,
              approvalStatus: true,
              externalAcceptanceStatus: true,
              supplier: { select: { name: true } },
            },
          },
        },
        orderBy: { dueDate: "asc" },
      }),
    ]);
    const cash =
      (since
        ? Number(start?.cashStartBalance ?? 0)
        : accounts.reduce(
            (sum, account) => sum + Number(account.openingBalance),
            0,
          )) +
      transactionTotals.reduce(
        (sum, item) =>
          sum +
          (item.type === FinancialTransactionType.RECEIPT ||
          item.type === FinancialTransactionType.TRANSFER_IN
            ? Number(item._sum.amount)
            : item.type === FinancialTransactionType.PAYMENT ||
                item.type === FinancialTransactionType.TRANSFER_OUT
              ? -Number(item._sum.amount)
              : Number(item._sum.amount)),
        0,
      );
    const overdueReceivables = receivables
      .filter(
        (item) =>
          item.status === ReceivableStatus.OVERDUE ||
          (item.status !== ReceivableStatus.PAID && item.dueDate < new Date()),
      )
      .reduce((sum, item) => sum + Number(item.openAmount), 0);
    const openReceivables = receivables
      .filter(
        (item) =>
          item.status !== ReceivableStatus.CANCELLED &&
          item.status !== ReceivableStatus.PAID,
      )
      .reduce((sum, item) => sum + Number(item.openAmount), 0);
    const openPayables = payables
      .filter(
        (item) =>
          item.status !== PayableStatus.CANCELLED &&
          item.status !== PayableStatus.PAID,
      )
      .reduce((sum, item) => sum + Number(item.openAmount), 0);
    const greenCoffeePurchaseProjection = purchaseInstallments.map((item) => ({
      id: item.id,
      purchaseNumber: item.purchase.purchaseNumber,
      supplier: item.purchase.supplier.name,
      amount: Number(item.amount),
      dueDate: item.dueDate,
      status:
        item.purchase.approvalStatus === "DRAFT"
          ? "RASCUNHO — NÃO COMPROMETE CAIXA"
          : item.status === "PLANNED"
            ? item.purchase.approvalStatus === "APPROVED"
              ? "PREVISTO — AGUARDANDO ACEITE"
              : "PREVISTO — AGUARDANDO APROVAÇÃO"
            : "COMPROMETIDO / PROGRAMADO",
      approvalStatus: item.purchase.approvalStatus,
      externalAcceptanceStatus: item.purchase.externalAcceptanceStatus,
    }));
    const plannedPurchases = purchaseInstallments
      .filter(
        (item) =>
          item.status === "PLANNED" && item.purchase.approvalStatus !== "DRAFT",
      )
      .reduce((sum, item) => sum + Number(item.amount), 0);
    const receivableProjection = receivables
      .filter(
        (item) =>
          item.status !== ReceivableStatus.CANCELLED &&
          item.status !== ReceivableStatus.PAID &&
          Number(item.openAmount) > 0,
      )
      .map((item) => ({
        id: item.id,
        document:
          item.invoiceId ??
          item.salesOrder?.orderNumber ??
          item.salesOrder?.code ??
          null,
        counterparty: item.customer.name,
        description: item.notes,
        issueDate: item.issueDate,
        dueDate: item.dueDate,
        amount: Number(item.openAmount),
        status: item.status,
      }));
    const payableProjection = payables
      .filter(
        (item) =>
          item.status !== PayableStatus.CANCELLED &&
          item.status !== PayableStatus.PAID &&
          Number(item.openAmount) > 0,
      )
      .map((item) => ({
        id: item.id,
        document: null,
        counterparty:
          item.supplier?.name ??
          item.costCenter?.name ??
          "Sem fornecedor informado",
        description: item.description,
        category: item.category,
        issueDate: item.issueDate,
        dueDate: item.dueDate,
        amount: Number(item.openAmount),
        status: item.status,
      }));
    return {
      source: "database",
      cash,
      receivables: openReceivables,
      payables: openPayables,
      plannedPurchases,
      projectedBalance:
        cash + openReceivables - openPayables - plannedPurchases,
      delinquency: overdueReceivables,
      accounts,
      transactions,
      paidLast30Days: await this.paidLast30Days(companyId),
      marketplaceProjection: await this.marketplaceProjection(companyId),
      receivableProjection,
      payableProjection,
      greenCoffeePurchaseProjection,
      ...(companyId ? await this.planningExtras(companyId) : {}),
    };
  }

  // ------------------------------------------------ settings and estimates

  async getSettings(companyId: string) {
    const rows: any[] = await (this.database as any).$queryRawUnsafe(
      `SELECT "minimumCashBalance"::float AS "minimumCashBalance","monthlyRevenueTarget"::float AS "monthlyRevenueTarget",
              "taxRegime","taxRates","taxRatesConfirmedAt","updatedByName","updatedAt",
              to_char("cashStartDate",'YYYY-MM-DD') AS "cashStartDate","cashStartBalance"::float AS "cashStartBalance"
         FROM "FinanceSettings" WHERE "companyId"=$1`,
      companyId,
    );
    const row = rows[0];
    const taxRegime = (row?.taxRegime ?? "LUCRO_REAL") as TaxRegime;
    return {
      configured: Boolean(row),
      minimumCashBalance: row?.minimumCashBalance ?? 0,
      monthlyRevenueTarget: row?.monthlyRevenueTarget ?? null,
      taxRegime,
      taxRates: normalizeTaxRates(taxRegime, row?.taxRates ?? {}),
      defaultTaxRates: DEFAULT_TAX_RATES[taxRegime],
      taxRatesConfirmedAt: row?.taxRatesConfirmedAt ?? null,
      /** Cash control starts here: real bank balance on this date. */
      cashStartDate: (row?.cashStartDate as string | null) ?? null,
      cashStartBalance: row?.cashStartBalance ?? null,
      updatedByName: row?.updatedByName ?? null,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async updateSettings(companyId: string, actorName: string, body: Record<string, unknown>) {
    const current = await this.getSettings(companyId);
    const money = (value: unknown, label: string, nullable: boolean) => {
      if (nullable && (value === null || value === "")) return null;
      const number = typeof value === "number" ? value : Number(String(value).replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(number) || number < 0 || number > 1e11) throw new BadRequestException(`${label} inválido.`);
      return Math.round(number * 100) / 100;
    };
    const regime = body.taxRegime === undefined ? current.taxRegime : String(body.taxRegime);
    if (!(TAX_REGIMES as readonly string[]).includes(regime)) throw new BadRequestException("Regime tributário inválido.");
    let rates;
    try {
      rates = normalizeTaxRates(regime as TaxRegime, body.taxRates === undefined && regime === current.taxRegime ? current.taxRates : body.taxRates ?? {});
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Alíquotas inválidas.");
    }
    const minimum = body.minimumCashBalance === undefined ? current.minimumCashBalance : money(body.minimumCashBalance, "Saldo mínimo", false);
    const target = body.monthlyRevenueTarget === undefined ? current.monthlyRevenueTarget : money(body.monthlyRevenueTarget, "Meta de faturamento", true);
    const confirmed = body.taxRatesConfirmed === true;
    let cashStartDate = current.cashStartDate;
    let cashStartBalance = current.cashStartBalance;
    if (body.cashStartDate !== undefined) {
      const raw = String(body.cashStartDate ?? "").trim();
      if (!raw) cashStartDate = null;
      else {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T12:00:00Z`)))
          throw new BadRequestException("Data de início do caixa inválida.");
        if (raw > new Date().toISOString().slice(0, 10)) throw new BadRequestException("A data de início do caixa não pode ser futura.");
        cashStartDate = raw;
      }
    }
    if (body.cashStartBalance !== undefined) {
      const value = body.cashStartBalance;
      if (value === null || value === "") cashStartBalance = null;
      else {
        const number = typeof value === "number" ? value : Number(String(value).replace(/\./g, "").replace(",", "."));
        if (!Number.isFinite(number) || Math.abs(number) > 1e11) throw new BadRequestException("Saldo inicial inválido.");
        cashStartBalance = Math.round(number * 100) / 100;
      }
    }
    if ((cashStartDate === null) !== (cashStartBalance === null))
      throw new BadRequestException("Informe a data e o saldo do banco nessa data.");
    await (this.database as any).$executeRawUnsafe(
      `INSERT INTO "FinanceSettings" ("companyId","minimumCashBalance","monthlyRevenueTarget","taxRegime","taxRates","taxRatesConfirmedAt","updatedByName","updatedAt","cashStartDate","cashStartBalance")
       VALUES ($1,$2,$3,$4,$5::jsonb,CASE WHEN $6 THEN NOW() ELSE NULL END,$7,NOW(),$8::date,$9)
       ON CONFLICT ("companyId") DO UPDATE SET "minimumCashBalance"=EXCLUDED."minimumCashBalance",
         "monthlyRevenueTarget"=EXCLUDED."monthlyRevenueTarget","taxRegime"=EXCLUDED."taxRegime","taxRates"=EXCLUDED."taxRates",
         "taxRatesConfirmedAt"=CASE WHEN $6 THEN NOW() ELSE "FinanceSettings"."taxRatesConfirmedAt" END,
         "updatedByName"=EXCLUDED."updatedByName","updatedAt"=NOW(),
         "cashStartDate"=EXCLUDED."cashStartDate","cashStartBalance"=EXCLUDED."cashStartBalance"`,
      companyId, minimum, target, regime, JSON.stringify(rates), confirmed, actorName, cashStartDate, cashStartBalance,
    );
    return this.getSettings(companyId);
  }

  /**
   * Revenue (authorized sales invoices) and creditable inputs (authorized
   * purchase invoices) per month, São Paulo time. Samples and returns excluded.
   */
  async monthlyFiscalFigures(companyId: string, months = 3) {
    const rows: Array<{ month: string; revenue: number; inputs: number }> = await (this.database as any).$queryRawUnsafe(
      `SELECT to_char(date_trunc('month', (COALESCE("issueDate","createdAt") AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo'),'YYYY-MM') AS month,
              COALESCE(SUM("totalAmount") FILTER (WHERE direction='OUTBOUND'),0)::float AS revenue,
              COALESCE(SUM(COALESCE("productsAmount","totalAmount")) FILTER (WHERE direction='INBOUND'),0)::float AS inputs
         FROM "FiscalDocument"
        WHERE "companyId"=$1 AND status='AUTHORIZED'
          AND COALESCE("operationNature",'') !~* '(amostra|bonifica|devolu|remessa)'
          AND COALESCE("issueDate","createdAt") >= date_trunc('month', NOW()) - ($2::int || ' months')::interval
        GROUP BY 1 ORDER BY 1`,
      companyId,
      months,
    );
    return rows;
  }

  /** Extras for planning: settings, estimated taxes still to pay, data gaps. */
  private async planningExtras(companyId: string) {
    const settings = await this.getSettings(companyId);
    const [months, coffeeWithoutPayable] = await Promise.all([
      this.monthlyFiscalFigures(companyId, 2),
      this.database.greenCoffeePurchase.findMany({
        where: {
          companyId,
          approvalStatus: "APPROVED",
          installments: {
            some: {
              accountsPayableId: null,
              status: { in: ["PLANNED", "COMMITTED"] },
              ...(settings.cashStartDate ? { dueDate: { gte: new Date(`${settings.cashStartDate}T03:00:00Z`) } } : {}),
            },
          },
        },
        select: { id: true, purchaseNumber: true, totalValue: true, supplier: { select: { name: true } } },
        orderBy: { purchaseNumber: "asc" },
      }),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const taxProjection = estimateTaxes(settings.taxRegime, settings.taxRates, months).filter((line) => line.dueDate >= today);
    return {
      settings: {
        minimumCashBalance: settings.minimumCashBalance,
        monthlyRevenueTarget: settings.monthlyRevenueTarget,
        taxRegime: settings.taxRegime,
        configured: settings.configured,
        taxRatesConfirmed: Boolean(settings.taxRatesConfirmedAt),
        icmsEstimated: settings.taxRates.icms !== null,
        cashStartDate: settings.cashStartDate,
        cashStartBalance: settings.cashStartBalance,
      },
      monthlyRevenue: months,
      taxProjection,
      dataGaps: {
        greenCoffeePurchasesWithoutPayable: coffeeWithoutPayable.map((purchase) => ({
          id: purchase.id,
          purchaseNumber: purchase.purchaseNumber,
          supplier: purchase.supplier?.name ?? null,
          totalValue: Number(purchase.totalValue),
        })),
      },
    };
  }

  async listReceivables(companyId?: string) {
    const rows = await this.database.accountsReceivable.findMany({
      where: companyId ? { companyId } : undefined,
      include: { customer: true, salesOrder: true, payments: true },
      orderBy: { dueDate: "asc" },
    });
    if (!rows.length) return rows;
    // Title number follows creation order inside the company (RC-0001, RC-0002…).
    const order = [...rows].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
    );
    const numberOf = new Map(order.map((row, index) => [row.id, receivableNumber(index + 1)]));
    const orderIds = rows
      .filter((row) => !row.invoiceId && row.salesOrderId)
      .map((row) => row.salesOrderId as string);
    const notes = orderIds.length
      ? await this.database.$queryRaw<Array<{ salesOrderId: string; number: string }>>`
          SELECT DISTINCT ON (d."salesOrderId") d."salesOrderId" AS "salesOrderId", d.number AS number
            FROM "FiscalDocument" d
           WHERE d."salesOrderId" = ANY(${orderIds}::text[]) AND d.number IS NOT NULL
           ORDER BY d."salesOrderId", d."createdAt" DESC`
      : [];
    const noteOf = new Map(notes.map((note) => [note.salesOrderId, note.number]));
    return rows.map((row) => {
      const raw = row.invoiceId ?? (row.salesOrderId ? noteOf.get(row.salesOrderId) : undefined) ?? null;
      return {
        ...row,
        accountNumber: numberOf.get(row.id) ?? null,
        invoiceNumber: raw ? raw.replace(/^0+(?=\d)/, "") : null,
      };
    });
  }
  async listPayables(companyId?: string) {
    const rows = await this.database.accountsPayable.findMany({
      where: companyId ? { companyId } : undefined,
      include: {
        supplier: true,
        costCenter: true,
        costEvent: true,
        payments: true,
        purchase: { select: { id: true, purchaseNumber: true } },
        purchaseInstallment: { select: { installmentNumber: true } },
      },
      orderBy: { dueDate: "asc" },
    });
    if (!rows.length) return rows;
    // Account number follows creation order inside the company (PG-0001, PG-0002…).
    const order = [...rows].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
    );
    const numberOf = new Map(order.map((row, index) => [row.id, payableNumber(index + 1)]));
    const ids = rows.map((row) => row.id);
    const purchaseIds = [...new Set(rows.map((row) => row.purchaseId).filter((id): id is string => !!id))];
    const [notes, installments] = await Promise.all([
      this.database.$queryRaw<Array<{ payableId: string | null; purchaseId: string | null; number: string | null }>>`
        SELECT a."accountsPayableId" AS "payableId", a."purchaseId" AS "purchaseId", d.number AS number
          FROM "FiscalDocumentAllocation" a
          JOIN "FiscalDocument" d ON d.id = a."fiscalDocumentId"
         WHERE d.number IS NOT NULL
           AND (a."accountsPayableId" = ANY(${ids}::text[]) OR a."purchaseId" = ANY(${purchaseIds}::text[]))`,
      purchaseIds.length
        ? this.database.greenCoffeePurchaseInstallment.groupBy({
            by: ["purchaseId"],
            where: { purchaseId: { in: purchaseIds } },
            _count: { _all: true },
          })
        : Promise.resolve([] as Array<{ purchaseId: string; _count: { _all: number } }>),
    ]);
    const installmentCount = new Map(installments.map((row) => [row.purchaseId, row._count._all]));
    return rows.map((row) => {
      const invoices = new Set<string>();
      for (const note of notes) {
        if (note.number && (note.payableId === row.id || (row.purchaseId && note.purchaseId === row.purchaseId)))
          invoices.add(note.number);
      }
      if (!invoices.size && row.source === "NFE_ENTRADA" && row.documentNumber)
        invoices.add(row.documentNumber.split("-")[0] ?? row.documentNumber);
      return {
        ...row,
        accountNumber: numberOf.get(row.id) ?? null,
        invoiceNumbers: [...invoices],
        installmentNumber: row.purchaseInstallment?.installmentNumber ?? null,
        installmentCount: row.purchaseId ? installmentCount.get(row.purchaseId) ?? null : null,
      };
    });
  }

  async expenseOptions(companyId: string) {
    const [suppliers, costCenters, accounts] = await Promise.all([
      this.database.supplier.findMany({
        where: { companyId, active: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      this.database.costCenter.findMany({
        where: { companyId, active: true },
        select: { id: true, code: true, name: true, category: true },
        orderBy: [{ category: "asc" }, { name: "asc" }],
      }),
      this.database.financialAccount.findMany({
        where: { companyId, active: true },
        select: { id: true, name: true, type: true, currency: true },
        orderBy: { name: "asc" },
      }),
    ]);
    return { suppliers, costCenters, accounts };
  }
  listAccounts(companyId?: string) {
    return this.database.financialAccount.findMany({
      where: { active: true, ...(companyId ? { companyId } : {}) },
      include: { financialInstitution: true },
      orderBy: { name: "asc" },
    });
  }

  listInstitutions(companyId?: string) {
    return this.database.financialInstitution.findMany({
      where: { active: true, ...(companyId ? { companyId } : {}) },
      orderBy: { name: "asc" },
    });
  }

  async createInstitution(input: {
    companyId: string;
    name: string;
    code?: string;
    country?: string;
  }) {
    const name = String(input.name ?? "").trim();
    if (!name)
      throw new BadRequestException("Nome da instituição é obrigatório.");
    const code = String(input.code ?? "").trim() || null;
    const existing = await this.database.financialInstitution.findFirst({
      where: {
        companyId: input.companyId,
        OR: [
          { name: { equals: name, mode: "insensitive" } },
          ...(code ? [{ code }] : []),
        ],
      },
    });
    if (existing) return existing;
    return this.database.financialInstitution.create({
      data: {
        companyId: input.companyId,
        name,
        code,
        country:
          String(input.country ?? "BR")
            .trim()
            .toUpperCase() || "BR",
      },
    });
  }

  async createAccount(input: {
    companyId: string;
    financialInstitutionId?: string;
    name: string;
    type: "CASH" | "BANK" | "DIGITAL_ACCOUNT" | "OTHER";
    currency?: string;
    bankCode?: string;
    branch?: string;
    accountNumberMasked?: string;
    country?: string;
    openingBalance?: number;
  }) {
    const name = String(input.name ?? "").trim();
    if (!name) throw new BadRequestException("Nome da conta é obrigatório.");
    let institution = null;
    if (input.financialInstitutionId) {
      institution = await this.database.financialInstitution.findFirst({
        where: {
          id: input.financialInstitutionId,
          companyId: input.companyId,
          active: true,
        },
      });
      if (!institution)
        throw new BadRequestException("Instituição financeira inválida.");
    }
    const currency =
      String(input.currency ?? "BRL")
        .trim()
        .toUpperCase() || "BRL";
    const duplicate = await this.database.financialAccount.findFirst({
      where: {
        companyId: input.companyId,
        active: true,
        name: { equals: name, mode: "insensitive" },
      },
    });
    if (duplicate)
      throw new BadRequestException(
        "Já existe uma conta financeira ativa com este nome.",
      );
    return this.database.financialAccount.create({
      data: {
        companyId: input.companyId,
        financialInstitutionId: institution?.id,
        name,
        type: input.type,
        currency,
        bankCode:
          String(input.bankCode ?? institution?.code ?? "").trim() || null,
        branch: String(input.branch ?? "").trim() || null,
        accountNumberMasked:
          String(input.accountNumberMasked ?? "").trim() || null,
        country:
          String(input.country ?? institution?.country ?? "BR")
            .trim()
            .toUpperCase() || "BR",
        openingBalance: Number.isFinite(Number(input.openingBalance))
          ? Number(input.openingBalance)
          : 0,
      },
    });
  }
  async createPayable(input: {
    companyId: string;
    supplierId?: string;
    costCenterId?: string;
    description: string;
    issueDate: string;
    dueDate: string;
    amount: number;
    category: string;
    notes?: string;
    competenceDate?: string;
    documentType?: string;
    documentNumber?: string;
    documentUrl?: string;
    createCost?: boolean;
    repeatMonthly?: boolean;
    repeatCount?: number;
    paidNow?: boolean;
    financialAccountId?: string;
    paymentMethod?: string;
    paidAt?: string;
    idempotencyKey: string;
    createdById?: string;
    createdByName?: string;
  }) {
    const description = String(input.description ?? "").trim();
    const category = String(input.category ?? "").trim();
    const idempotencyKey = String(input.idempotencyKey ?? "").trim();
    if (!description) throw new BadRequestException("Descrição é obrigatória.");
    if (!category) throw new BadRequestException("Categoria é obrigatória.");
    if (!idempotencyKey)
      throw new BadRequestException("Identificador da operação é obrigatório.");
    const amount = expenseAmount(input.amount);
    const issueDate = expenseDate(input.issueDate, "Data de emissão");
    const dueDate = expenseDate(input.dueDate, "Data de vencimento");
    const competenceDate = expenseDate(
      input.competenceDate ?? input.issueDate,
      "Competência",
    );
    if (dueDate < issueDate)
      throw new BadRequestException(
        "O vencimento não pode ser anterior à data de emissão.",
      );
    const count = recurrenceCount(input.repeatMonthly, input.repeatCount);
    if (input.paidNow && count > 1)
      throw new BadRequestException(
        "Uma série recorrente não pode ser registrada como integralmente paga.",
      );
    const paidAt = input.paidNow
      ? expensePaymentDate(input.paidAt ?? input.issueDate)
      : null;
    const paymentMethod = input.paidNow
      ? expensePaymentMethod(input.paymentMethod)
      : null;
    const documentNumber = String(input.documentNumber ?? "").trim() || null;
    const documentType = String(input.documentType ?? "").trim() || null;
    const documentUrl = String(input.documentUrl ?? "").trim() || null;
    if (documentUrl && !/^https?:\/\//i.test(documentUrl))
      throw new BadRequestException(
        "O link do documento deve começar com http:// ou https://.",
      );
    const createCost = input.createCost !== false;
    if (createCost && !input.costCenterId)
      throw new BadRequestException(
        "Selecione o centro de custo para apropriar esta despesa.",
      );
    const existing = await this.database.accountsPayable.findFirst({
      where: { companyId: input.companyId, creationKey: `${idempotencyKey}:1` },
      include: {
        supplier: true,
        costCenter: true,
        costEvent: true,
        payments: true,
      },
    });
    if (existing) return { payables: [existing], idempotent: true };

    return this.database.$transaction(
      async (tx) => {
        if (input.supplierId) {
          const supplier = await tx.supplier.findFirst({
            where: {
              id: input.supplierId,
              companyId: input.companyId,
              active: true,
            },
          });
          if (!supplier)
            throw new BadRequestException("Fornecedor inválido ou inativo.");
        }
        let center: { id: string; category: string } | null = null;
        if (input.costCenterId) {
          center = await tx.costCenter.findFirst({
            where: {
              id: input.costCenterId,
              companyId: input.companyId,
              active: true,
            },
            select: { id: true, category: true },
          });
          if (!center)
            throw new BadRequestException(
              "Centro de custo inválido ou inativo.",
            );
        }
        let account: { id: string } | null = null;
        if (input.paidNow) {
          account = await tx.financialAccount.findFirst({
            where: {
              id: String(input.financialAccountId ?? ""),
              companyId: input.companyId,
              active: true,
            },
            select: { id: true },
          });
          if (!account)
            throw new BadRequestException(
              "Selecione a conta utilizada no pagamento.",
            );
        }
        if (documentNumber) {
          const duplicate = await tx.accountsPayable.findFirst({
            where: {
              companyId: input.companyId,
              supplierId: input.supplierId ?? null,
              documentNumber,
              status: { not: PayableStatus.CANCELLED },
            },
          });
          if (duplicate)
            throw new BadRequestException(
              "Já existe uma despesa ativa com este fornecedor e número de documento.",
            );
        }

        const recurrenceGroupId = count > 1 ? randomUUID() : null;
        const payables = [];
        for (let index = 0; index < count; index += 1) {
          const occurrenceIssueDate = monthlyOccurrence(issueDate, index);
          const occurrenceDueDate = monthlyOccurrence(dueDate, index);
          const occurrenceCompetence = monthlyOccurrence(competenceDate, index);
          const costEvent =
            createCost && center
              ? await tx.costEvent.create({
                  data: {
                    companyId: input.companyId,
                    costCenterId: center.id,
                    supplierId: input.supplierId,
                    type: expenseCostType(category) as CostType,
                    nature:
                      center.category === "CORPORATE"
                        ? CostNature.CORPORATE
                        : CostNature.INDIRECT_INDUSTRIAL,
                    amount,
                    competenceAt: occurrenceCompetence,
                    occurredAt: occurrenceIssueDate,
                    description,
                    notes: input.notes,
                  },
                })
              : null;
          const payable = await tx.accountsPayable.create({
            data: {
              companyId: input.companyId,
              supplierId: input.supplierId,
              costCenterId: center?.id,
              description,
              issueDate: occurrenceIssueDate,
              dueDate: occurrenceDueDate,
              competenceDate: occurrenceCompetence,
              amount,
              openAmount: input.paidNow ? 0 : amount,
              status: input.paidNow ? PayableStatus.PAID : PayableStatus.OPEN,
              paymentDate: paidAt,
              category,
              documentType,
              documentNumber,
              documentUrl,
              source: "MANUAL_EXPENSE",
              creationKey: `${idempotencyKey}:${index + 1}`,
              recurrenceGroupId,
              recurrenceIndex: count > 1 ? index + 1 : null,
              recurrenceCount: count > 1 ? count : null,
              costEventId: costEvent?.id,
              createdById: input.createdById,
              createdByName: input.createdByName,
              notes: input.notes,
            },
          });
          if (input.paidNow && account && paidAt) {
            const payment = await tx.payment.create({
              data: {
                companyId: input.companyId,
                accountsPayableId: payable.id,
                financialAccountId: account.id,
                amount,
                paidAt,
                method: paymentMethod ?? "BANK_TRANSFER",
                notes: `Baixa registrada por ${input.createdByName ?? "gestor autorizado"}`,
                source: "FINANCE",
                recordedById: input.createdById,
                recordedByName: input.createdByName,
                idempotencyKey: `${idempotencyKey}:payment`,
              },
            });
            await tx.financialTransaction.create({
              data: {
                companyId: input.companyId,
                financialAccountId: account.id,
                paymentId: payment.id,
                costCenterId: center?.id,
                type: FinancialTransactionType.PAYMENT,
                amount,
                category,
                description,
                occurredAt: paidAt,
              },
            });
          }
          payables.push(payable);
        }
        return { payables, idempotent: false };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async receive(
    id: string,
    input: {
      financialAccountId: string;
      amount: number;
      paidAt?: string;
      method?: string;
      notes?: string;
      idempotencyKey: string;
      recordedBy?: string;
    },
    companyId: string,
  ) {
    const amount = receiptAmount(input.amount);
    const paidAt = receiptDate(input.paidAt);
    const financialAccountId = String(input.financialAccountId ?? "").trim();
    const idempotencyKey = String(input.idempotencyKey ?? "").trim();
    const method = String(input.method ?? "BANK_TRANSFER")
      .trim()
      .toUpperCase();
    const notes = String(input.notes ?? "")
      .trim()
      .slice(0, 500);
    const recordedBy = String(input.recordedBy ?? "gestor autorizado")
      .trim()
      .slice(0, 120);
    if (!financialAccountId)
      throw new BadRequestException(
        "Selecione a conta que recebeu o pagamento.",
      );
    if (!idempotencyKey)
      throw new BadRequestException("Identificador da operação é obrigatório.");
    if (!RECEIPT_METHODS.has(method))
      throw new BadRequestException("Forma de pagamento inválida.");
    return this.database.$transaction(
      async (tx) => {
        const item = await tx.accountsReceivable.findFirst({
          where: { id, companyId },
        });
        if (!item)
          throw new NotFoundException("Conta a receber não encontrada.");
        const existing = await tx.payment.findUnique({
          where: { idempotencyKey },
          include: { transaction: true },
        });
        if (existing) {
          if (
            existing.companyId !== companyId ||
            existing.accountsReceivableId !== id
          )
            throw new BadRequestException(
              "Identificador já utilizado em outra operação.",
            );
          return { payment: existing, idempotent: true };
        }
        if (
          item.status === ReceivableStatus.PAID ||
          item.status === ReceivableStatus.CANCELLED ||
          Number(item.openAmount) <= 0
        )
          throw new BadRequestException(
            "Este título não está disponível para baixa.",
          );
        const account = await tx.financialAccount.findFirst({
          where: { id: financialAccountId, companyId, active: true },
        });
        if (!account)
          throw new BadRequestException(
            "Conta financeira inválida ou inativa.",
          );
        if (amount > Number(item.openAmount))
          throw new BadRequestException(
            "Recebimento superior ao valor em aberto.",
          );
        const auditNote = `Baixa manual registrada por ${recordedBy}`;
        const payment = await tx.payment.create({
          data: {
            companyId: item.companyId,
            accountsReceivableId: id,
            financialAccountId,
            amount,
            paidAt,
            method,
            notes: notes ? `${auditNote}. ${notes}` : auditNote,
            idempotencyKey,
          },
        });
        await tx.financialTransaction.create({
          data: {
            companyId: item.companyId,
            financialAccountId,
            paymentId: payment.id,
            type: FinancialTransactionType.RECEIPT,
            amount,
            category: "RECEBIMENTO",
            description: `Recebimento manual ${item.invoiceId ?? item.id}`,
            occurredAt: paidAt,
          },
        });
        const open = Math.round((Number(item.openAmount) - amount) * 100) / 100;
        const receivable = await tx.accountsReceivable.update({
          where: { id },
          data: {
            openAmount: open,
            status:
              open === 0
                ? ReceivableStatus.PAID
                : ReceivableStatus.PARTIALLY_PAID,
            paymentDate: open === 0 ? paidAt : undefined,
          },
        });
        if (open === 0 && item.salesOrderId) {
          await releaseSalesCommission(tx, {
            salesOrderId: item.salesOrderId,
            paidAt,
          });
        }
        return { payment, receivable, idempotent: false };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async pay(
    id: string,
    input: {
      financialAccountId: string;
      amount: number;
      method?: string;
      paidAt?: string;
      notes?: string;
      idempotencyKey: string;
      recordedById?: string;
      recordedByName?: string;
    },
    companyId?: string,
  ) {
    const amount = expenseAmount(input.amount);
    const paidAt = expensePaymentDate(input.paidAt);
    const method = expensePaymentMethod(input.method);
    const idempotencyKey = String(input.idempotencyKey ?? "").trim();
    if (!idempotencyKey)
      throw new BadRequestException("Identificador da operação é obrigatório.");
    return this.database.$transaction(
      async (tx) => {
        const item = await tx.accountsPayable.findFirst({
          where: { id, ...(companyId ? { companyId } : {}) },
        });
        if (!item) throw new NotFoundException("Conta a pagar não encontrada.");
        const existing = await tx.payment.findUnique({
          where: { idempotencyKey },
          include: { transaction: true },
        });
        if (existing) {
          if (
            existing.companyId !== item.companyId ||
            existing.accountsPayableId !== id
          )
            throw new BadRequestException(
              "Identificador já utilizado em outra operação.",
            );
          return { payment: existing, idempotent: true };
        }
        const account = await tx.financialAccount.findFirst({
          where: {
            id: input.financialAccountId,
            companyId: item.companyId,
            active: true,
          },
        });
        if (!account)
          throw new BadRequestException(
            "Conta financeira inválida ou inativa.",
          );
        if (amount > Number(item.openAmount))
          throw new BadRequestException(
            "Pagamento superior ao valor em aberto.",
          );
        const payment = await tx.payment.create({
          data: {
            companyId: item.companyId,
            accountsPayableId: id,
            financialAccountId: input.financialAccountId,
            amount,
            paidAt,
            method,
            notes: input.notes,
            recordedById: input.recordedById,
            recordedByName: input.recordedByName,
            idempotencyKey,
          },
        });
        await tx.financialTransaction.create({
          data: {
            companyId: item.companyId,
            financialAccountId: input.financialAccountId,
            paymentId: payment.id,
            costCenterId: item.costCenterId,
            type: FinancialTransactionType.PAYMENT,
            amount,
            category: item.category,
            description: `Pagamento de ${item.description}`,
            occurredAt: paidAt,
          },
        });
        const open = Math.round((Number(item.openAmount) - amount) * 100) / 100;
        await tx.accountsPayable.update({
          where: { id },
          data: {
            openAmount: open,
            status:
              open === 0 ? PayableStatus.PAID : PayableStatus.PARTIALLY_PAID,
            paymentDate: open === 0 ? paidAt : undefined,
          },
        });
        return { payment, idempotent: false };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}

export function payableNumber(sequence: number) {
  return `PG-${String(sequence).padStart(4, "0")}`;
}

export function receivableNumber(sequence: number) {
  return `RC-${String(sequence).padStart(4, "0")}`;
}
