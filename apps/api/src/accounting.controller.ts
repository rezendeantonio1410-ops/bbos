import { BadRequestException, Controller, Get, Query, Req, Res } from "@nestjs/common";
import type { Request } from "express";
import { prisma } from "@bbos/database";
import { AuthService } from "./auth.service";
import { requireSession } from "./auth-context";
import {
  UF_NAME,
  bankBalanceAt,
  blingNoteIcms,
  buildZip,
  closeChecklist,
  closeMonth,
  movementsByState,
  nfeXmlTaxes,
  normalizeUf,
  toCsv,
  ufFromAccessKey,
} from "./accounting-close";

const HOME_UF = "PR";
const n = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const day = (value: unknown) => (value ? new Date(value as string).toISOString().slice(0, 10) : null);
const brDay = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

/** Espaço do contador: fechamento do mês, somente leitura (exceto os créditos de ICMS, em etapa futura). */
@Controller("accounting")
export class AccountingController {
  private readonly db = prisma;
  constructor(private readonly auth: AuthService) {}

  @Get("close")
  async close(@Req() request: Request, @Query("month") month?: string) {
    const actor = await requireSession(request, this.auth);
    const data = await this.collect(actor.companyId, month);
    const publicData: Partial<typeof data> = { ...data };
    delete publicData.xmlByInbound;
    return publicData;
  }

  @Get("close/package")
  async closePackage(@Req() request: Request, @Res() response: any, @Query("month") month?: string) {
    const actor = await requireSession(request, this.auth);
    const data = await this.collect(actor.companyId, month);
    const files: Array<{ name: string; content: Buffer | string }> = [];
    const missingXml: string[] = [];

    files.push({
      name: "1-notas-de-saida.csv",
      content: toCsv(
        ["Número", "Série", "Emissão", "Situação", "Cliente", "UF", "CFOP", "CST ICMS", "ICMS", "Valor", "Pedido", "Chave de acesso"],
        data.outbound.map((row) => [row.number, row.series, brDay(row.day), row.status === "CANCELLED" ? "Cancelada" : "Autorizada", row.customerName, row.uf, row.cfops.join(" "), row.cst.join(" "), row.icms, row.amount, row.orderCode, row.accessKey]),
      ),
    });
    files.push({
      name: "2-notas-de-entrada.csv",
      content: toCsv(
        ["Número", "Emissão", "Fornecedor", "UF", "Natureza", "CFOP", "Alíquota ICMS", "Base ICMS", "ICMS", "Valor", "XML", "Chave de acesso"],
        data.inbound.map((row) => [row.number, brDay(row.day), row.issuerName, row.uf, row.operationNature, row.cfops.join(" "), row.rates.map((r) => `${r}%`).join(" "), row.icmsBase, row.icms, row.amount, row.hasXml ? "Sim" : "Não", row.accessKey]),
      ),
    });
    files.push({
      name: "3-recebimentos.csv",
      content: toCsv(
        ["Cliente", "Pedido", "NF", "Emissão", "Vencimento", "Pagamento", "Situação", "Valor", "Em aberto"],
        data.receivables.map((row) => [row.customerName, row.orderCode, row.invoiceId, brDay(row.issueDate), brDay(row.dueDate), brDay(row.paymentDate), row.status === "PAID" ? "Recebido" : "Em aberto", row.amount, row.openAmount]),
      ),
    });
    files.push({
      name: "4-pagamentos.csv",
      content: toCsv(
        ["Descrição", "Fornecedor", "Categoria", "Centro de custo", "Documento", "Nº documento", "Pagamento", "Valor", "Comprovante"],
        data.payables.map((row) => [row.description, row.supplierName, row.category, row.costCenter, row.documentType, row.documentNumber, brDay(row.paymentDate), row.amount, row.hasDocument ? "Anexado" : "Falta"]),
      ),
    });
    files.push({
      name: "5-extrato-bancario.csv",
      content: toCsv(
        ["Data", "Conta", "Descrição", "Tipo", "Valor"],
        data.bank.transactions.map((row) => [brDay(row.date), row.account, row.description, row.direction === "DEBIT" ? "Saída" : "Entrada", row.direction === "DEBIT" ? -Math.abs(row.amount) : Math.abs(row.amount)]),
      ),
    });
    files.push({
      name: "6-vendas-e-compras-por-estado.csv",
      content: toCsv(
        ["Movimento", "Estado", "Notas", "Valor", "ICMS destacado", "Operação"],
        data.states.map((row) => [row.movement === "SALE" ? "Venda" : "Compra", UF_NAME[row.uf] ?? row.uf, row.count, row.amount, row.icms, row.uf === "EX" ? "Exportação" : row.interstate ? "Interestadual" : "Interna"]),
      ),
    });
    files.push({
      name: "7-estoque.csv",
      content: toCsv(
        ["Item", "Quantidade", "Unidade", "Custo"],
        data.stock.items.map((row) => [row.label, row.quantity, row.unit, row.cost]),
      ),
    });
    files.push({
      name: "8-icms-do-mes.csv",
      content: toCsv(
        ["Lançamento", "Documentos", "Crédito", "Débito"],
        [
          ["Créditos das notas de entrada (XML)", data.icms.creditDocuments, data.icms.credits, null],
          ["Débitos das notas de saída", data.icms.debitDocuments, null, data.icms.debits],
        ],
      ),
    });

    for (const row of data.inbound) {
      const xml = data.xmlByInbound.get(row.id);
      if (xml) files.push({ name: `xml-entradas/${row.accessKey || row.id}.xml`, content: xml });
      else missingXml.push(`Entrada nº ${row.number ?? "?"} (${row.issuerName ?? "fornecedor"}) sem XML no BBOS`);
    }
    const outboundXml = await this.fetchOutboundXml(data.outbound);
    for (const row of data.outbound) {
      const xml = outboundXml.get(row.id);
      if (xml) files.push({ name: `xml-saidas/${row.accessKey || row.id}.xml`, content: xml });
      else missingXml.push(`Saída nº ${row.number ?? "?"}: baixar no Bling (${row.xmlUrl ?? "sem link"})`);
    }

    files.unshift({
      name: "LEIA-ME.txt",
      content: [
        `Bispo Coffees · pacote contábil de ${data.period.label}`,
        `Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} pelo BBOS.`,
        `Regime: ${data.taxRegime === "LUCRO_REAL" ? "Lucro Real" : data.taxRegime ?? "não informado"}.`,
        "",
        `Notas de saída: ${data.totals.outboundCount} · R$ ${data.totals.outboundAmount.toFixed(2).replace(".", ",")}`,
        `Notas de entrada: ${data.totals.inboundCount} · R$ ${data.totals.inboundAmount.toFixed(2).replace(".", ",")}`,
        `Pagamentos: ${data.totals.payablesCount} · R$ ${data.totals.payablesAmount.toFixed(2).replace(".", ",")}`,
        "",
        "Planilhas em CSV (abrem no Excel): separador ponto e vírgula, decimais com vírgula.",
        "O estoque é a posição na data de geração do pacote.",
        ...(missingXml.length ? ["", "Arquivos que não vieram neste pacote:", ...missingXml.map((line) => `- ${line}`)] : []),
      ].join("\r\n"),
    });

    const zip = buildZip(files);
    response.set({
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="bispo-contabil-${data.period.month}.zip"`,
      "Content-Length": zip.length,
      "Cache-Control": "private, no-store",
    });
    response.send(zip);
  }

  private async fetchOutboundXml(rows: Array<{ id: string; xmlUrl: string | null }>) {
    const result = new Map<string, string>();
    const queue = rows.filter((row) => row.xmlUrl && /^https:\/\/(www\.)?bling\.com\.br\//.test(row.xmlUrl));
    const worker = async () => {
      for (let row = queue.shift(); row; row = queue.shift()) {
        try {
          const response = await fetch(row.xmlUrl!, { signal: AbortSignal.timeout(8000) });
          const text = response.ok ? await response.text() : "";
          if (/<(nfeProc|NFe)\b/.test(text)) result.set(row.id, text);
        } catch {
          // fica listado no LEIA-ME
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return result;
  }

  private async collect(companyId: string, monthInput?: string) {
    let period;
    try {
      period = closeMonth(monthInput);
    } catch {
      throw new BadRequestException("Mês inválido. Use o formato AAAA-MM.");
    }
    const { from, to } = period;

    const [outboundRows, inboundRows, receivableRows, payableRows, bankRows, stockRows, settingsRows] = await Promise.all([
      this.db.$queryRawUnsafe<any[]>(
        `WITH f AS (
           SELECT f.*, COALESCE(f."issueDate",
                    CASE WHEN f."payloadSnapshot"->'blingNfe'->>'dataEmissao' ~ '^\\d{4}-\\d{2}-\\d{2}'
                         THEN (left(f."payloadSnapshot"->'blingNfe'->>'dataEmissao',10))::timestamp END,
                    f."createdAt" - interval '3 hours') AS "fiscalDay"
             FROM "FiscalDocument" f
            WHERE f."companyId"=$1 AND f.direction='OUTBOUND' AND f.status IN ('AUTHORIZED','CANCELLED')
         )
         SELECT f.id,f.status,f."accessKey",f."totalAmount",f."fiscalDay",
                COALESCE(f.number, f."payloadSnapshot"->'blingNfe'->>'numero') AS number,
                COALESCE(f.series, f."payloadSnapshot"->'blingNfe'->>'serie') AS series,
                f."payloadSnapshot"->'blingNfe'->'itens' AS items,
                f."payloadSnapshot"->'blingNfe'->>'xml' AS "xmlUrl",
                f."payloadSnapshot"->'blingNfe'->>'linkDanfe' AS "danfeUrl",
                c.name AS "customerName", c.state AS "customerState", c."countryCode" AS "customerCountry",
                so.code AS "orderCode"
           FROM f
           LEFT JOIN "SalesOrder" so ON so.id=f."salesOrderId"
           LEFT JOIN "Customer" c ON c.id=COALESCE(f."customerId", so."customerId")
          WHERE f."fiscalDay" >= $2::date AND f."fiscalDay" < $3::date
          ORDER BY f."fiscalDay" DESC, number DESC`,
        companyId, from, to,
      ),
      this.db.$queryRawUnsafe<any[]>(
        `SELECT f.id,f.status,f.number,f.series,f."accessKey",f."totalAmount",f."operationNature",f."xmlContent",
                COALESCE(f."issueDate", f."createdAt" - interval '3 hours') AS "fiscalDay",
                COALESCE(f."issuerName", s.name) AS "issuerName", s.state AS "supplierState"
           FROM "FiscalDocument" f
           LEFT JOIN "Supplier" s ON s.id=f."supplierId"
          WHERE f."companyId"=$1 AND f.direction='INBOUND' AND f.status <> 'CANCELLED'
            AND COALESCE(f."issueDate", f."createdAt" - interval '3 hours') >= $2::date
            AND COALESCE(f."issueDate", f."createdAt" - interval '3 hours') < $3::date
          ORDER BY "fiscalDay" DESC`,
        companyId, from, to,
      ),
      this.db.$queryRawUnsafe<any[]>(
        `SELECT r.id,r."invoiceId",r."issueDate",r."dueDate",r."paymentDate",r.status::text AS status,
                r.amount::float AS amount,r."openAmount"::float AS "openAmount",
                c.name AS "customerName", so.code AS "orderCode"
           FROM "AccountsReceivable" r
           LEFT JOIN "Customer" c ON c.id=r."customerId"
           LEFT JOIN "SalesOrder" so ON so.id=r."salesOrderId"
          WHERE r."companyId"=$1 AND r."issueDate" >= $2::date AND r."issueDate" < $3::date
          ORDER BY r."issueDate" DESC`,
        companyId, from, to,
      ),
      this.db.$queryRawUnsafe<any[]>(
        `SELECT p.id,p.description,p.category,p."documentType",p."documentNumber",p."documentUrl",
                p."paymentDate",p.amount::float AS amount, s.name AS "supplierName", cc.name AS "costCenter"
           FROM "AccountsPayable" p
           LEFT JOIN "Supplier" s ON s.id=p."supplierId"
           LEFT JOIN "CostCenter" cc ON cc.id=p."costCenterId"
          WHERE p."companyId"=$1 AND p.status='PAID'
            AND p."paymentDate" >= $2::date AND p."paymentDate" < $3::date
          ORDER BY p."paymentDate" DESC`,
        companyId, from, to,
      ),
      this.db.$queryRawUnsafe<any[]>(
        `SELECT t."transactionDate" AS date,t.description,t.direction::text AS direction,t.amount::float AS amount,
                a.name AS account
           FROM "BankTransaction" t
           LEFT JOIN "FinancialAccount" a ON a.id=t."financialAccountId"
          WHERE t."companyId"=$1
          ORDER BY t."transactionDate" ASC`,
        companyId,
      ),
      this.db.$queryRawUnsafe<any[]>(
        `SELECT 'GREEN' AS key, SUM("currentWeightKg")::float AS quantity,
                SUM(CASE WHEN "initialWeightKg">0 THEN COALESCE("landedCost","purchaseCost")*"currentWeightKg"/"initialWeightKg" END)::float AS cost
           FROM "CoffeeLot" WHERE "companyId"=$1 AND "currentWeightKg">0
         UNION ALL
         SELECT 'ROASTED', SUM("availableKg")::float, SUM("availableCost")::float
           FROM "RoastedWipLot" WHERE "companyId"=$1 AND "availableKg">0
         UNION ALL
         SELECT 'FINISHED', SUM("quantityOnHand")::float, NULL
           FROM "FinishedGoodsLot" WHERE "companyId"=$1 AND "quantityOnHand">0
         UNION ALL
         SELECT 'PACKAGING', SUM("onHand")::float, SUM("onHand"*COALESCE("averageUnitCost",0))::float
           FROM "PackagingInventoryBalance" WHERE "companyId"=$1 AND "onHand">0`,
        companyId,
      ),
      this.db.$queryRawUnsafe<any[]>(
        `SELECT "taxRegime"::text AS "taxRegime", to_char("cashStartDate",'YYYY-MM-DD') AS "cashStartDate",
                "cashStartBalance"::float AS "cashStartBalance"
           FROM "FinanceSettings" WHERE "companyId"=$1 LIMIT 1`,
        companyId,
      ),
    ]);

    const outbound = outboundRows.map((row) => {
      const tax = blingNoteIcms({ itens: row.items });
      const exported = tax.cfops.some((cfop) => cfop.startsWith("7"));
      const foreign = row.customerCountry && String(row.customerCountry).toUpperCase() !== "BR";
      const uf = exported || foreign ? "EX" : normalizeUf(row.customerState) ?? ufFromAccessKey(row.accessKey);
      const xmlUrl = row.xmlUrl && row.accessKey && String(row.xmlUrl).endsWith("=") ? `${row.xmlUrl}${row.accessKey}` : row.xmlUrl;
      return {
        id: row.id as string,
        number: row.number as string | null,
        series: row.series as string | null,
        status: row.status as string,
        day: day(row.fiscalDay),
        accessKey: row.accessKey as string | null,
        amount: n(row.totalAmount),
        customerName: row.customerName as string | null,
        uf,
        cfops: tax.cfops,
        cst: tax.cst,
        icms: tax.icms,
        orderCode: row.orderCode as string | null,
        xmlUrl: (xmlUrl as string | null) ?? null,
        danfeUrl: (row.danfeUrl as string | null) ?? null,
      };
    });
    const authorized = outbound.filter((row) => row.status === "AUTHORIZED");

    const xmlByInbound = new Map<string, string>();
    const inbound = inboundRows.map((row) => {
      const taxes = nfeXmlTaxes(row.xmlContent);
      if (row.xmlContent) xmlByInbound.set(row.id, row.xmlContent);
      return {
        id: row.id as string,
        number: row.number as string | null,
        day: day(row.fiscalDay),
        accessKey: row.accessKey as string | null,
        amount: n(row.totalAmount),
        issuerName: row.issuerName as string | null,
        uf: taxes?.issuerUf ?? ufFromAccessKey(row.accessKey) ?? normalizeUf(row.supplierState),
        operationNature: row.operationNature as string | null,
        hasXml: Boolean(row.xmlContent),
        cfops: taxes?.cfops ?? [],
        rates: taxes?.rates ?? [],
        icmsBase: taxes?.icmsBase ?? null,
        icms: taxes?.icms ?? null,
      };
    });

    const receivables = receivableRows.map((row) => ({
      id: row.id,
      customerName: row.customerName,
      orderCode: row.orderCode,
      invoiceId: row.invoiceId,
      issueDate: day(row.issueDate),
      dueDate: day(row.dueDate),
      paymentDate: day(row.paymentDate),
      status: row.status,
      amount: n(row.amount),
      openAmount: n(row.openAmount),
    }));
    const payables = payableRows.map((row) => ({
      id: row.id,
      description: row.description,
      supplierName: row.supplierName,
      category: row.category,
      costCenter: row.costCenter,
      documentType: row.documentType,
      documentNumber: row.documentNumber,
      hasDocument: Boolean(row.documentUrl),
      paymentDate: day(row.paymentDate),
      amount: n(row.amount),
    }));

    const allBank = bankRows.map((row) => ({
      date: day(row.date)!,
      description: row.description as string,
      direction: row.direction as string,
      amount: n(row.amount),
      account: row.account as string | null,
    }));
    const monthBank = allBank.filter((row) => row.date >= from && row.date < to);
    const settings = settingsRows[0] ?? {};
    const start = { date: settings.cashStartDate ?? null, balance: settings.cashStartBalance ?? null };
    const lastDay = new Date(`${to}T00:00:00Z`);
    lastDay.setUTCDate(lastDay.getUTCDate() - 1);
    const previousDay = new Date(`${from}T00:00:00Z`);
    previousDay.setUTCDate(previousDay.getUTCDate() - 1);
    const firstTransaction = allBank[0]?.date ?? null;
    const openingDay = previousDay.toISOString().slice(0, 10);
    const closingDay = lastDay.toISOString().slice(0, 10);
    const bank = {
      count: monthBank.length,
      inflow: monthBank.filter((row) => row.direction !== "DEBIT").reduce((sum, row) => sum + Math.abs(row.amount), 0),
      outflow: monthBank.filter((row) => row.direction === "DEBIT").reduce((sum, row) => sum + Math.abs(row.amount), 0),
      // Só calcula saldo quando o extrato cobre o período (senão faltariam lançamentos).
      openingBalance: firstTransaction && openingDay >= firstTransaction ? bankBalanceAt(openingDay, start, allBank) : null,
      closingBalance: firstTransaction && closingDay >= firstTransaction ? bankBalanceAt(closingDay, start, allBank) : null,
      openingDay,
      closingDay,
      coverage: firstTransaction ? { from: firstTransaction, to: allBank.at(-1)!.date } : null,
      transactions: monthBank,
    };

    const stockLabel: Record<string, { label: string; unit: string }> = {
      GREEN: { label: "Café verde", unit: "kg" },
      ROASTED: { label: "Café torrado (granel)", unit: "kg" },
      FINISHED: { label: "Produto acabado", unit: "un." },
      PACKAGING: { label: "Embalagens", unit: "un." },
    };
    const stockItems = Object.keys(stockLabel).map((key) => {
      const row = stockRows.find((item) => item.key === key);
      const quantity = row?.quantity == null ? 0 : n(row.quantity);
      const cost = row?.cost == null || n(row.cost) <= 0 ? null : n(row.cost);
      return {
        key,
        label: stockLabel[key]!.label,
        unit: stockLabel[key]!.unit,
        quantity,
        cost,
        state: quantity <= 0 ? (key === "PACKAGING" ? "NOT_TRACKED" : "EMPTY") : cost == null ? "NO_COST" : "OK",
      };
    });

    const states = movementsByState(
      authorized.map((row) => ({ uf: row.uf, amount: row.amount, icms: row.icms })),
      inbound.map((row) => ({ uf: row.uf, amount: row.amount, icms: row.icms ?? 0 })),
      HOME_UF,
    );

    const totals = {
      outboundCount: authorized.length,
      outboundAmount: authorized.reduce((sum, row) => sum + row.amount, 0),
      cancelledCount: outbound.length - authorized.length,
      inboundCount: inbound.length,
      inboundAmount: inbound.reduce((sum, row) => sum + row.amount, 0),
      receivablesCount: receivables.length,
      receivablesPaid: receivables.filter((row) => row.status === "PAID").length,
      receivablesAmount: receivables.reduce((sum, row) => sum + row.amount, 0),
      payablesCount: payables.length,
      payablesAmount: payables.reduce((sum, row) => sum + row.amount, 0),
      payablesWithoutDocument: payables.filter((row) => !row.hasDocument).length,
    };

    const exportAmount = authorized.filter((row) => row.uf === "EX").reduce((sum, row) => sum + row.amount, 0);
    const exemptAmount = authorized
      .filter((row) => row.uf !== "EX" && row.cst.length > 0 && row.cst.every((cst) => ["40", "41"].includes(cst)))
      .reduce((sum, row) => sum + row.amount, 0);
    const icms = {
      credits: inbound.reduce((sum, row) => sum + (row.icms ?? 0), 0),
      creditDocuments: inbound.filter((row) => (row.icms ?? 0) > 0).length,
      debits: authorized.reduce((sum, row) => sum + row.icms, 0),
      debitDocuments: authorized.length,
      inboundWithoutXml: inbound.filter((row) => !row.hasXml).length,
      // Proporções para o contador decidir manutenção ou estorno do crédito.
      exportShare: totals.outboundAmount ? exportAmount / totals.outboundAmount : 0,
      exemptShare: totals.outboundAmount ? exemptAmount / totals.outboundAmount : 0,
      interstatePurchases: inbound.filter((row) => row.uf && row.uf !== HOME_UF).length,
    };

    const steps = closeChecklist({
      outbound: { count: totals.outboundCount, amount: totals.outboundAmount, withoutKey: authorized.filter((row) => String(row.accessKey ?? "").replace(/\D/g, "").length !== 44).length },
      inbound: { count: totals.inboundCount, amount: totals.inboundAmount, withoutXml: icms.inboundWithoutXml },
      bank: { count: bank.count },
      payables: { paid: totals.payablesCount, amount: totals.payablesAmount, withoutDocument: totals.payablesWithoutDocument },
      stock: { itemsWithoutCost: stockItems.filter((item) => item.state === "NO_COST").length },
    });

    const missing = inbound
      .filter((row) => !row.hasXml)
      .map((row) => ({
        kind: "INBOUND_XML",
        title: `Nota de entrada${row.number ? ` nº ${row.number}` : ""} · ${row.issuerName ?? "fornecedor"}`,
        detail: `R$ ${row.amount.toFixed(2).replace(".", ",")} · sem XML: ICMS desconhecido`,
        fiscalDocumentId: row.id,
      }));

    return {
      period,
      taxRegime: settings.taxRegime ?? null,
      generatedAt: new Date().toISOString(),
      steps,
      totals,
      outbound,
      inbound,
      receivables,
      payables,
      bank,
      states,
      stock: { items: stockItems, asOf: new Date().toISOString().slice(0, 10) },
      icms,
      missing,
      xmlByInbound,
    };
  }
}
