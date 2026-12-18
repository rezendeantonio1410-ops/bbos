import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Put,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import { contractShareToken, invoiceShareToken, validContractShareToken, validInvoiceShareToken } from "./contract-share-token";
import { buildInvoiceSnapshot, contractFingerprint, fetchPtax, invoiceCurrencies, parseInvoiceInput, suggestedHsCode, type InvoiceContract } from "./export-invoice";
import { publicAppUrl } from "./public-app-url";
import { prisma } from "@bbos/database";
import { AuthService } from "./auth.service";
import { SampleTrackingService } from "./sample-tracking.service";
import { guessCarrier, shipmentStage, type ShipmentTracking } from "./export-shipment-tracking";
import {
  CONTRACT_STATUS,
  ExportInputError,
  parseExportBuyer,
  parseExportContract,
  parseExportSample,
  parseSampleEvaluation,
  parseSampleStep,
  sampleAlert,
  stepEffects,
  trackingUrl,
  type SampleStatus,
} from "./export-input";

const weightLabel = (grams: number) =>
  grams >= 1000 ? `${(grams / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg` : `${grams} g`;

const EXPORT_ROLES = new Set(["ADMIN", "EXECUTIVE", "FINANCE", "INDUSTRIAL", "EXPORT_OPERATOR"]);

const BUYER_COLUMNS = `b.id,b.name,b.country,b.city,b."legalRepresentative",b."contactName",b.email,b.phone,b.messenger,b.language,b.currency,b.incoterm,
  b."taxId",b.address,b.status,b.notes,b."createdAt",b."updatedAt"`;
const SAMPLE_COLUMNS = `s.id,s."buyerId",b.name AS "buyerName",b.country AS "buyerCountry",b.city AS "buyerCity",
  b."contactName" AS "buyerContact",s.reference,s."proformaNumber",s."declaredValue"::float AS "declaredValue",
  s."declaredCurrency",s."shippedByName",s."coffeeType",s."lotReference",s."weightGrams",s."scaScore"::float AS "scaScore",
  s.carrier,s."trackingCode",s."shippingCost"::float AS "shippingCost",s.status,s."sentAt",s."deliveredAt",
  s."responseDueAt",s."responseDays",s.result,s."buyerScore"::float AS "buyerScore",s.feedback,s."contractId",
  c.code AS "contractCode",s.notes,s."trackingSyncedAt",s."trackingStatusText",s."trackingProblem",s."createdAt",s."updatedAt",
  (SELECT MAX(e."occurredAt") FROM "ExportSampleEvent" e WHERE e."sampleId"=s.id) AS "lastEventAt"`;
const CONTRACT_COLUMNS = `c.id,c."buyerId",b.name AS "buyerName",b.country AS "buyerCountry",c.code,c.product,
  c."quantityKg"::float AS "quantityKg",c."unitPrice"::float AS "unitPrice",c."priceUnit",c.currency,c.incoterm,
  to_char(c."shipmentFrom",'YYYY-MM-DD') AS "shipmentFrom",to_char(c."shipmentTo",'YYYY-MM-DD') AS "shipmentTo",
  c.status,c.notes,c."createdAt",c."updatedAt",
  so.id AS "salesOrderId",COALESCE(so."orderNumber",so.code) AS "salesOrderCode",so.status::text AS "salesOrderStatus"`;
/** O pedido de venda ligado ao contrato: o pedido leva o código do contrato em "Referência". */
const CONTRACT_ORDER_JOIN = `LEFT JOIN LATERAL (
    SELECT x.id,x."orderNumber",x.code,x.status FROM "SalesOrder" x
     WHERE x."companyId"=c."companyId" AND x."customerReference"=c.code AND x.status::text<>'CANCELLED'
     ORDER BY x."createdAt" DESC LIMIT 1) so ON TRUE`;

/**
 * Export area (separate from the domestic market): foreign buyers, samples
 * sent abroad with a step-by-step tracking timeline, and export contracts.
 */
@Controller("exports")
export class ExportsController {
  private readonly db: any = prisma;

  constructor(
    private readonly auth: AuthService,
    private readonly tracking: SampleTrackingService,
  ) {}

  private async actor(request: any) {
    const actor = await this.auth.resolve(this.auth.readToken(request));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    if (!EXPORT_ROLES.has(String(actor.role))) throw new ForbiddenException("Exportações não liberadas para este perfil.");
    return actor;
  }

  private parse<T>(fn: () => T): T {
    try {
      return fn();
    } catch (error) {
      if (error instanceof ExportInputError) throw new BadRequestException(error.message);
      throw error;
    }
  }

  /** Two samples cannot share a shipment reference (e.g. BC-BR-0001). */
  private uniqueReference(error: any): never {
    const code = error?.code === "P2010" ? error?.meta?.code : error?.code;
    if (code === "23505") throw new BadRequestException("Já existe uma amostra com essa referência de envio.");
    throw error;
  }

  private decorate(sample: any) {
    return {
      ...sample,
      trackingUrl: trackingUrl(sample.carrier, sample.trackingCode),
      alert: sampleAlert({ status: sample.status, responseDueAt: sample.responseDueAt, lastEventAt: sample.lastEventAt }),
    };
  }

  private async buyer(companyId: string, id: string) {
    const rows = await this.db.$queryRawUnsafe(
      `SELECT ${BUYER_COLUMNS} FROM "ExportBuyer" b WHERE b.id=$1 AND b."companyId"=$2`, id, companyId);
    if (!rows[0]) throw new NotFoundException("Cliente externo não encontrado.");
    return rows[0];
  }

  private async sample(companyId: string, id: string) {
    const rows = await this.db.$queryRawUnsafe(
      `SELECT ${SAMPLE_COLUMNS} FROM "ExportSample" s JOIN "ExportBuyer" b ON b.id=s."buyerId"
         LEFT JOIN "ExportContract" c ON c.id=s."contractId"
        WHERE s.id=$1 AND s."companyId"=$2`, id, companyId);
    if (!rows[0]) throw new NotFoundException("Amostra não encontrada.");
    return rows[0];
  }

  private async addEvent(sampleId: string, status: string, note: string | null, at: Date, by: string | null) {
    await this.db.$executeRawUnsafe(
      `INSERT INTO "ExportSampleEvent" (id,"sampleId",status,note,"occurredAt","recordedByName") VALUES ($1,$2,$3,$4,$5,$6)`,
      randomUUID(), sampleId, status, note, at, by);
  }

  @Get("overview")
  async overview(@Req() request: any) {
    const actor = await this.actor(request);
    const samples = (await this.db.$queryRawUnsafe(
      `SELECT ${SAMPLE_COLUMNS} FROM "ExportSample" s JOIN "ExportBuyer" b ON b.id=s."buyerId"
         LEFT JOIN "ExportContract" c ON c.id=s."contractId"
        WHERE s."companyId"=$1 AND s."createdAt" > NOW() - interval '365 days'`, actor.companyId)).map((s: any) => this.decorate(s));
    const evaluated = samples.filter((s: any) => s.result === "APPROVED" || s.result === "REJECTED");
    const contracts = await this.db.$queryRawUnsafe(
      `SELECT status, COUNT(*)::int n FROM "ExportContract" WHERE "companyId"=$1 GROUP BY status`, actor.companyId);
    return {
      trackingEnabled: this.tracking.enabled(),
      inTransit: samples.filter((s: any) => ["SENT", "IN_TRANSIT", "CUSTOMS"].includes(s.status)).length,
      awaitingAnswer: samples.filter((s: any) => s.status === "DELIVERED").length,
      approvalRate: evaluated.length ? evaluated.filter((s: any) => s.result === "APPROVED").length / evaluated.length : null,
      evaluated: evaluated.length,
      becameContract: samples.filter((s: any) => s.contractId).length,
      openContracts: contracts.filter((c: any) => ["NEGOTIATING", "SIGNED"].includes(c.status)).reduce((sum: number, c: any) => sum + c.n, 0),
      alerts: samples.filter((s: any) => s.alert).map((s: any) => ({ id: s.id, buyerName: s.buyerName, lotReference: s.lotReference, ...s.alert })),
    };
  }

  // ── Foreign buyers ──────────────────────────────────────────────
  @Get("buyers")
  async buyers(@Req() request: any) {
    const actor = await this.actor(request);
    return this.db.$queryRawUnsafe(
      `SELECT ${BUYER_COLUMNS},
              (SELECT COUNT(*)::int FROM "ExportSample" s WHERE s."buyerId"=b.id) AS "sampleCount",
              (SELECT COUNT(*)::int FROM "ExportContract" c WHERE c."buyerId"=b.id) AS "contractCount"
         FROM "ExportBuyer" b WHERE b."companyId"=$1 ORDER BY b.status, b.name LIMIT 1000`, actor.companyId);
  }

  @Post("buyers")
  async createBuyer(@Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    const b = this.parse(() => parseExportBuyer(body ?? {}));
    const id = randomUUID();
    await this.db.$executeRawUnsafe(
      `INSERT INTO "ExportBuyer" (id,"companyId",name,country,city,"contactName",email,phone,language,currency,incoterm,"taxId",address,status,notes,"createdByUserId","legalRepresentative",messenger)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      id, actor.companyId, b.name, b.country, b.city, b.contactName, b.email, b.phone, b.language, b.currency,
      b.incoterm, b.taxId, b.address, b.status, b.notes, actor.id ?? null, b.legalRepresentative, b.messenger);
    return this.buyer(actor.companyId, id);
  }

  @Patch("buyers/:id")
  async updateBuyer(@Param("id") id: string, @Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    const current = await this.buyer(actor.companyId, id);
    const b = this.parse(() => parseExportBuyer({ ...current, ...(body ?? {}) }));
    await this.db.$executeRawUnsafe(
      `UPDATE "ExportBuyer" SET name=$3,country=$4,city=$5,"contactName"=$6,email=$7,phone=$8,language=$9,currency=$10,
              incoterm=$11,"taxId"=$12,address=$13,status=$14,notes=$15,"legalRepresentative"=$16,messenger=$17,"updatedAt"=NOW()
        WHERE id=$1 AND "companyId"=$2`,
      id, actor.companyId, b.name, b.country, b.city, b.contactName, b.email, b.phone, b.language, b.currency,
      b.incoterm, b.taxId, b.address, b.status, b.notes, b.legalRepresentative, b.messenger);
    return this.buyer(actor.companyId, id);
  }

  // ── Shipments of export orders (map) ────────────────────────────
  /**
   * Export orders with a tracking code: buyer (through the contract code in
   * the order's reference, or the customer's name), stage and the carrier's
   * checkpoints. Opening the page asks the carrier again when the last
   * answer is older than 30 minutes.
   */
  @Get("shipments")
  async shipments(@Req() request: any) {
    const actor = await this.actor(request);
    const rows: any[] = await this.db.$queryRawUnsafe(
      `SELECT so.id,COALESCE(so."orderNumber",so.code) AS code,so.status::text AS status,cu.name AS "customerName",
              so."channelPayload"->'exportShipment' AS shipment,so."deliveredAt",
              COALESCE(ec."buyerId",eb.id) AS "buyerId",ec.code AS "contractCode",
              (SELECT COALESCE(json_agg(json_build_object('stage',e."eventType",'at',e."occurredAt") ORDER BY e."occurredAt"),'[]'::json)
                 FROM "SalesOrderCustomerEvent" e WHERE e."salesOrderId"=so.id AND e."eventType" LIKE 'EXPORT_%') AS notices
         FROM "SalesOrder" so
         LEFT JOIN "Customer" cu ON cu.id=so."customerId"
         LEFT JOIN "ExportContract" ec ON ec."companyId"=so."companyId" AND ec.code=so."customerReference" AND ec.status<>'CANCELLED'
         LEFT JOIN LATERAL (SELECT b.id FROM "ExportBuyer" b WHERE b."companyId"=so."companyId"
                             AND lower(b.name)=lower(cu.name) LIMIT 1) eb ON ec.id IS NULL
        WHERE so."companyId"=$1 AND so.status::text NOT IN ('CANCELLED','DRAFT')
          AND so."channelPayload"->'exportShipment'->>'trackingCode' IS NOT NULL
        ORDER BY so."createdAt" DESC LIMIT 100`,
      actor.companyId,
    );
    const stale = rows.some((row) => {
      const tracking = row.shipment?.tracking as Partial<ShipmentTracking> | undefined;
      // An order marked delivered in BBOS still needs the carrier: the goods may be on the way.
      if (tracking?.step === "DELIVERED") return false;
      return !tracking?.syncedAt || Date.now() - new Date(tracking.syncedAt).getTime() > 30 * 60_000;
    });
    if (stale && this.tracking.enabled()) void this.tracking.syncOrders({ companyId: actor.companyId }).catch(() => undefined);
    return rows.map((row) => {
      const shipment = (row.shipment ?? {}) as Record<string, any>;
      const tracking = (shipment.tracking ?? null) as Partial<ShipmentTracking> | null;
      const carrier = tracking?.carrier ?? guessCarrier(String(shipment.trackingCode));
      const notices = (row.notices ?? []) as Array<{ stage: string; at: string }>;
      const events = tracking?.events ?? [];
      // The first checkpoint with a place is the pickup; "label created" comes before the goods move.
      const shippedAt = notices.find((n) => n.stage === "EXPORT_SHIPPED")?.at ?? events.find((e) => e.location)?.at ?? events[0]?.at ?? null;
      const stage = shipmentStage({ orderStatus: row.status, notices: notices.map((n) => n.stage), carrierStep: tracking?.step ?? null });
      return {
        orderId: row.id,
        code: row.code,
        status: row.status,
        customerName: row.customerName,
        buyerId: row.buyerId,
        contractCode: row.contractCode,
        mode: shipment.mode ?? null,
        modeLabel: shipment.modeLabel ?? null,
        origin: shipment.origin ?? null,
        destination: shipment.destination ?? null,
        trackingCode: shipment.trackingCode,
        carrier,
        trackingUrl: trackingUrl(carrier, String(shipment.trackingCode).replace(/\s+/g, "")),
        stage,
        shippedAt,
        deliveredAt: stage !== "DELIVERED" ? null : tracking?.step === "DELIVERED" ? (events[events.length - 1]?.at ?? row.deliveredAt ?? null) : (row.deliveredAt ?? null),
        statusText: tracking?.statusText ?? null,
        problem: tracking?.problem ?? null,
        syncedAt: tracking?.syncedAt ?? null,
        events,
      };
    });
  }

  @Post("shipments/tracking-sync")
  async syncShipments(@Req() request: any) {
    const actor = await this.actor(request);
    const result = await this.tracking.syncOrders({ companyId: actor.companyId });
    return { ...result, shipments: await this.shipments(request) };
  }

  // ── Samples ─────────────────────────────────────────────────────
  @Get("samples")
  async samples(@Req() request: any) {
    const actor = await this.actor(request);
    const rows = await this.db.$queryRawUnsafe(
      `SELECT ${SAMPLE_COLUMNS} FROM "ExportSample" s JOIN "ExportBuyer" b ON b.id=s."buyerId"
         LEFT JOIN "ExportContract" c ON c.id=s."contractId"
        WHERE s."companyId"=$1 ORDER BY s."createdAt" DESC LIMIT 500`, actor.companyId);
    return rows.map((row: any) => this.decorate(row));
  }

  @Get("samples/:id")
  async sampleDetail(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actor(request);
    const sample = this.decorate(await this.sample(actor.companyId, id));
    const events = await this.db.$queryRawUnsafe(
      `SELECT id,status,note,source,"occurredAt","recordedByName" FROM "ExportSampleEvent"
        WHERE "sampleId"=$1 ORDER BY "occurredAt" ASC, "createdAt" ASC`, id);
    return { ...sample, events };
  }

  @Post("samples")
  async createSample(@Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    const s = this.parse(() => parseExportSample(body ?? {}));
    await this.buyer(actor.companyId, s.buyerId);
    const id = randomUUID();
    await this.db.$executeRawUnsafe(
      `INSERT INTO "ExportSample" (id,"companyId","buyerId","coffeeType","lotReference","weightGrams","scaScore",carrier,
              "trackingCode","shippingCost","responseDays",notes,"createdByUserId",reference,"proformaNumber","declaredValue",
              "declaredCurrency","shippedByName")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      id, actor.companyId, s.buyerId, s.coffeeType, s.lotReference, s.weightGrams, s.scaScore, s.carrier,
      s.trackingCode, s.shippingCost, s.responseDays, s.notes, actor.id ?? null, s.reference, s.proformaNumber,
      s.declaredValue, s.declaredCurrency, s.shippedByName).catch((error: any) => this.uniqueReference(error));
    await this.addEvent(id, "PREPARED", `${weightLabel(s.weightGrams)} · ${s.lotReference}`, new Date(), actor.name ?? null);
    return this.sampleDetail(id, request);
  }

  @Patch("samples/:id")
  async updateSample(@Param("id") id: string, @Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    const current = await this.sample(actor.companyId, id);
    const s = this.parse(() => parseExportSample({ ...current, ...(body ?? {}) }));
    await this.db.$executeRawUnsafe(
      `UPDATE "ExportSample" SET "lotReference"=$3,"weightGrams"=$4,"scaScore"=$5,carrier=$6,"trackingCode"=$7,
              "shippingCost"=$8,"responseDays"=$9,notes=$10,"coffeeType"=$11,reference=$12,"proformaNumber"=$13,
              "declaredValue"=$14,"declaredCurrency"=$15,"shippedByName"=$16,"updatedAt"=NOW()
        WHERE id=$1 AND "companyId"=$2`,
      id, actor.companyId, s.lotReference, s.weightGrams, s.scaScore, s.carrier, s.trackingCode,
      s.shippingCost, s.responseDays, s.notes, s.coffeeType, s.reference, s.proformaNumber, s.declaredValue,
      s.declaredCurrency, s.shippedByName).catch((error: any) => this.uniqueReference(error));
    return this.sampleDetail(id, request);
  }

  /** Asks the carrier (via 17TRACK) for news on every sample on the way. */
  @Post("samples/tracking-sync")
  async syncTracking(@Req() request: any) {
    const actor = await this.actor(request);
    return this.tracking.sync({ companyId: actor.companyId });
  }

  @Post("samples/:id/tracking-sync")
  async syncSampleTracking(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actor(request);
    await this.sample(actor.companyId, id);
    const result = await this.tracking.sync({ companyId: actor.companyId, sampleId: id });
    return { ...(await this.sampleDetail(id, request)), syncMessage: result.message };
  }

  /** A new step of the journey: sent, in transit, customs, delivered… */
  @Post("samples/:id/steps")
  async addStep(@Param("id") id: string, @Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    const current = await this.sample(actor.companyId, id);
    if (current.status === "EVALUATED") throw new BadRequestException("Esta amostra já foi avaliada.");
    const step = this.parse(() => parseSampleStep(body ?? {}));
    const effects = stepEffects(step.status as SampleStatus, step.occurredAt, current.responseDays ?? 7);
    const sets = Object.keys(effects).map((field, index) => `"${field}"=$${index + 4}`);
    await this.db.$executeRawUnsafe(
      `UPDATE "ExportSample" SET status=$3${sets.length ? "," + sets.join(",") : ""},"updatedAt"=NOW() WHERE id=$1 AND "companyId"=$2`,
      id, actor.companyId, step.status, ...Object.values(effects));
    await this.addEvent(id, step.status, step.note, step.occurredAt, actor.name ?? null);
    return this.sampleDetail(id, request);
  }

  @Post("samples/:id/evaluation")
  async evaluate(@Param("id") id: string, @Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    await this.sample(actor.companyId, id);
    const e = this.parse(() => parseSampleEvaluation(body ?? {}));
    await this.db.$executeRawUnsafe(
      `UPDATE "ExportSample" SET status='EVALUATED',result=$3,"buyerScore"=$4,feedback=$5,"updatedAt"=NOW() WHERE id=$1 AND "companyId"=$2`,
      id, actor.companyId, e.result, e.buyerScore, e.feedback);
    const label = { APPROVED: "Aprovada", REJECTED: "Recusada", NEEDS_ANOTHER: "Pediu outra amostra" }[e.result];
    await this.addEvent(id, "EVALUATED", [label, e.buyerScore !== null ? `nota ${e.buyerScore}` : null, e.feedback].filter(Boolean).join(" · "), new Date(), actor.name ?? null);
    return this.sampleDetail(id, request);
  }

  // ── Contracts ───────────────────────────────────────────────────
  @Get("contracts")
  async contracts(@Req() request: any) {
    const actor = await this.actor(request);
    return this.db.$queryRawUnsafe(
      `SELECT ${CONTRACT_COLUMNS} FROM "ExportContract" c JOIN "ExportBuyer" b ON b.id=c."buyerId" ${CONTRACT_ORDER_JOIN}
        WHERE c."companyId"=$1 ORDER BY c."createdAt" DESC LIMIT 500`, actor.companyId);
  }

  @Post("contracts")
  async createContract(@Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    const c = this.parse(() => parseExportContract(body ?? {}));
    await this.buyer(actor.companyId, c.buyerId);
    const year = new Date().getFullYear();
    const [{ n }] = await this.db.$queryRawUnsafe(
      `SELECT COUNT(*)::int + 1 AS n FROM "ExportContract" WHERE "companyId"=$1 AND code LIKE $2`, actor.companyId, `CT-${year}-%`);
    const code = `CT-${year}-${String(n).padStart(3, "0")}`;
    const id = randomUUID();
    await this.db.$executeRawUnsafe(
      `INSERT INTO "ExportContract" (id,"companyId","buyerId",code,product,"quantityKg","unitPrice","priceUnit",currency,incoterm,
              "shipmentFrom","shipmentTo",status,notes,"createdByUserId")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date,$12::date,$13,$14,$15)`,
      id, actor.companyId, c.buyerId, code, c.product, c.quantityKg, c.unitPrice, c.priceUnit, c.currency, c.incoterm,
      c.shipmentFrom, c.shipmentTo, c.status, c.notes, actor.id ?? null);
    if (c.sampleId)
      await this.db.$executeRawUnsafe(
        `UPDATE "ExportSample" SET "contractId"=$3,"updatedAt"=NOW() WHERE id=$1 AND "companyId"=$2 AND "buyerId"=$4`,
        c.sampleId, actor.companyId, id, c.buyerId);
    const rows = await this.db.$queryRawUnsafe(
      `SELECT ${CONTRACT_COLUMNS} FROM "ExportContract" c JOIN "ExportBuyer" b ON b.id=c."buyerId" ${CONTRACT_ORDER_JOIN} WHERE c.id=$1`, id);
    return rows[0];
  }

  @Patch("contracts/:id")
  async updateContract(@Param("id") id: string, @Req() request: any, @Body() body: { status?: string; notes?: string }) {
    const actor = await this.actor(request);
    const status = String(body?.status ?? "").toUpperCase();
    if (!(CONTRACT_STATUS as readonly string[]).includes(status)) throw new BadRequestException("Situação do contrato inválida.");
    const updated = await this.db.$executeRawUnsafe(
      `UPDATE "ExportContract" SET status=$3,notes=COALESCE($4,notes),"updatedAt"=NOW() WHERE id=$1 AND "companyId"=$2`,
      id, actor.companyId, status, typeof body?.notes === "string" ? body.notes.slice(0, 2000) : null);
    if (!updated) throw new NotFoundException("Contrato não encontrado.");
    const rows = await this.db.$queryRawUnsafe(
      `SELECT ${CONTRACT_COLUMNS} FROM "ExportContract" c JOIN "ExportBuyer" b ON b.id=c."buyerId" ${CONTRACT_ORDER_JOIN} WHERE c.id=$1`, id);
    return rows[0];
  }

  /** Tudo que o documento do contrato (para enviar ao cliente) precisa, com o link para o cliente. */
  @Get("contracts/:id/document")
  async contractDocument(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actor(request);
    const document = await this.loadContractDocument(id, actor.companyId);
    const token = contractShareToken(id);
    return {
      ...document,
      shareUrl: token ? `${publicAppUrl()}/contrato/${id}?token=${encodeURIComponent(token)}` : null,
    };
  }

  /** O cliente abre o contrato pelo link (WhatsApp ou e-mail), sem login. */
  @Get("public/contracts/:id")
  async publicContractDocument(@Param("id") id: string, @Query("token") token: string) {
    if (!validContractShareToken(id, String(token ?? ""))) throw new UnauthorizedException("Link do contrato inválido.");
    const rows = await this.db.$queryRawUnsafe(`SELECT "companyId",status FROM "ExportContract" WHERE id=$1`, id);
    if (!rows[0] || rows[0].status === "CANCELLED") throw new NotFoundException("Contrato não encontrado.");
    const document = await this.loadContractDocument(id, rows[0].companyId);
    delete document.buyerPhone;
    delete document.buyerEmail;
    return document;
  }

  private async loadContractDocument(id: string, companyId: string) {
    const rows = await this.db.$queryRawUnsafe(
      `SELECT ${CONTRACT_COLUMNS},b.address AS "buyerAddress",b.city AS "buyerCity",b."taxId" AS "buyerTaxId",
              b."contactName" AS "buyerContact",b."legalRepresentative" AS "buyerRepresentative",
              b.phone AS "buyerPhone",b.email AS "buyerEmail",
              co.name AS "sellerName",co."taxId" AS "sellerTaxId",
              o.freight::float AS "orderFreight",o.subtotal::float AS "orderSubtotal",o.currency AS "orderCurrency",o."paymentTermsSnapshot" AS "paymentTerms",
              o."freightResponsibility" AS "freightResponsibility",o.incoterm AS "orderIncoterm",
              o."incotermLocation" AS "incotermLocation",o."channelPayload"->'exportShipment' AS "exportShipment"
         FROM "ExportContract" c JOIN "ExportBuyer" b ON b.id=c."buyerId" ${CONTRACT_ORDER_JOIN}
         JOIN "Company" co ON co.id=c."companyId"
         LEFT JOIN "SalesOrder" o ON o.id=so.id
        WHERE c.id=$1 AND c."companyId"=$2`,
      id, companyId);
    if (!rows[0]) throw new NotFoundException("Contrato não encontrado.");
    return rows[0] as Record<string, unknown>;
  }

  // ── Commercial invoice ──────────────────────────────────────────
  /** Invoices do contrato (a ativa primeiro) e o que a tela precisa para gerar uma nova. */
  @Get("contracts/:id/invoices")
  async contractInvoices(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actor(request);
    const contract = (await this.loadContractDocument(id, actor.companyId)) as unknown as InvoiceContract & { updatedAt: Date };
    const invoices = await this.db.$queryRawUnsafe(
      `SELECT id,code,status,currency,total::float AS total,"createdAt",snapshot->>'source' AS source FROM "ExportInvoice"
        WHERE "contractId"=$1 AND "companyId"=$2 ORDER BY "createdAt" DESC LIMIT 50`, id, actor.companyId);
    // Último preenchimento da empresa: endereço, banco e FDA se repetem de uma invoice para outra.
    const last = await this.db.$queryRawUnsafe(
      `SELECT snapshot->'exporter'->>'address' AS "exporterAddress",snapshot->>'bankDetails' AS "bankDetails",
              snapshot->>'fdaRegistration' AS "fdaRegistration"
         FROM "ExportInvoice" WHERE "companyId"=$1 ORDER BY "createdAt" DESC LIMIT 1`, actor.companyId);
    const active = invoices.find((i: any) => i.status === "ACTIVE");
    const goods = contract.unitPrice != null;
    return {
      contract: { code: contract.code, product: contract.product, quantityKg: contract.quantityKg, currency: contract.currency, hasPrice: goods, buyerName: contract.buyerName },
      currencies: invoiceCurrencies(contract.currency),
      suggestion: { hsCode: suggestedHsCode(contract.product), netKg: contract.quantityKg, ...(last[0] ?? {}) },
      contractChanged: Boolean(active && active.source !== contractFingerprint(contract)),
      invoices: invoices.map((invoice: any) => ({ ...invoice, source: undefined })),
    };
  }

  /** Cotação PTAX de venda do dólar (Banco Central). Sem resposta: a pessoa digita. */
  @Get("exchange-rate/usd")
  async usdRate(@Req() request: any) {
    await this.actor(request);
    return { rate: await fetchPtax() };
  }

  /** Gera a invoice: congela o documento e marca a anterior do contrato como substituída. */
  @Post("contracts/:id/invoices")
  async createInvoice(@Param("id") id: string, @Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    const contract = (await this.loadContractDocument(id, actor.companyId)) as unknown as InvoiceContract & { status: string; updatedAt: Date };
    if (contract.status === "CANCELLED") throw new BadRequestException("Contrato cancelado não gera invoice.");
    const input = this.parse(() => parseInvoiceInput(body ?? {}));
    const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const year = today.slice(0, 4);
    const invoiceId = randomUUID();
    await this.db.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext($1))`, `export-invoice:${actor.companyId}`);
      const [{ n }] = await tx.$queryRawUnsafe(
        `SELECT COALESCE(MAX(NULLIF(split_part(code,'-',3),'')::int),0) + 1 AS n FROM "ExportInvoice" WHERE "companyId"=$1 AND code LIKE $2`,
        actor.companyId, `CI-${year}-%`);
      const code = `CI-${year}-${String(n).padStart(3, "0")}`;
      const snapshot = this.parse(() => buildInvoiceSnapshot(contract, input, { code, issuedOn: today }));
      await tx.$executeRawUnsafe(
        `UPDATE "ExportInvoice" SET status='SUPERSEDED' WHERE "contractId"=$1 AND "companyId"=$2 AND status='ACTIVE'`, id, actor.companyId);
      await tx.$executeRawUnsafe(
        `INSERT INTO "ExportInvoice" (id,"companyId","contractId",code,status,currency,total,snapshot,"contractUpdatedAt","createdByUserId")
         VALUES ($1,$2,$3,$4,'ACTIVE',$5,$6,$7::jsonb,$8,$9)`,
        invoiceId, actor.companyId, id, code, snapshot.currency, snapshot.total, JSON.stringify(snapshot), new Date(contract.updatedAt), actor.id ?? null);
    });
    return this.invoiceDocument(invoiceId, request);
  }

  /** A invoice pronta para imprimir, copiar o link ou mandar pelo WhatsApp. */
  @Get("invoices/:id/document")
  async invoiceDocument(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actor(request);
    const rows = await this.db.$queryRawUnsafe(
      `SELECT i.id,i.status,i.snapshot,i."contractId",b.phone AS "buyerPhone"
         FROM "ExportInvoice" i JOIN "ExportContract" c ON c.id=i."contractId" JOIN "ExportBuyer" b ON b.id=c."buyerId"
        WHERE i.id=$1 AND i."companyId"=$2`, id, actor.companyId);
    if (!rows[0]) throw new NotFoundException("Invoice não encontrada.");
    const token = invoiceShareToken(id);
    return { ...rows[0], shareUrl: token ? `${publicAppUrl()}/invoice/${id}?token=${encodeURIComponent(token)}` : null };
  }

  /** O cliente ou o despachante abre a invoice pelo link, sem login. */
  @Get("public/invoices/:id")
  async publicInvoice(@Param("id") id: string, @Query("token") token: string) {
    if (!validInvoiceShareToken(id, String(token ?? ""))) throw new UnauthorizedException("Link da invoice inválido.");
    const rows = await this.db.$queryRawUnsafe(`SELECT id,status,snapshot FROM "ExportInvoice" WHERE id=$1`, id);
    if (!rows[0]) throw new NotFoundException("Invoice não encontrada.");
    return rows[0];
  }

  /** Editar o contrato (café, quantidade, preço, Incoterm, embarque e observações). */
  @Put("contracts/:id")
  async editContract(@Param("id") id: string, @Req() request: any, @Body() body: Record<string, unknown>) {
    const actor = await this.actor(request);
    const current = await this.db.$queryRawUnsafe(
      `SELECT "buyerId",status FROM "ExportContract" WHERE id=$1 AND "companyId"=$2`, id, actor.companyId);
    if (!current[0]) throw new NotFoundException("Contrato não encontrado.");
    if (current[0].status === "CANCELLED") throw new BadRequestException("Contrato cancelado não pode ser editado.");
    const c = this.parse(() => parseExportContract({ ...(body ?? {}), buyerId: current[0].buyerId, status: current[0].status }));
    await this.db.$executeRawUnsafe(
      `UPDATE "ExportContract"
          SET product=$3,"quantityKg"=$4,"unitPrice"=$5,"priceUnit"=$6,currency=$7,incoterm=$8,
              "shipmentFrom"=$9::date,"shipmentTo"=$10::date,notes=$11,"updatedAt"=NOW()
        WHERE id=$1 AND "companyId"=$2`,
      id, actor.companyId, c.product, c.quantityKg, c.unitPrice, c.priceUnit, c.currency, c.incoterm,
      c.shipmentFrom, c.shipmentTo, c.notes);
    const rows = await this.db.$queryRawUnsafe(
      `SELECT ${CONTRACT_COLUMNS} FROM "ExportContract" c JOIN "ExportBuyer" b ON b.id=c."buyerId" ${CONTRACT_ORDER_JOIN} WHERE c.id=$1`, id);
    return rows[0];
  }

  /**
   * "Lançar venda": o contrato fechado vira pedido de venda. Garante o comprador como
   * cliente internacional (reaproveita o cadastro do mesmo país pela identificação
   * fiscal ou pelo nome) e devolve o que o Novo pedido precisa para abrir preenchido.
   */
  @Post("contracts/:id/sales-customer")
  async contractSalesCustomer(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actor(request);
    const rows = await this.db.$queryRawUnsafe(
      `SELECT ${CONTRACT_COLUMNS},b.email,b.phone,b.address,b.city,b."taxId" FROM "ExportContract" c
         JOIN "ExportBuyer" b ON b.id=c."buyerId" ${CONTRACT_ORDER_JOIN}
        WHERE c.id=$1 AND c."companyId"=$2`, id, actor.companyId);
    const contract = rows[0];
    if (!contract) throw new NotFoundException("Contrato não encontrado.");
    if (contract.status === "CANCELLED") throw new BadRequestException("Contrato cancelado não vira venda.");
    if (contract.salesOrderId) return { customerId: null, reference: contract.code, salesOrderId: contract.salesOrderId };
    const country = String(contract.buyerCountry ?? "").toUpperCase();
    const taxId = String(contract.taxId ?? "").trim();
    const found = await this.db.$queryRawUnsafe(
      `SELECT id,segment FROM "Customer"
        WHERE "companyId"=$1 AND UPPER("countryCode")=$2 AND active=true
          AND (($3<>'' AND UPPER(COALESCE("foreignTaxId",''))=UPPER($3)) OR LOWER(TRIM(name))=LOWER(TRIM($4)))
        ORDER BY (UPPER(COALESCE("foreignTaxId",''))=UPPER($3)) DESC,"createdAt" ASC LIMIT 1`,
      actor.companyId, country, taxId, contract.buyerName);
    let customerId: string;
    if (found[0]) {
      customerId = found[0].id;
      // Sem segmento o pedido não cai no canal Exportação.
      if (!found[0].segment)
        await this.db.$executeRawUnsafe(
          `UPDATE "Customer" SET segment='Exportação',"updatedAt"=NOW() WHERE id=$1 AND "companyId"=$2`, customerId, actor.companyId);
    } else {
      customerId = randomUUID();
      let countryName = country;
      try { countryName = new Intl.DisplayNames(["pt-BR"], { type: "region" }).of(country) ?? country; } catch { /* mantém o código */ }
      await this.db.$executeRawUnsafe(
        `INSERT INTO "Customer" (id,"companyId",name,"legalName","countryCode","countryName","foreignTaxId",segment,email,phone,
                address,city,"paymentTerms",active,"creditStatus","creditLimit","createdAt","updatedAt")
         VALUES ($1,$2,$3,$3,$4,$5,$6,'Exportação',$7,$8,$9,$10,'À vista',true,'NOT_ANALYZED',0,NOW(),NOW())`,
        customerId, actor.companyId, contract.buyerName, country, countryName, taxId || null,
        contract.email || null, contract.phone || null, contract.address || null, contract.city || null);
    }
    return { customerId, reference: contract.code, salesOrderId: null };
  }
}