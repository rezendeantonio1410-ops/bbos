import { randomUUID } from "node:crypto";
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { prisma } from "@bbos/database";
import { stepEffects, type SampleStatus } from "./export-input";
import { scheduledJobsDisabled } from "./scheduled-jobs";
import {
  TRACK17_CARRIER,
  TrackingUnavailable,
  eventNote,
  nextStatus,
  readTrackInfo,
  track17,
} from "./sample-tracking";
import { carrierCode, guessCarrier, trackNumber, trackingFromReading, type ShipmentTracking } from "./export-shipment-tracking";
import { shipmentMilestones } from "./export-milestones";
import type { ExportMilestoneEmailPayload } from "./export-milestone-email";
import { trackingUrl } from "./export-input";
import { SalesOrderCustomerLifecycleService } from "./sales-order-customer-lifecycle.service";

// A prepared sample with a tracking code is synced too: the carrier tells when it left.
const ACTIVE = ["PREPARED", "SENT", "IN_TRANSIT", "CUSTOMS"];
const SIX_HOURS = 6 * 3_600_000;
/** Export orders on the way are asked every 20 minutes, so each movement reaches the map and the customer quickly. */
const ORDER_INTERVAL = 20 * 60_000;

type SampleRow = { id: string; status: string; carrier: string | null; trackingCode: string; responseDays: number | null; trackingRegisteredAt: Date | null };

export type SyncResult = { synced: number; changed: number; message: string | null };

/** Keeps export samples in step with the carrier through 17TRACK. */
@Injectable()
export class SampleTrackingService implements OnModuleInit, OnModuleDestroy {
  private readonly db: any = prisma;
  private readonly logger = new Logger(SampleTrackingService.name);
  private timer?: NodeJS.Timeout;
  private orderTimer?: NodeJS.Timeout;

  constructor(private readonly customerLifecycle: SalesOrderCustomerLifecycleService) {}

  enabled() {
    return Boolean(process.env.TRACK17_API_KEY?.trim());
  }

  onModuleInit() {
    if (scheduledJobsDisabled() || !this.enabled()) return;
    this.timer = setInterval(() => void this.syncAll().catch(() => undefined), SIX_HOURS);
    this.timer.unref?.();
    this.orderTimer = setInterval(() => void this.syncOrders().catch(() => undefined), ORDER_INTERVAL);
    this.orderTimer.unref?.();
    setTimeout(() => void this.syncAll().catch(() => undefined), 60_000).unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.orderTimer) clearInterval(this.orderTimer);
  }

  private item(sample: SampleRow) {
    const carrier = sample.carrier ? TRACK17_CARRIER[sample.carrier] : undefined;
    return carrier ? { number: sample.trackingCode, carrier } : { number: sample.trackingCode };
  }

  /** Samples on the way (or a single one) for one company or for all. */
  async sync(options: { companyId?: string; sampleId?: string } = {}): Promise<SyncResult> {
    const params: unknown[] = [];
    const filters = [`"trackingCode" IS NOT NULL`];
    if (options.sampleId) {
      params.push(options.sampleId);
      filters.push(`id=$${params.length}`);
    } else {
      params.push(ACTIVE);
      filters.push(`status = ANY($${params.length}::text[])`);
    }
    if (options.companyId) {
      params.push(options.companyId);
      filters.push(`"companyId"=$${params.length}`);
    }
    const where = filters.join(" AND ");
    const samples: SampleRow[] = await this.db.$queryRawUnsafe(
      `SELECT id,status,carrier,"trackingCode","responseDays","trackingRegisteredAt" FROM "ExportSample" WHERE ${where} LIMIT 40`,
      ...params,
    );
    if (!samples.length) return { synced: 0, changed: 0, message: null };

    try {
      const toRegister = samples.filter((s) => !s.trackingRegisteredAt);
      if (toRegister.length) {
        const result = await track17("register", toRegister.map((s) => this.item(s)));
        // Already registered (-18019901) also counts as registered.
        const ok = new Set<string>([
          ...(result.accepted ?? []).map((a: any) => String(a.number)),
          ...(result.rejected ?? []).filter((r: any) => r?.error?.code === -18019901).map((r: any) => String(r.number)),
        ]);
        for (const sample of toRegister) {
          if (!ok.has(sample.trackingCode)) continue;
          await this.db.$executeRawUnsafe(`UPDATE "ExportSample" SET "trackingRegisteredAt"=NOW() WHERE id=$1`, sample.id);
          sample.trackingRegisteredAt = new Date();
        }
      }
      const registered = samples.filter((s) => s.trackingRegisteredAt);
      if (!registered.length) return { synced: 0, changed: 0, message: "A transportadora ainda não reconheceu o código. Tente de novo mais tarde." };
      const info = await track17("gettrackinfo", registered.map((s) => this.item(s)));
      let changed = 0;
      const answered = new Set<string>();
      for (const entry of info.accepted ?? []) {
        const sample = registered.find((s) => s.trackingCode === String(entry?.number));
        if (!sample) continue;
        answered.add(sample.id);
        if (await this.apply(sample, entry)) changed += 1;
      }
      // Codes the carrier has not answered yet (just registered, or refused):
      // show that they were consulted, and keep the reason in the logs.
      const rejected = new Map<string, any>((info.rejected ?? []).map((r: any) => [String(r?.number), r]));
      for (const sample of registered.filter((s) => !answered.has(s.id))) {
        const reason = rejected.get(sample.trackingCode)?.error;
        if (reason) this.logger.warn(`17TRACK sem dados para ${sample.carrier} ${sample.trackingCode}: ${reason.code} ${reason.message ?? ""}`);
        await this.db.$executeRawUnsafe(
          `UPDATE "ExportSample" SET "trackingSyncedAt"=NOW(),"trackingStatusText"=COALESCE("trackingStatusText",$2) WHERE id=$1`,
          sample.id, "Aguardando dados da transportadora",
        );
      }
      return { synced: registered.length, changed, message: answered.size < registered.length ? "A transportadora ainda não enviou os passos de algum código. O BBOS tenta de novo sozinho." : null };
    } catch (error) {
      if (error instanceof TrackingUnavailable) return { synced: 0, changed: 0, message: error.message };
      this.logger.warn(`Sample tracking failed: ${error instanceof Error ? error.message : String(error)}`);
      return { synced: 0, changed: 0, message: "Não foi possível consultar o rastreio agora. Tente de novo em alguns minutos." };
    }
  }

  async syncAll() {
    const samples = await this.sync();
    await this.syncOrders().catch(() => undefined);
    return samples;
  }

  /**
   * Export orders with a tracking code (the sale's shipment abroad): asks the
   * carrier through 17TRACK and keeps the checkpoints on the order
   * (channelPayload.exportShipment.tracking) for the export map.
   */
  async syncOrders(options: { companyId?: string; orderId?: string } = {}): Promise<SyncResult> {
    if (!this.enabled()) return { synced: 0, changed: 0, message: "Rastreio automático desligado." };
    const params: unknown[] = [];
    const filters = [
      `"channelPayload"->'exportShipment'->>'trackingCode' IS NOT NULL`,
      `status::text NOT IN ('CANCELLED','DRAFT')`,
      `COALESCE("channelPayload"->'exportShipment'->'tracking'->>'step','') <> 'DELIVERED'`,
    ];
    if (options.orderId) {
      params.push(options.orderId);
      filters.push(`id=$${params.length}`);
    }
    if (options.companyId) {
      params.push(options.companyId);
      filters.push(`"companyId"=$${params.length}`);
    }
    const orders: Array<{ id: string; code: string; tracking: Partial<ShipmentTracking> | null }> = await this.db.$queryRawUnsafe(
      `SELECT id,"channelPayload"->'exportShipment'->>'trackingCode' AS code,"channelPayload"->'exportShipment'->'tracking' AS tracking
         FROM "SalesOrder" WHERE ${filters.join(" AND ")} LIMIT 40`,
      ...params,
    );
    if (!orders.length) return { synced: 0, changed: 0, message: null };
    const item = (order: (typeof orders)[number]) => {
      const carrier = order.tracking?.carrier ?? guessCarrier(order.code);
      const code = carrierCode(carrier);
      return code ? { number: trackNumber(order.code), carrier: code } : { number: trackNumber(order.code) };
    };
    try {
      const toRegister = orders.filter((o) => !o.tracking?.registeredAt);
      if (toRegister.length) {
        const result = await track17("register", toRegister.map(item));
        const ok = new Set<string>([
          ...(result.accepted ?? []).map((a: any) => String(a.number)),
          ...(result.rejected ?? []).filter((r: any) => r?.error?.code === -18019901).map((r: any) => String(r.number)),
        ]);
        for (const order of toRegister) {
          if (!ok.has(trackNumber(order.code))) continue;
          order.tracking = { ...(order.tracking ?? {}), carrier: guessCarrier(order.code), registeredAt: new Date().toISOString(), events: order.tracking?.events ?? [] };
          await this.saveOrderTracking(order.id, order.code, order.tracking);
        }
      }
      const registered = orders.filter((o) => o.tracking?.registeredAt);
      if (!registered.length) return { synced: 0, changed: 0, message: "A transportadora ainda não reconheceu o código." };
      const info = await track17("gettrackinfo", registered.map(item));
      let changed = 0;
      for (const entry of info.accepted ?? []) {
        const order = registered.find((o) => trackNumber(o.code) === String(entry?.number));
        if (!order) continue;
        const next = trackingFromReading(readTrackInfo(entry), order.tracking, guessCarrier(order.code));
        if (next.events.length !== (order.tracking?.events?.length ?? 0) || next.step !== order.tracking?.step) changed += 1;
        await this.saveOrderTracking(order.id, order.code, next);
        await this.noticeCustomer(order.id, next).catch((error) =>
          this.logger.warn(`Export notice failed for ${order.id}: ${error instanceof Error ? error.message : String(error)}`));
      }
      return { synced: registered.length, changed, message: null };
    } catch (error) {
      if (error instanceof TrackingUnavailable) return { synced: 0, changed: 0, message: error.message };
      this.logger.warn(`Order tracking failed: ${error instanceof Error ? error.message : String(error)}`);
      return { synced: 0, changed: 0, message: "Não foi possível consultar o rastreio agora." };
    }
  }

  /**
   * Tells the customer each main movement the carrier reports (coleta,
   * chegada em Campinas, alfândega, chegada no país, saiu para entrega,
   * entregue): a public event on the tracking page plus the e-mail. Each
   * movement goes out once; when a sync catches up several at once, only the
   * latest (plus the pickup and the Brazilian export release) is e-mailed; the
   * others just show on the tracking page. Waits
   * for an e-mail (the export buyer's, from Clientes externos, or else the
   * customer's): a movement recorded without it could never be sent later.
   */
  private async noticeCustomer(orderId: string, tracking: ShipmentTracking) {
    const rows: Array<{
      companyId: string; code: string; status: string; email: string | null; customerName: string | null;
      country: string | null; language: string | null; shipment: Record<string, string | null> | null;
    }> =
      await this.db.$queryRawUnsafe(
        `SELECT so."companyId",COALESCE(so."orderNumber",so.code) AS code,so.status::text AS status,
                COALESCE(NULLIF(trim(cb.email),''),NULLIF(trim(nb.email),''),NULLIF(trim(c.email),'')) AS email,
                COALESCE(NULLIF(trim(cb."contactName"),''),NULLIF(trim(nb."contactName"),''),c.name) AS "customerName",
                so."channelPayload"->'exportShipment' AS shipment,COALESCE(cb.country,nb.country) AS country,
                COALESCE(cb.language,nb.language) AS language
           FROM "SalesOrder" so JOIN "Customer" c ON c.id=so."customerId"
           LEFT JOIN "ExportContract" ec ON ec."companyId"=so."companyId" AND ec.code=so."customerReference" AND ec.status<>'CANCELLED'
           LEFT JOIN "ExportBuyer" cb ON cb.id=ec."buyerId"
           LEFT JOIN LATERAL (SELECT b.country,b.language,b.email,b."contactName" FROM "ExportBuyer" b WHERE b."companyId"=so."companyId" AND lower(b.name)=lower(c.name) LIMIT 1) nb ON TRUE
          WHERE so.id=$1`,
        orderId,
      );
    const row = rows[0];
    if (!row?.shipment || ["DRAFT", "CANCELLED"].includes(row.status)) return;
    if (!String(row.email ?? "").includes("@")) return;
    const milestones = shipmentMilestones({
      events: tracking.events,
      step: tracking.step,
      origin: row.shipment.origin ?? null,
      destination: row.shipment.destination ?? null,
      destCountry: row.country,
    });
    if (!milestones.length) return;
    const prefix = `export-milestone:${orderId}:`;
    const told: Array<{ key: string }> = await this.db.$queryRawUnsafe(
      `SELECT "idempotencyKey" AS key FROM "SalesOrderCustomerEvent" WHERE "salesOrderId"=$1 AND "idempotencyKey" LIKE $2`,
      orderId, `${prefix}%`,
    );
    const fresh = milestones.filter((m) => !told.some((t) => t.key === prefix + m.key));
    // Buyers abroad hear from us in British English; a buyer set to Portuguese gets the usual Portuguese e-mail.
    const english = !/^pt/i.test(String(row.language ?? ""));
    const trackingCode = row.shipment.trackingCode ?? null;
    for (const [index, m] of fresh.entries()) {
      // Always e-mailed: the latest movement, the pickup (the first word the buyer gets, even if late)
      // and the export release from Brazilian customs, even when a later one arrives in the same sync.
      const email = index === fresh.length - 1 || m.key === "PICKED_UP" || m.key === "RELEASED_BR";
      const tracked = trackingCode ? ` Rastreio: ${trackingCode}.` : "";
      const inserted = await this.customerLifecycle.record(orderId, m.eventType, m.title, m.detail + tracked, "CARRIER", prefix + m.key,
        { trackingCode, milestone: m.key, carrierAt: m.at }, email && !english);
      if (!email || !english || !inserted) continue;
      const payload: ExportMilestoneEmailPayload = {
        milestone: m.key,
        orderCode: row.code,
        customerName: String(row.customerName ?? ""),
        destination: row.shipment.destination ?? null,
        destCountry: row.country,
        place: m.place ?? null,
        carrier: tracking.carrier,
        trackingCode,
        carrierUrl: trackingCode ? trackingUrl(tracking.carrier, trackNumber(trackingCode)) : null,
        at: m.at,
        origin: row.shipment.origin ?? null,
      };
      await this.db.$executeRawUnsafe(
        `INSERT INTO "CustomerNotificationOutbox"
          (id,"companyId","storefrontOrderId","orderEventId","salesOrderId","salesOrderEventId",
           channel,destination,template,payload,status,attempts,"idempotencyKey","createdAt","updatedAt")
         VALUES ($1,$2,NULL,NULL,$3,$4,'EMAIL',$5,'EXPORT_MILESTONE',$6::jsonb,'PENDING',0,$7,NOW(),NOW())
         ON CONFLICT ("idempotencyKey") DO NOTHING`,
        randomUUID(), row.companyId, orderId, inserted.id, String(row.email).trim().toLowerCase(), JSON.stringify(payload),
        `notify:email:${prefix}${m.key}`,
      );
    }
  }

  /** Writes the tracking only while the order still carries the same code. */
  private async saveOrderTracking(orderId: string, code: string, tracking: Partial<ShipmentTracking>) {
    await this.db.$executeRawUnsafe(
      `UPDATE "SalesOrder"
          SET "channelPayload"=jsonb_set("channelPayload",'{exportShipment,tracking}',$2::jsonb)
        WHERE id=$1 AND "channelPayload"->'exportShipment'->>'trackingCode'=$3`,
      orderId, JSON.stringify(tracking), code,
    );
  }

  /** Writes new carrier events and moves the sample forward. True when the step changed. */
  private async apply(sample: SampleRow, entry: unknown) {
    const reading = readTrackInfo(entry);
    const next = nextStatus(sample.status, reading.step);
    for (const event of reading.events) {
      await this.db.$executeRawUnsafe(
        `INSERT INTO "ExportSampleEvent" (id,"sampleId",status,note,source,"occurredAt","recordedByName")
         SELECT $1,$2,$3,$4,'TRACKING',$5,'Rastreio automático'
          WHERE NOT EXISTS (SELECT 1 FROM "ExportSampleEvent" WHERE "sampleId"=$2 AND source='TRACKING' AND "occurredAt"=$5 AND note=$4)`,
        randomUUID(), sample.id, next ?? sample.status, eventNote(event), event.at,
      );
    }
    const effects = next
      ? stepEffects(next as SampleStatus, next === "DELIVERED" ? (reading.deliveredAt ?? new Date()) : (reading.events[0]?.at ?? new Date()), sample.responseDays ?? 7)
      : {};
    // COALESCE: a date typed by the team is never overwritten by the carrier.
    const sets = Object.keys(effects).map((field, index) => `"${field}"=COALESCE("${field}",$${index + 5})`);
    await this.db.$executeRawUnsafe(
      `UPDATE "ExportSample" SET "trackingSyncedAt"=NOW(),"trackingStatusText"=$2,"trackingProblem"=$3,
              status=COALESCE($4,status)${sets.length ? "," + sets.join(",") : ""},"updatedAt"=NOW()
        WHERE id=$1`,
      sample.id, reading.statusText, reading.problem, next, ...Object.values(effects),
    );
    return Boolean(next);
  }
}
