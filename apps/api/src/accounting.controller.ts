import { BadRequestException, Body, Controller, ForbiddenException, Get, Post, Query, Req, Res } from "@nestjs/common";
import type { Request } from "express";
import { prisma } from "@bbos/database";
import { AuthService } from "./auth.service";
import { requireSession } from "./auth-context";
import { payableDocumentStatus } from "./payable-document";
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

import { BlingService } from "./integrations/bling/bling.service";
import { normalizeFiscalHistory, fiscalHistorySummary } from "./fiscal-history";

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
  constructor(private readonly auth: AuthService, private readonly bling: BlingService) {}

  private async historyActor(request: Request, write=false) {
    const actor=await requireSession(request,this.auth);
    if(write&&!['ADMIN','EXECUTIVE'].includes(actor.role)) throw new ForbiddenException('Importação histórica restrita à gestão.');
    return actor;
  }
  private historyYear(value?:string){const year=Number(value);if(!Number.isInteger(year)||year<2000||year>2100)throw new BadRequestException('Ano inválido.');return year;}
  @Get("history/discover")
  async discoverHistory(@Req() request:Request,@Query("year") value?:string,@Query("page") pageValue?:string,@Query("cancelled") cancelled?:string){
    const actor=await this.historyActor(request,true);const year=this.historyYear(value);const page=Number(pageValue??1);
    if(!Number.isInteger(page)||page<1||page>1000)throw new BadRequestException('Página inválida.');
    const params=new URLSearchParams({pagina:String(page),limite:'100',tipo:'1',dataEmissaoInicial:`${year}-01-01 00:00:00`,dataEmissaoFinal:`${year}-12-31 23:59:59`});
    if(cancelled==='true')params.set('situacao','2');
    const result=await this.bling.request(actor.companyId,`/nfe?${params}`);
    const rows=Array.isArray(result.data)?result.data:[];
    return {ids:rows.map((row:any)=>String(row.id)),hasMore:rows.length===100};
  }
  @Get("history")
  async fiscalHistory(@Req() request:Request,@Query("year") value?:string){
    const actor=await this.historyActor(request);const year=this.historyYear(value);
    const rows=await this.db.$queryRawUnsafe<any[]>(`SELECT h.id,h.number,h.series,h."issueDay",h."recipientName",h.amount,h.status,h.classification,h.cfops,h.items,h."matchedSalesOrderId",h."matchedFiscalDocumentId",h."updatedAt",f."totalAmount" AS "bbosFiscalAmount",so.code AS "orderCode" FROM "BlingFiscalHistory" h LEFT JOIN "FiscalDocument" f ON f.id=h."matchedFiscalDocumentId" AND f."companyId"=h."companyId" LEFT JOIN "SalesOrder" so ON so.id=h."matchedSalesOrderId" AND so."companyId"=h."companyId" WHERE h."companyId"=$1 AND h."issueDay">=$2::date AND h."issueDay"<$3::date ORDER BY h."issueDay" DESC,h.number::numeric DESC`,actor.companyId,`${year}-01-01`,`${year+1}-01-01`);
    return {year,rows,summary:fiscalHistorySummary(rows)};
  }
  @Post("history/import")
  async importHistory(@Req() request:Request,@Body() body:{ids?:unknown}){
    const actor=await this.historyActor(request,true);
    if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>3||!body.ids.every(id=>typeof id==='string'&&/^\d{1,20}$/.test(id)))throw new BadRequestException('Informe de 1 a 3 IDs fiscais válidos.');
    const company=await this.db.company.findUniqueOrThrow({where:{id:actor.companyId},select:{taxId:true}});const imported=[];
    for(const id of [...new Set(body.ids as string[])]){
      const result=await this.bling.request(actor.companyId,`/nfe/${id}`);let row;
      try{row=normalizeFiscalHistory(result.data,company.taxId);}catch(error){throw new BadRequestException(error instanceof Error?error.message:'Nota inválida.');}
      if(row.externalId!==id)throw new BadRequestException('Resposta fiscal não corresponde ao ID consultado.');
      const matches=await this.db.$queryRawUnsafe<any[]>(`SELECT f.id,f."salesOrderId",f."customerId",sale."orderType",EXISTS(SELECT 1 FROM "SalesOrderReexpedition" re WHERE re."companyId"=f."companyId" AND re."replacementFiscalDocumentId"=f.id) AS reexpedition FROM "FiscalDocument" f LEFT JOIN "SalesOrder" sale ON sale.id=f."salesOrderId" AND sale."companyId"=f."companyId" WHERE f."companyId"=$1 AND ((f."externalProvider"='BLING' AND f."externalId"=$2) OR ($3::text IS NOT NULL AND f."accessKey"=$3)) ORDER BY f."createdAt" DESC LIMIT 1`,actor.companyId,id,row.accessKey);
      const match=matches[0];
      const customers=row.recipientTaxId?await this.db.$queryRawUnsafe<any[]>(`SELECT id FROM "Customer" WHERE "companyId"=$1 AND regexp_replace(COALESCE("taxId",''),'[^0-9]','','g')=$2 LIMIT 2`,actor.companyId,row.recipientTaxId):[];
      const customerId=customers.length===1?customers[0].id:(match?.customerId??null);
      const classification=match?.reexpedition?'REEXPEDITION':match?.orderType==='SAMPLE'?'OTHER':row.classification;
      await this.db.$executeRawUnsafe(`INSERT INTO "BlingFiscalHistory" (id,"companyId","externalId",number,series,"accessKey","issueDay","recipientName","recipientTaxId","customerId",amount,status,classification,cfops,items,"rawSnapshot","matchedFiscalDocumentId","matchedSalesOrderId","importedById") VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16::jsonb,$17,$18,$19) ON CONFLICT ("companyId","externalId") DO UPDATE SET number=EXCLUDED.number,series=EXCLUDED.series,"accessKey"=EXCLUDED."accessKey","issueDay"=EXCLUDED."issueDay","recipientName"=EXCLUDED."recipientName","recipientTaxId"=EXCLUDED."recipientTaxId","customerId"=EXCLUDED."customerId",amount=EXCLUDED.amount,status=EXCLUDED.status,classification=EXCLUDED.classification,cfops=EXCLUDED.cfops,items=EXCLUDED.items,"rawSnapshot"=EXCLUDED."rawSnapshot","matchedFiscalDocumentId"=EXCLUDED."matchedFiscalDocumentId","matchedSalesOrderId"=EXCLUDED."matchedSalesOrderId","updatedAt"=NOW()`, `bling-history-${actor.companyId}-${id}`,actor.companyId,id,row.number,row.series,row.accessKey,row.issueDay,row.recipientName,row.recipientTaxId,customerId,row.amount,row.status,classification,JSON.stringify(row.cfops),JSON.stringify(row.items),JSON.stringify(result.data),match?.id??null,match?.salesOrderId??null,actor.id);
      imported.push({id,number:row.number,status:row.status,classification});
    }
    return {imported};
  }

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
    const attachmentNames = new Map<string, string[]>();
    const attachmentIds = data.payables.flatMap((row) => row.attachments.map((file) => file.id));
    if (attachmentIds.length) {
      const stored = await this.db.payableAttachment.findMany({
        where: { companyId: actor.companyId, id: { in: attachmentIds } },
        select: { id: true, accountsPayableId: true, fileName: true, data: true },
      });
      const payableById = new Map(data.payables.map((row) => [row.id, row]));
      const used = new Set<string>();
      for (const file of stored) {
        const payable = payableById.get(file.accountsPayableId);
        const base = `${payable?.paymentDate ?? "sem-data"}-${(payable?.description ?? "conta").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50)}`;
        const ext = (file.fileName.match(/\.[A-Za-z0-9]{1,5}$/)?.[0] ?? "").toLowerCase();
        let name = `comprovantes/${base}${ext}`;
        for (let n = 2; used.has(name); n += 1) name = `comprovantes/${base}-${n}${ext}`;
        used.add(name);
        files.push({ name, content: Buffer.from(file.data) });
        attachmentNames.set(file.accountsPayableId, [...(attachmentNames.get(file.accountsPayableId) ?? []), name]);
      }
    }
    files.push({
      name: "4-pagamentos.csv",
      content: toCsv(
        ["Descrição", "Fornecedor", "Categoria", "Centro de custo", "Tipo de documento", "Nº documento", "Pagamento", "Valor", "Documento da despesa", "Arquivo no pacote", "Conferido no extrato"],
        data.payables.map((row) => [
          row.description, row.supplierName, row.category, row.costCenter, row.documentType, row.documentNumber, brDay(row.paymentDate), row.amount,
          row.documentStatus === "ATTACHED" ? "Anexado" : row.documentStatus === "INBOUND_NFE" ? "NF de entrada" : "Falta",
          (attachmentNames.get(row.id) ?? []).join(" | "),
          row.bankMatched ? "Sim" : "Não",
        ]),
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

    if (data.roast) {
      const r = data.roast;
      files.push({
        name: "9-custo-do-cafe-torrado.csv",
        content: toCsv(
          ["Item", "Valor"],
          [
            ["Torras no mês", r.batches],
            ["Café torrado produzido (kg)", r.roastedKg],
            ["Café verde consumido (R$)", r.greenCost],
            ["Gás e energia (R$)", r.utilitiesCost],
            ["Custo fixo das máquinas no mês (R$)", r.fixedMonthly],
            ["Custo fixo absorvido no estoque (R$)", r.absorbedFixed],
            ["Ociosidade lançada como despesa (R$)", r.idleCost],
            ["Custo do kg torrado (R$)", r.costPerKg],
            ["Volume de referência (kg/mês)", r.referenceKg],
            ["Minutos por torra", r.minutesPerBatch],
          ],
        ),
      });
    }
    if (data.assets.length) {
      files.push({
        name: "10-imobilizado.csv",
        content: toCsv(
          ["Código", "Máquina", "Centro de custo", "Valor de aquisição", "Vida útil (meses)", "Depreciação por mês", "Origem"],
          data.assets.map((a) => [a.code, a.name, a.costCenter, a.purchaseValue, a.usefulLifeMonths, a.monthlyDepreciation, a.partnerContribution ? "Aporte do sócio (sem conta a pagar)" : "Compra da empresa"]),
        ),
      });
    }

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
        "Documentos das despesas (faturas, recibos, boletos) anexados no BBOS estão na pasta comprovantes/ (planilha 4 indica o arquivo de cada pagamento).",
        data.roast
          ? `Custo do torrado fechado: R$ ${data.roast.costPerKg.toFixed(2).replace(".", ",")}/kg; ociosidade de R$ ${data.roast.idleCost.toFixed(2).replace(".", ",")} lançada como despesa (CPC 16, item 13; volume de referência ${data.roast.referenceKg} kg/mês).`
          : "Custo do torrado deste mês ainda não fechado no BBOS (Custos > Custo do torrado).",
        ...(data.assets.some((a) => a.partnerContribution)
          ? ["Máquinas marcadas como aporte do sócio: integralização de capital, sem conta a pagar (planilha 10)."]
          : []),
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
                p."paymentDate",p.amount::float AS amount, s.name AS "supplierName", cc.name AS "costCenter",
                COALESCE((SELECT json_agg(json_build_object('id',d.id,'fileName',d."fileName") ORDER BY d."createdAt")
                            FROM "PayableAttachment" d WHERE d."accountsPayableId"=p.id),'[]'::json) AS attachments,
                (COALESCE(p."creationKey",'') LIKE 'nfe-in:%'
                  OR EXISTS (SELECT 1 FROM "FiscalDocumentAllocation" fa WHERE p."purchaseId" IS NOT NULL AND fa."purchaseId"=p."purchaseId")) AS "inboundNfe",
                (COALESCE(p."creationKey",'') LIKE 'stmt:%'
                  OR EXISTS (SELECT 1 FROM "Payment" pay
                               LEFT JOIN "FinancialTransaction" ft ON ft."paymentId"=pay.id
                               LEFT JOIN "ReconciliationItem" ri ON ri."financialTransactionId"=ft.id
                              WHERE pay."accountsPayableId"=p.id
                                AND (ri."bankTransactionId" IS NOT NULL OR pay.notes LIKE 'Baixa pelo extrato%'))) AS "bankMatched"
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
         SELECT 'FINISHED', SUM(f."quantityOnHand")::float,
                CASE WHEN bool_and(COALESCE(c.cpk, last.cpk) IS NOT NULL AND v."netWeightGrams" > 0)
                     THEN SUM(f."quantityOnHand" * v."netWeightGrams" / 1000.0 * COALESCE(c.cpk, last.cpk))::float END
           FROM "FinishedGoodsLot" f
           LEFT JOIN "ProductVariant" v ON v.id = f."productVariantId"
           LEFT JOIN LATERAL (
             SELECT SUM(w."costPerKg" * w."producedKg") / NULLIF(SUM(w."producedKg"), 0) AS cpk
               FROM "RoastedWipLot" w
              WHERE w."productionOrderId" = f."productionOrderId" AND w."costPerKg" > 0
           ) c ON TRUE
           LEFT JOIN LATERAL (
             SELECT r."costPerKg" AS cpk FROM "RoastCostClose" r
              WHERE r."companyId" = f."companyId" AND r."costPerKg" > 0
              ORDER BY r.month DESC LIMIT 1
           ) last ON TRUE
          WHERE f."companyId"=$1 AND f."quantityOnHand">0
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

    const [roastRows, assetRows] = await Promise.all([
      this.db.$queryRawUnsafe<any[]>(
        `SELECT month, batches, "roastedKg"::float AS "roastedKg", "greenCost"::float AS "greenCost",
                "utilitiesCost"::float AS "utilitiesCost", "absorbedFixed"::float AS "absorbedFixed",
                "idleCost"::float AS "idleCost", "fixedMonthly"::float AS "fixedMonthly",
                "costPerKg"::float AS "costPerKg", "referenceKg"::float AS "referenceKg",
                "minutesPerBatch"::float AS "minutesPerBatch", "lotsUpdated", "closedByName",
                to_char("updatedAt",'YYYY-MM-DD') AS "closedAt"
           FROM "RoastCostClose" WHERE "companyId"=$1 AND month=$2 LIMIT 1`,
        companyId,
        period.month,
      ),
      this.db.$queryRawUnsafe<any[]>(
        `SELECT r.code, r.name, c.name AS "costCenter", r."purchaseValue"::float AS "purchaseValue",
                r."residualValue"::float AS "residualValue", r."usefulLifeMonths", r."fundingSource"
           FROM "ProductiveResource" r JOIN "CostCenter" c ON c.id = r."costCenterId"
          WHERE r."companyId"=$1 AND r.active AND r."purchaseValue" > 0 ORDER BY r.code`,
        companyId,
      ),
    ]);
    const roast = roastRows[0] ?? null;
    const assets = assetRows.map((row) => ({
      code: row.code as string,
      name: row.name as string,
      costCenter: row.costCenter as string,
      purchaseValue: n(row.purchaseValue),
      monthlyDepreciation: row.usefulLifeMonths > 0 ? (n(row.purchaseValue) - n(row.residualValue)) / Number(row.usefulLifeMonths) : 0,
      usefulLifeMonths: Number(row.usefulLifeMonths),
      partnerContribution: row.fundingSource === "PARTNER_CONTRIBUTION",
    }));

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
      attachments: (Array.isArray(row.attachments) ? row.attachments : []) as Array<{ id: string; fileName: string }>,
      documentStatus: payableDocumentStatus({
        attachmentCount: Array.isArray(row.attachments) ? row.attachments.length : 0,
        documentUrl: row.documentUrl,
        inboundNfe: Boolean(row.inboundNfe),
      }),
      bankMatched: Boolean(row.bankMatched),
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
      FINISHED: { label: "Produto acabado (café, sem embalagem)", unit: "un." },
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
      payablesWithoutDocument: payables.filter((row) => row.documentStatus === "MISSING").length,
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
      roast,
      assets,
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
