import { BadRequestException, Controller, Get, Header, Query, Req, Res, UnauthorizedException } from "@nestjs/common";
import { prisma } from "@bbos/database";
import type { Request, Response } from "express";
import { AuthService } from "./auth.service";
import { BlingService } from "./integrations/bling/bling.service";
import { MercadoLivreService } from "./integrations/mercado-livre/mercado-livre.service";
import {
  fiscalAlert,
  normalizeMlShipment,
  readableBlingError,
  saoPauloDay,
  shippingAlerts,
  listingStockAlerts,
  normalizeListings,
  type MlListingStock,
  type ListingCheck,
  listingReadAlert,
  shippingPlan,
  sortAlerts,
  type MlShipment,
  type OperationAlert,
} from "./operations-alerts";

const SHIPMENT_CACHE_MS = 3 * 60_000;

/** Roda tarefas com no máximo `limit` ao mesmo tempo. */
async function pool<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>) {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        out[index] = await run(items[index] as T);
      }
    }),
  );
  return out;
}

/**
 * Avisos com solução e Envios de hoje. Lê os erros fiscais guardados no BBOS
 * e consulta o Mercado Livre (só leitura) para saber o que vence hoje.
 */
@Controller("operations")
export class OperationsAlertsController {
  private readonly database = prisma;
  private readonly shipmentCache = new Map<string, { at: number; data: MlShipment[] }>();
  private readonly listingCache = new Map<string, { at: number; data: ListingCheck }>();

  /**
   * Estoque dos anúncios que já venderam (últimos 120 dias), lido do ML a cada 10 minutos.
   * Uma falha não é guardada no cache e vira aviso, para a faixa verde nunca mentir.
   */
  private async listingStock(companyId: string): Promise<ListingCheck> {
    const cached = this.listingCache.get(companyId);
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.data;
    let failure: string | null = null;
    const rows = await this.database.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT DISTINCT oi->'item'->>'id' AS id
         FROM "MarketplaceOrderInbox" moi,
              jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) oi
        WHERE moi."companyId"=$1 AND moi.provider='MERCADO_LIVRE' AND COALESCE(moi."orderedAt",moi."firstSeenAt")>NOW()-INTERVAL '120 days'
          AND oi->'item'->>'id' IS NOT NULL`,
      companyId,
    ).catch((error: unknown) => {
      failure = `banco: ${String((error as Error)?.message ?? error).slice(0, 160)}`;
      return [] as Array<{ id: string }>;
    });
    const ids = rows.map((r) => r.id).filter((id) => /^MLB\d+$/.test(id));
    const listings: MlListingStock[] = [];
    for (let i = 0; i < ids.length; i += 20) {
      const chunk = ids.slice(i, i + 20);
      const payload = await this.mercadoLivre
        .request(companyId, `/items?ids=${chunk.join(",")}&attributes=id,title,available_quantity,status,sub_status,seller_custom_field`)
        .catch((error: unknown) => {
          failure = String((error as Error)?.message ?? error).slice(0, 200);
          return null;
        });
      listings.push(...normalizeListings(payload));
    }
    if (!failure && ids.length && !listings.length) failure = "o Mercado Livre não devolveu nenhum anúncio";
    const data: ListingCheck = { listings, expected: ids.length, failure, checkedAt: new Date().toISOString() };
    if (failure) console.warn(`[operations-alerts] estoque ML não lido: ${failure}`);
    else this.listingCache.set(companyId, { at: Date.now(), data });
    return data;
  }

  constructor(
    private readonly auth: AuthService,
    private readonly bling: BlingService,
    private readonly mercadoLivre: MercadoLivreService,
  ) {}

  private async actor(req: Request) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  /** Maior número de NF-e da série 1: no Bling (últimos 20 dias) ou, sem acesso, no BBOS. */
  private async lastInvoiceNumber(companyId: string) {
    try {
      const since = saoPauloDay(new Date(Date.now() - 20 * 86_400_000));
      const payload = await this.bling.request(companyId, `/nfe?pagina=1&limite=100&dataEmissaoInicial=${since}%2000:00:00`);
      const numbers = (Array.isArray(payload?.data) ? payload.data : [])
        .filter((note: any) => String(note?.serie ?? "1").replace(/^0+/, "") === "1")
        .map((note: any) => Number(String(note?.numero ?? "").replace(/\D/g, "")))
        .filter((n: number) => Number.isFinite(n) && n > 0);
      if (numbers.length) return Math.max(...numbers);
    } catch {
      // segue para o BBOS
    }
    const rows = await this.database.$queryRawUnsafe<Array<{ n: number | null }>>(
      `SELECT MAX(NULLIF(regexp_replace(number,'\\D','','g'),'')::int) AS n FROM "FiscalDocument"
        WHERE "companyId"=$1 AND direction='OUTBOUND' AND COALESCE(NULLIF(ltrim(series,'0'),''),'1')='1' AND number IS NOT NULL`,
      companyId,
    ).catch(() => []);
    return rows[0]?.n ?? null;
  }

  private async fiscalAlerts(companyId: string): Promise<OperationAlert[]> {
    const rows = await this.database.$queryRawUnsafe<any[]>(
      `WITH latest AS (
         SELECT DISTINCT ON (o."aggregateId") o."aggregateId" AS "orderId",o.status,o."lastError",o."updatedAt"
           FROM "IntegrationOutbox" o
          WHERE o."companyId"=$1 AND o.provider='BLING' AND o."eventType"='SALES_ORDER_INVOICE_REQUESTED'
            AND o."updatedAt">NOW()-INTERVAL '20 days'
          ORDER BY o."aggregateId",o."updatedAt" DESC
       ), rejected AS (
         SELECT DISTINCT ON (f."salesOrderId") f."salesOrderId" AS "orderId",
                COALESCE(f."payloadSnapshot"->>'sefazMessage',f."payloadSnapshot"->>'lastError') AS message,
                f."payloadSnapshot"->>'sefazStatusCode' AS code
           FROM "FiscalDocument" f
          WHERE f."companyId"=$1 AND f.direction='OUTBOUND' AND f.status IN ('REJECTED','ERROR')
            AND f."salesOrderId" IS NOT NULL AND f."updatedAt">NOW()-INTERVAL '20 days'
          ORDER BY f."salesOrderId",f."updatedAt" DESC
       )
       SELECT so.id AS "orderId",COALESCE(so."orderNumber",so.code) AS code,c.name AS customer,c.state,
              COALESCE(r.message,l."lastError") AS message,r.code
         FROM "SalesOrder" so
         JOIN "Customer" c ON c.id=so."customerId"
         LEFT JOIN latest l ON l."orderId"=so.id
         LEFT JOIN rejected r ON r."orderId"=so.id
        WHERE so."companyId"=$1 AND so.status::text NOT IN ('CANCELLED','DRAFT')
          AND ((l."orderId" IS NOT NULL AND l.status<>'SENT' AND l."lastError" IS NOT NULL) OR r."orderId" IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM "FiscalDocument" ok WHERE ok."salesOrderId"=so.id AND ok.status='AUTHORIZED')
        ORDER BY so."updatedAt" DESC LIMIT 10`,
      companyId,
    ).catch(() => []);
    if (!rows.length) return [];
    const problems = rows.map((row) => ({
      key: String(row.orderId),
      orderId: String(row.orderId),
      orderCode: String(row.code ?? ""),
      customer: row.customer ?? null,
      customerState: row.state ?? null,
      message: readableBlingError(row.message),
      sefazCode: row.code ?? null,
    }));
    const needsNumber = problems.some((p) => /pr[óo]ximo n[úu]mero|numera[çc][ãa]o|duplicidade/i.test(p.message) || String(p.sefazCode) === "539");
    const lastNumber = needsNumber ? await this.lastInvoiceNumber(companyId) : null;
    const alerts = problems.map((p) => fiscalAlert({ ...p, lastNumber }));
    // Conflito de numeração trava todas as notas: um aviso só, com os pedidos citados.
    const numbering = alerts.filter((a) => a.title.startsWith("Notas fiscais travadas"));
    if (numbering.length > 1) {
      const first: OperationAlert = { ...numbering[0]!, why: `${numbering.length} pedidos não geraram NF-e porque o número que o Bling tentou usar já existe. Enquanto isso não for corrigido, nenhuma nota nova sai.` };
      return [first, ...alerts.filter((a) => !numbering.includes(a))];
    }
    return alerts;
  }

  /** Envios do ML a despachar, a partir dos pedidos recentes já recebidos pelo BBOS. */
  private async pendingShipments(companyId: string, fresh = false): Promise<MlShipment[]> {
    const cached = this.shipmentCache.get(companyId);
    if (!fresh && cached && Date.now() - cached.at < SHIPMENT_CACHE_MS) return cached.data;
    const orders = await this.database.$queryRawUnsafe<Array<{ payload: any }>>(
      `SELECT moi.payload FROM "MarketplaceOrderInbox" moi
        WHERE moi."companyId"=$1 AND moi.provider='MERCADO_LIVRE'
          AND moi.payload->'shipping'->>'id' IS NOT NULL
          AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
          AND NOT (COALESCE(moi.payload->'tags','[]'::jsonb) ? 'delivered')
          AND COALESCE(moi."orderedAt",moi."firstSeenAt")>NOW()-INTERVAL '25 days'
        ORDER BY COALESCE(moi."orderedAt",moi."firstSeenAt") DESC LIMIT 80`,
      companyId,
    ).catch(() => []);
    const byShipment = new Map<string, any>();
    for (const { payload } of orders) byShipment.set(String(payload.shipping.id), payload);
    const results = await pool([...byShipment.entries()], 4, async ([shipmentId, order]) => {
      try {
        const shipment = await this.mercadoLivre.request(companyId, `/shipments/${encodeURIComponent(shipmentId)}`);
        const status = String(shipment?.status ?? "").toLowerCase();
        if (!["ready_to_ship", "handling", "pending"].includes(status)) return null;
        let leadTime: any = null;
        if (!shipment?.shipping_option?.estimated_handling_limit?.date) {
          leadTime = await this.mercadoLivre
            .request(companyId, `/shipments/${encodeURIComponent(shipmentId)}/lead_time`, { headers: { "x-format-new": "true" } })
            .catch(() => null);
        }
        return normalizeMlShipment(shipment, order, leadTime);
      } catch {
        return null;
      }
    });
    const data = results.filter((row): row is MlShipment => Boolean(row));
    this.shipmentCache.set(companyId, { at: Date.now(), data });
    return data;
  }

  @Get("alerts")
  @Header("Cache-Control", "private, no-store")
  async alerts(@Req() req: Request) {
    const { companyId } = await this.actor(req);
    const [fiscal, shipments, listings] = await Promise.all([
      this.fiscalAlerts(companyId),
      this.pendingShipments(companyId).catch(() => [] as MlShipment[]),
      this.listingStock(companyId).catch((error: unknown): ListingCheck => ({ listings: [], expected: 0, failure: String((error as Error)?.message ?? error).slice(0, 200), checkedAt: new Date().toISOString() })),
    ]);
    const plan = shippingPlan(shipments);
    return {
      generatedAt: new Date().toISOString(),
      alerts: sortAlerts([...fiscal, ...shippingAlerts(plan), ...listingStockAlerts(listings.listings), ...listingReadAlert(listings)]),
      listings: { checked: listings.listings.length, expected: listings.expected, failed: Boolean(listings.failure), checkedAt: listings.checkedAt },
      shipping: plan.counts,
    };
  }

  @Get("shipments/today")
  @Header("Cache-Control", "private, no-store")
  async shipmentsToday(@Req() req: Request, @Query("fresh") fresh?: string) {
    const { companyId } = await this.actor(req);
    const shipments = await this.pendingShipments(companyId, fresh === "1");
    return { generatedAt: new Date().toISOString(), ...shippingPlan(shipments) };
  }

  /** Etiquetas oficiais do ML (PDF no formato configurado na conta, ou ZPL para a térmica). */
  @Get("shipments/labels")
  async labels(@Req() req: Request, @Res() res: Response, @Query("ids") ids?: string, @Query("format") format?: string) {
    const { companyId } = await this.actor(req);
    const list = String(ids ?? "").split(",").map((id) => id.trim()).filter((id) => /^\d{6,20}$/.test(id)).slice(0, 50);
    if (!list.length) throw new BadRequestException("Informe os envios.");
    const zpl = format === "zpl";
    const buffer = await this.mercadoLivre.requestBinary(
      companyId,
      `/shipment_labels?shipment_ids=${list.join(",")}&response_type=${zpl ? "zpl2" : "pdf"}`,
    );
    this.shipmentCache.delete(companyId);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", zpl ? "application/zip" : "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="etiquetas-ml-${saoPauloDay(new Date())}.${zpl ? "zip" : "pdf"}"`);
    res.send(buffer);
  }
}
