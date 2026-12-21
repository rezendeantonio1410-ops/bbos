import { BadRequestException, Injectable, NotFoundException, type OnModuleDestroy } from "@nestjs/common";
import { prisma, ReconciliationDirection, ReconciliationStatus } from "@bbos/database";
import { bankTransactionDirection, evaluateReconciliationMatch, financialTransactionDirection, selectUniqueReconciliationPairs } from "@bbos/shared";
import { createHash } from "node:crypto";
import { bankDay } from "./bank-day";

type ReconciliationQuery = { status?: ReconciliationStatus; direction?: ReconciliationDirection; from?: string; to?: string; companyId?: string; financialAccountId?: string; currency?: string; minAmount?: string | number; maxAmount?: string | number; search?: string };
type CreateInput = { companyId: string; financialAccountId?: string; occurredAt: string; description: string; documentReference?: string; counterpartyName?: string; customerId?: string; supplierId?: string; direction: ReconciliationDirection; amount: number; currency?: string; notes?: string };
type BankTransactionInput = { companyId: string; financialAccountId: string; externalId?: string; transactionDate: string; postingDate?: string; description: string; reference?: string; counterparty?: string; direction: "CREDIT" | "DEBIT"; amount: number; currency: string; balanceAfter?: number; source: "MANUAL" | "CSV" | "OFX" | "API" | "OPEN_BANKING" | "OTHER"; rawMetadata?: unknown };
type StatementImportInput = { companyId: string; financialAccountId: string; format: "CSV" | "OFX"; fileName: string; content: string };
type SafeAutoMatchInput = { companyId: string; financialAccountId?: string; from?: string; to?: string; mode?: "PREVIEW" | "APPLY"; actor?: string };
type SafeMatchItem = { id: string; financialAccountId: string | null; occurredAt: Date; documentReference: string | null; counterpartyName: string | null; direction: ReconciliationDirection; amount: { toString(): string } | number | string; currency: string };
type SafeMatchTransaction = { id: string; financialAccountId: string; occurredAt: Date; description: string; type: string; amount: { toString(): string } | number | string; financialAccount: { currency: string }; payment: { accountsReceivable: { customer: { name: string }; salesOrder?: { code: string } | null } | null; accountsPayable: { supplier: { name: string } | null } | null } | null };

@Injectable()
export class ReconciliationService implements OnModuleDestroy {
  readonly database = prisma;
  onModuleDestroy() { return this.database.$disconnect(); }

  async list(query: ReconciliationQuery = {}) {
    const items = await this.database.reconciliationItem.findMany({
      where: { companyId: query.companyId, financialAccountId: query.financialAccountId, currency: query.currency, status: query.status, direction: query.direction, amount: { gte: query.minAmount ? Number(query.minAmount) : undefined, lte: query.maxAmount ? Number(query.maxAmount) : undefined }, occurredAt: { gte: query.from ? new Date(query.from) : undefined, lte: query.to ? new Date(query.to + (query.to.length === 10 ? "T23:59:59.999" : "")) : undefined }, OR: query.search ? [{ description: { contains: query.search, mode: "insensitive" } }, { documentReference: { contains: query.search, mode: "insensitive" } }, { counterpartyName: { contains: query.search, mode: "insensitive" } }, { notes: { contains: query.search, mode: "insensitive" } }] : undefined },
      include: { financialAccount: { include: { financialInstitution: true } }, financialTransaction: { include: { payment: { include: { accountsReceivable: { include: { customer: true, salesOrder: true } }, accountsPayable: { include: { supplier: true } } } }, costCenter: true } }, bankTransaction: true, customer: true, supplier: true, events: { orderBy: { createdAt: "desc" } } },
      orderBy: { occurredAt: "desc" },
    });
    return this.withLinkedOrders(items, query.companyId);
  }

  /**
   * Para onde o dinheiro de cada linha foi: o pedido do lançamento ligado ou,
   * nas baixas feitas pelo extrato, os pedidos citados na nota ("Baixa: P-...").
   */
  private async withLinkedOrders<T extends { notes: string | null; direction: string; financialTransaction: { payment: { accountsReceivable: { customer: { name: string }; salesOrder: { id: string; code: string; orderNumber: string | null } | null } | null } | null } | null }>(items: T[], companyId?: string) {
    const ORDER_CODE = /\b(?:[A-Z]{1,3}-\d{4}-\d{4,}|WEB-\d{8}-[A-Z0-9]+)\b/g;
    // Só nas entradas: nas saídas o mesmo número aparece em comissão e conta a pagar.
    const noteOf = (item: T) => (item.direction === "IN" ? (item.notes ?? "").split(/antes estava em/i)[0] ?? "" : "");
    const codes = new Set<string>();
    for (const item of items) for (const code of noteOf(item).match(ORDER_CODE) ?? []) codes.add(code);
    const orders = codes.size && companyId
      ? await this.database.salesOrder.findMany({ where: { companyId, OR: [{ code: { in: [...codes] } }, { orderNumber: { in: [...codes] } }] }, select: { id: true, code: true, orderNumber: true, customer: { select: { name: true } } } })
      : [];
    const byCode = new Map<string, (typeof orders)[number]>();
    for (const order of orders) { byCode.set(order.code, order); if (order.orderNumber) byCode.set(order.orderNumber, order); }
    return items.map((item) => {
      const linked = new Map<string, { id: string; code: string; customer: string | null }>();
      const receivable = item.financialTransaction?.payment?.accountsReceivable;
      if (receivable?.salesOrder) linked.set(receivable.salesOrder.id, { id: receivable.salesOrder.id, code: receivable.salesOrder.orderNumber ?? receivable.salesOrder.code, customer: receivable.customer?.name ?? null });
      // Só a parte "Baixa: ..." da nota; o que vem depois de "antes estava em" é histórico.
      for (const code of noteOf(item).match(ORDER_CODE) ?? []) {
        const order = byCode.get(code);
        if (order && !linked.has(order.id)) linked.set(order.id, { id: order.id, code: order.orderNumber ?? order.code, customer: order.customer?.name ?? null });
      }
      return { ...item, linkedOrders: [...linked.values()] };
    });
  }

  async summary(query: ReconciliationQuery = {}) {
    const items = await this.list(query);
    const byCurrency = Object.values(items.reduce<Record<string, { currency: string; totalMovimentado: number; entradas: number; saidas: number; conciliado: number; pendente: number; divergente: number; quantidade: number }>>((acc, item) => {
      const currency = item.currency || "BRL";
      const entry = acc[currency] ?? (acc[currency] = { currency, totalMovimentado: 0, entradas: 0, saidas: 0, conciliado: 0, pendente: 0, divergente: 0, quantidade: 0 });
      entry.totalMovimentado += Number(item.amount);
      entry[item.direction === "IN" ? "entradas" : "saidas"] += Number(item.amount);
      entry.quantidade += 1;
      if (item.status === "MATCHED" || item.status === "PARTIALLY_MATCHED") entry.conciliado += Number(item.matchedAmount);
      if (item.status === "PENDING") entry.pendente += 1;
      if (item.status === "DIVERGENT") entry.divergente += 1;
      return acc;
    }, {}));
    const onlyCurrency = byCurrency.length === 1 ? byCurrency[0] : undefined;
    const total = onlyCurrency?.totalMovimentado ?? 0;
    const reconciled = onlyCurrency?.conciliado ?? 0;
    const countByStatus = (status: ReconciliationStatus) => items.filter((item) => item.status === status).length;
    return { totalMovimentado: total, entradas: onlyCurrency?.entradas ?? 0, saidas: onlyCurrency?.saidas ?? 0, conciliado: reconciled, moedasMistas: byCurrency.length > 1, porMoeda: byCurrency, pendente: countByStatus("PENDING"), divergente: countByStatus("DIVERGENT"), parcialmenteConciliado: countByStatus("PARTIALLY_MATCHED"), ignorado: countByStatus("IGNORED"), percentualConciliado: total ? Number(((reconciled / total) * 100).toFixed(2)) : 0, quantidade: items.length };
  }

  async control(companyId: string) {
    const [accounts, bankTransactions, unresolvedItems] = await Promise.all([
      this.database.financialAccount.findMany({ where: { companyId, active: true }, include: { financialInstitution: true }, orderBy: [{ currency: "asc" }, { name: "asc" }] }),
      this.database.bankTransaction.findMany({ where: { companyId }, orderBy: [{ financialAccountId: "asc" }, { transactionDate: "asc" }] }),
      this.database.reconciliationItem.findMany({ where: { companyId, status: { in: ["PENDING", "PARTIALLY_MATCHED", "DIVERGENT"] } }, orderBy: { occurredAt: "asc" } }),
    ]);
    const now = Date.now();
    return {
      generatedAt: new Date().toISOString(),
      accounts: accounts.map((account) => {
        const statement = bankTransactions.filter((item) => item.financialAccountId === account.id);
        const unresolved = unresolvedItems.filter((item) => item.financialAccountId === account.id);
        const pending = unresolved.filter((item) => item.status === "PENDING");
        const divergences = unresolved.filter((item) => item.status !== "PENDING");
        const latest = statement.at(-1);
        const first = statement[0];
        const lastImportAt = statement.reduce<Date | null>((value, item) => !value || item.importedAt > value ? item.importedAt : value, null);
        const daysSinceImport = lastImportAt ? Math.max(0, Math.floor((now - lastImportAt.getTime()) / 86400000)) : null;
        const state = !statement.length ? "NO_STATEMENT" : divergences.length ? "DIVERGENT" : daysSinceImport !== null && daysSinceImport > 3 ? "STALE" : pending.length ? "PENDING" : "RECONCILED";
        return {
          id: account.id,
          name: account.name,
          institution: account.financialInstitution?.name ?? "Instituição não informada",
          currency: account.currency,
          accountNumberMasked: account.accountNumberMasked,
          state,
          importedTransactions: statement.length,
          statementFrom: first?.transactionDate ?? null,
          statementTo: latest?.transactionDate ?? null,
          lastImportAt,
          daysSinceImport,
          bankBalance: latest?.balanceAfter ?? null,
          pendingCount: pending.length,
          pendingAmount: pending.reduce((total, item) => total + Number(item.difference || item.amount), 0),
          divergenceCount: divergences.length,
          divergenceAmount: divergences.reduce((total, item) => total + Math.abs(Number(item.difference)), 0),
          oldestPendingAt: unresolved[0]?.occurredAt ?? null,
        };
      }),
    };
  }

  async create(input: CreateInput) {
    if (!input.companyId || input.amount <= 0) throw new BadRequestException("Empresa e valor positivo são obrigatórios.");
    return this.database.$transaction(async (tx) => {
      const account = input.financialAccountId ? await tx.financialAccount.findFirst({ where: { id: input.financialAccountId, companyId: input.companyId, active: true } }) : null;
      if (input.financialAccountId && !account) throw new BadRequestException("Conta financeira inválida para a empresa.");
      const currency = (input.currency ?? account?.currency ?? "BRL").toUpperCase();
      if (account && account.currency.toUpperCase() !== currency) throw new BadRequestException("A moeda do item deve ser a mesma da conta financeira.");
      const item = await tx.reconciliationItem.create({ data: { companyId: input.companyId, financialAccountId: input.financialAccountId, occurredAt: bankDay(input.occurredAt), description: input.description, documentReference: input.documentReference, counterpartyName: input.counterpartyName, customerId: input.customerId, supplierId: input.supplierId, direction: input.direction, amount: input.amount, currency, difference: input.amount, notes: input.notes } });
      await tx.reconciliationEvent.create({ data: { companyId: input.companyId, reconciliationItemId: item.id, statusTo: "PENDING", matchedAmount: 0, difference: input.amount, action: "CREATED" } });
      return item;
    });
  }

  async accounts(companyId?: string) {
    return this.database.financialAccount.findMany({ where: { companyId, active: true }, include: { financialInstitution: true }, orderBy: [{ currency: "asc" }, { name: "asc" }] });
  }

  async institutions(companyId?: string) {
    return this.database.financialInstitution.findMany({ where: { companyId, active: true }, include: { accounts: { where: { active: true } } }, orderBy: { name: "asc" } });
  }

  async bankTransactions(query: { companyId?: string; financialAccountId?: string; currency?: string; status?: ReconciliationStatus } = {}) {
    return this.database.bankTransaction.findMany({ where: { companyId: query.companyId, financialAccountId: query.financialAccountId, currency: query.currency, reconciliationStatus: query.status }, include: { financialAccount: { include: { financialInstitution: true } }, reconciliationItem: true }, orderBy: { transactionDate: "desc" } });
  }

  async importBankTransaction(input: BankTransactionInput) {
    if (input.amount <= 0) throw new BadRequestException("O valor da movimentação deve ser positivo.");
    return this.database.$transaction(async (tx) => {
      const account = await tx.financialAccount.findFirst({ where: { id: input.financialAccountId, companyId: input.companyId, active: true } });
      if (!account) throw new BadRequestException("Conta financeira inválida para a empresa.");
      if (account.currency.toUpperCase() !== input.currency.toUpperCase()) throw new BadRequestException("A moeda da movimentação não corresponde à conta.");
      const externalId = input.externalId || this.fingerprint(input);
      const existing = await tx.bankTransaction.findUnique({ where: { financialAccountId_externalId: { financialAccountId: input.financialAccountId, externalId } }, include: { reconciliationItem: true } });
      if (existing) return { transaction: existing, idempotent: true };
      const transaction = await tx.bankTransaction.create({ data: { companyId: input.companyId, financialAccountId: input.financialAccountId, externalId, transactionDate: bankDay(input.transactionDate), postingDate: input.postingDate ? bankDay(input.postingDate) : undefined, description: input.description, reference: input.reference, counterparty: input.counterparty, direction: input.direction, amount: input.amount, currency: input.currency.toUpperCase(), balanceAfter: input.balanceAfter, source: input.source, rawMetadata: input.rawMetadata as object | undefined } });
      const item = await tx.reconciliationItem.create({ data: { companyId: input.companyId, financialAccountId: input.financialAccountId, bankTransactionId: transaction.id, occurredAt: transaction.transactionDate, description: transaction.description, documentReference: transaction.reference, counterpartyName: transaction.counterparty, direction: bankTransactionDirection(transaction.direction), amount: transaction.amount, currency: transaction.currency, difference: transaction.amount } });
      await tx.reconciliationEvent.create({ data: { companyId: input.companyId, reconciliationItemId: item.id, statusTo: "PENDING", matchedAmount: 0, difference: transaction.amount, action: "IMPORTED" } });
      return { transaction, item, idempotent: false };
    });
  }

  private fingerprint(input: Pick<BankTransactionInput, "transactionDate" | "description" | "direction" | "amount" | "currency" | "reference">) {
    return "bbos-" + createHash("sha256").update([input.transactionDate.slice(0, 10), input.description.trim().toLowerCase(), input.direction, Number(input.amount).toFixed(2), input.currency.toUpperCase(), input.reference ?? ""].join("|")).digest("hex").slice(0, 32);
  }

  private parseStatement(input: StatementImportInput, currency: string): BankTransactionInput[] {
    if (!input.content.trim()) throw new BadRequestException("O arquivo de extrato está vazio.");
    if (input.format === "OFX") {
      const blocks = input.content.match(/<STMTTRN>[\s\S]*?(?=<STMTTRN>|<\/BANKTRANLIST>)/gi) ?? [];
      return blocks.map((block) => {
        const field = (name: string) => block.match(new RegExp(`<${name}>([^<\\r\\n]+)`, "i"))?.[1]?.trim();
        const amount = Number((field("TRNAMT") ?? "0").replace(",", "."));
        const rawDate = field("DTPOSTED") ?? "";
        return { companyId: input.companyId, financialAccountId: input.financialAccountId, externalId: field("FITID"), transactionDate: `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`, description: field("MEMO") ?? field("NAME") ?? "Movimentação bancária", reference: field("CHECKNUM") ?? field("REFNUM"), counterparty: field("NAME"), direction: amount >= 0 ? "CREDIT" : "DEBIT", amount: Math.abs(amount), currency, source: "OFX", rawMetadata: { fileName: input.fileName } };
      });
    }
    const lines = input.content.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
    const delimiter = (lines[0]?.match(/;/g)?.length ?? 0) >= (lines[0]?.match(/,/g)?.length ?? 0) ? ";" : ",";
    const cells = (line: string) => line.split(delimiter).map((value) => value.trim().replace(/^"|"$/g, ""));
    const headers = cells(lines.shift() ?? "").map((value) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    const index = (...names: string[]) => headers.findIndex((header) => names.includes(header));
    const dateIndex = index("data", "date", "transactiondate"); const descriptionIndex = index("descricao", "description", "historico"); const amountIndex = index("valor", "amount");
    if ([dateIndex, descriptionIndex, amountIndex].some((value) => value < 0)) throw new BadRequestException("CSV deve conter as colunas data, descrição e valor.");
    return lines.map((line, row) => { const value = cells(line); const normalized = value[amountIndex]!.replace(/\./g, "").replace(",", "."); const amount = Number(normalized); const rawDate = value[dateIndex]!; const [day, month, year] = rawDate.includes("/") ? rawDate.split("/") : []; return { companyId: input.companyId, financialAccountId: input.financialAccountId, externalId: value[index("id", "externalid", "fitid")] || undefined, transactionDate: year ? `${year}-${month}-${day}` : rawDate, description: value[descriptionIndex]!, reference: value[index("referencia", "reference", "documento")] || undefined, counterparty: value[index("contraparte", "counterparty", "favorecido")] || undefined, direction: amount >= 0 ? "CREDIT" : "DEBIT", amount: Math.abs(amount), currency, source: "CSV", rawMetadata: { fileName: input.fileName, row: row + 2 } }; });
  }

  async importStatement(input: StatementImportInput) {
    const account = await this.database.financialAccount.findFirst({ where: { id: input.financialAccountId, companyId: input.companyId, active: true }, include: { financialInstitution: true } });
    if (!account) throw new BadRequestException("Conta financeira inválida para a empresa.");
    const rows = this.parseStatement(input, account.currency);
    if (!rows.length) throw new BadRequestException("Nenhum lançamento válido foi encontrado no extrato.");
    const results = [];
    for (const row of rows) results.push(await this.importBankTransaction(row));
    const imported = results.filter((result) => !result.idempotent).length;
    const dates = rows.map((row) => row.transactionDate).sort();
    return { bank: account.financialInstitution?.name ?? "Instituição não informada", account: account.name, accountId: account.id, currency: account.currency, format: input.format, fileName: input.fileName, period: { from: dates[0], to: dates.at(-1) }, total: rows.length, imported, duplicates: rows.length - imported };
  }

  async suggestions(id: string, companyId?: string) {
    const item = await this.database.reconciliationItem.findFirst({ where: { id, ...(companyId ? { companyId } : {}) }, include: { financialAccount: true } });
    if (!item) throw new NotFoundException("Item de conciliação não encontrado.");
    const transactions = await this.database.financialTransaction.findMany({ where: { companyId: item.companyId, reconciliationItem: null, occurredAt: { gte: new Date(item.occurredAt.getTime() - 7 * 86400000), lte: new Date(item.occurredAt.getTime() + 7 * 86400000) } }, include: { financialAccount: true, costCenter: true, payment: { include: { accountsReceivable: { include: { customer: true, salesOrder: true } }, accountsPayable: { include: { supplier: true } } } } } });
    return transactions.map((transaction) => { const counterparty = transaction.payment?.accountsReceivable?.customer.name ?? transaction.payment?.accountsPayable?.supplier?.name; const result = evaluateReconciliationMatch({ externalAmount: Number(item.amount), externalDirection: item.direction, externalDate: item.occurredAt, externalReference: item.documentReference, externalCounterparty: item.counterpartyName, externalAccountId: item.financialAccountId, transactionAccountId: transaction.financialAccountId, externalCurrency: item.currency, transactionCurrency: transaction.financialAccount.currency, transactionAmount: Number(transaction.amount), transactionDirection: financialTransactionDirection(transaction.type), transactionDate: transaction.occurredAt, transactionReference: transaction.payment?.accountsReceivable?.salesOrder?.code ?? transaction.description, transactionCounterparty: counterparty }); const score = (result.reasons.length * 20) + (Number(transaction.amount) === Number(item.amount) ? 40 : 0) + (financialTransactionDirection(transaction.type) === item.direction ? 20 : 0); return { id: transaction.id, occurredAt: transaction.occurredAt, amount: transaction.amount, direction: financialTransactionDirection(transaction.type), category: transaction.category, description: transaction.description, counterparty, document: transaction.payment?.accountsReceivable?.salesOrder?.code, score: Math.min(score, 100), reasons: result.reasons }; }).filter((candidate) => candidate.score >= 40).sort((a, b) => b.score - a.score).slice(0, 5);
  }

  async match(id: string, financialTransactionId: string, matchedAmount?: number, companyId?: string, actor?: string) {
    return this.database.$transaction(async (tx) => {
      const item = await tx.reconciliationItem.findFirst({ where: { id, ...(companyId ? { companyId } : {}) }, include: { financialTransaction: true } });
      if (!item) throw new NotFoundException("Item de conciliação não encontrado.");
      if (item.financialTransactionId === financialTransactionId) return { item, idempotent: true };
      if (item.financialTransactionId) throw new BadRequestException("Este item já está conciliado com outro lançamento.");
      const transaction = await tx.financialTransaction.findUnique({ where: { id: financialTransactionId }, include: { payment: { include: { accountsReceivable: { include: { customer: true } }, accountsPayable: { include: { supplier: true } } } } } });
      if (!transaction) throw new NotFoundException("Lançamento financeiro não encontrado.");
      const linked = await tx.reconciliationItem.findUnique({ where: { financialTransactionId } });
      if (linked) throw new BadRequestException("Este lançamento já está vinculado a outro item de conciliação.");
      if (transaction.companyId !== item.companyId) throw new BadRequestException("Item e lançamento pertencem a empresas diferentes.");
      const account = await tx.financialAccount.findUnique({ where: { id: transaction.financialAccountId } });
      const result = evaluateReconciliationMatch({ externalAmount: Number(item.amount), externalDirection: item.direction, externalDate: item.occurredAt, externalReference: item.documentReference, externalCounterparty: item.counterpartyName, externalAccountId: item.financialAccountId, transactionAccountId: transaction.financialAccountId, externalCurrency: item.currency, transactionCurrency: account?.currency, transactionAmount: Number(transaction.amount), transactionDirection: financialTransactionDirection(transaction.type), transactionDate: transaction.occurredAt, transactionReference: transaction.description, transactionCounterparty: transaction.payment?.accountsReceivable?.customer.name ?? transaction.payment?.accountsPayable?.supplier?.name, matchedAmount });
      const updated = await tx.reconciliationItem.update({ where: { id }, data: { financialTransactionId, matchedAmount: result.matchedAmount, difference: result.difference, status: result.status, matchedAt: new Date() }, include: { financialTransaction: true, events: true } });
      if (item.bankTransactionId) await tx.bankTransaction.update({ where: { id: item.bankTransactionId }, data: { reconciliationStatus: result.status } });
      await tx.reconciliationEvent.create({ data: { companyId: item.companyId, reconciliationItemId: id, financialTransactionId, statusFrom: item.status, statusTo: result.status, matchedAmount: result.matchedAmount, difference: result.difference, action: "MATCHED", actor } });
      return { item: updated, result, idempotent: false };
    });
  }

  private normalize(value?: string | null) {
    return value?.trim().toLocaleLowerCase("pt-BR") || undefined;
  }

  private safeCandidates(item: SafeMatchItem, transactions: SafeMatchTransaction[]) {
    const itemReference = this.normalize(item.documentReference);
    const itemCounterparty = this.normalize(item.counterpartyName);
    return transactions.flatMap((transaction) => {
      const transactionReference = this.normalize(transaction.payment?.accountsReceivable?.salesOrder?.code ?? transaction.description);
      const transactionCounterparty = this.normalize(transaction.payment?.accountsReceivable?.customer.name ?? transaction.payment?.accountsPayable?.supplier?.name);
      const daysApart = Math.abs(item.occurredAt.getTime() - transaction.occurredAt.getTime()) / 86400000;
      const sameDay = daysApart < 1;
      const referenceMatches = Boolean(itemReference && transactionReference && (transactionReference === itemReference || transactionReference.includes(itemReference)));
      const counterpartyMatches = Boolean(itemCounterparty && transactionCounterparty && transactionCounterparty === itemCounterparty);
      const compatible = transaction.financialAccountId === item.financialAccountId
        && financialTransactionDirection(transaction.type) === item.direction
        && transaction.financialAccount.currency.toUpperCase() === item.currency.toUpperCase()
        && Number(transaction.amount) === Number(item.amount)
        && daysApart <= 3;
      if (!compatible || (!referenceMatches && !counterpartyMatches && !sameDay)) return [];
      const reasons = ["mesma conta, moeda, direção e valor", referenceMatches ? "documento correspondente" : null, counterpartyMatches ? "cliente/fornecedor correspondente" : null, sameDay ? "mesma data" : "data dentro de 3 dias"].filter(Boolean) as string[];
      return [{ transaction, reasons }];
    });
  }

  async safeAutoMatch(input: SafeAutoMatchInput) {
    const items = await this.database.reconciliationItem.findMany({
      where: { companyId: input.companyId, financialAccountId: input.financialAccountId, status: "PENDING", financialTransactionId: null, occurredAt: { gte: input.from ? new Date(input.from) : undefined, lte: input.to ? new Date(input.to + (input.to.length === 10 ? "T23:59:59.999" : "")) : undefined } },
      orderBy: { occurredAt: "asc" },
    });
    const transactions = await this.database.financialTransaction.findMany({
      where: { companyId: input.companyId, financialAccountId: input.financialAccountId, reconciliationItem: null },
      include: { financialAccount: true, payment: { include: { accountsReceivable: { include: { customer: true, salesOrder: true } }, accountsPayable: { include: { supplier: true } } } } },
    });
    const ready: Array<{ reconciliationItemId: string; financialTransactionId: string; occurredAt: Date; description: string; amount: number; currency: string; reasons: string[] }> = [];
    const evaluated = items.map((item) => ({ item, candidates: this.safeCandidates(item, transactions) }));
    const selection = selectUniqueReconciliationPairs(items.map((item) => item.id), evaluated.flatMap((entry) => entry.candidates.map((candidate) => ({ itemId: entry.item.id, transactionId: candidate.transaction.id }))));
    for (const pair of selection.safe) {
      const entry = evaluated.find((value) => value.item.id === pair.itemId)!;
      const item = entry.item;
      const candidate = entry.candidates.find((value) => value.transaction.id === pair.transactionId)!;
      ready.push({ reconciliationItemId: item.id, financialTransactionId: candidate.transaction.id, occurredAt: item.occurredAt, description: item.description, amount: Number(item.amount), currency: item.currency, reasons: candidate.reasons });
    }
    const ambiguous = selection.ambiguousItemIds.length;
    const withoutMatch = selection.unmatchedItemIds.length;
    if (input.mode !== "APPLY") return { mode: "PREVIEW", totalPending: items.length, readyCount: ready.length, ambiguousCount: ambiguous, withoutMatchCount: withoutMatch, ready };
    const applied = [];
    const failures = [];
    for (const candidate of ready) {
      try {
        await this.match(candidate.reconciliationItemId, candidate.financialTransactionId, undefined, input.companyId, input.actor);
        applied.push(candidate.reconciliationItemId);
      } catch (error) {
        failures.push({ reconciliationItemId: candidate.reconciliationItemId, reason: error instanceof Error ? error.message : "Falha ao conciliar." });
      }
    }
    return { mode: "APPLY", totalPending: items.length, readyCount: ready.length, appliedCount: applied.length, ambiguousCount: ambiguous, withoutMatchCount: withoutMatch, failures };
  }

  async autoMatch(id: string, companyId?: string, actor?: string) {
    const item = await this.database.reconciliationItem.findFirst({ where: { id, ...(companyId ? { companyId } : {}) } });
    if (!item) throw new NotFoundException("Item de conciliação não encontrado.");
    if (item.financialTransactionId) return { idempotent: true, item };
    const transactions = await this.database.financialTransaction.findMany({ where: { companyId: item.companyId, financialAccountId: item.financialAccountId ?? undefined, occurredAt: { gte: new Date(item.occurredAt.getTime() - 3 * 24 * 60 * 60 * 1000), lte: new Date(item.occurredAt.getTime() + 3 * 24 * 60 * 60 * 1000) }, reconciliationItem: null }, include: { financialAccount: true, payment: { include: { accountsReceivable: { include: { customer: true, salesOrder: true } }, accountsPayable: { include: { supplier: true } } } } }, orderBy: { occurredAt: "asc" } });
    const candidates = this.safeCandidates(item, transactions);
    if (candidates.length !== 1) return { item, matched: false, reason: candidates.length > 1 ? "Mais de uma correspondência possível; confirme manualmente." : "Nenhuma correspondência segura encontrada." };
    return this.match(id, candidates[0]!.transaction.id, undefined, companyId, actor);
  }

  async unmatch(id: string, companyId?: string, actor?: string) {
    return this.database.$transaction(async (tx) => {
      const item = await tx.reconciliationItem.findFirst({ where: { id, ...(companyId ? { companyId } : {}) } });
      if (!item) throw new NotFoundException("Item de conciliação não encontrado.");
      if (!item.financialTransactionId) return { item, idempotent: true };
      const updated = await tx.reconciliationItem.update({ where: { id }, data: { financialTransactionId: null, matchedAmount: 0, difference: item.amount, status: "PENDING", matchedAt: null }, include: { events: true } });
      if (item.bankTransactionId) await tx.bankTransaction.update({ where: { id: item.bankTransactionId }, data: { reconciliationStatus: "PENDING" } });
      await tx.reconciliationEvent.create({ data: { companyId: item.companyId, reconciliationItemId: id, financialTransactionId: item.financialTransactionId, statusFrom: item.status, statusTo: "PENDING", matchedAmount: 0, difference: item.amount, action: "UNMATCHED", actor } });
      return { item: updated, idempotent: false };
    });
  }

  async ignore(id: string, companyId?: string, actor?: string) {
    return this.database.$transaction(async (tx) => {
      const item = await tx.reconciliationItem.findFirst({ where: { id, ...(companyId ? { companyId } : {}) } });
      if (!item) throw new NotFoundException("Item de conciliação não encontrado.");
      if (item.financialTransactionId) throw new BadRequestException("Desconcilie o item antes de ignorá-lo.");
      const updated = await tx.reconciliationItem.update({ where: { id }, data: { status: "IGNORED" } });
      if (item.bankTransactionId) await tx.bankTransaction.update({ where: { id: item.bankTransactionId }, data: { reconciliationStatus: "IGNORED" } });
      await tx.reconciliationEvent.create({ data: { companyId: item.companyId, reconciliationItemId: id, statusFrom: item.status, statusTo: "IGNORED", difference: item.amount, action: "IGNORED", actor } });
      return updated;
    });
  }
}
