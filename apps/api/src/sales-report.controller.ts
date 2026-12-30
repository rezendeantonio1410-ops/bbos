import { BadRequestException, Controller, ForbiddenException, Get, Header, Query, Req, UnauthorizedException } from "@nestjs/common";
import { prisma } from "@bbos/database";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { NOT_INTERNAL } from "./bi-data";
import { titleKg } from "./command-center-insights";
import {
  OWNER_DIRECT,
  OWNER_MARKETPLACE,
  OWNER_WEB,
  attentionList,
  buildReport,
  customersByOwner,
  periodRange,
  previousRange,
  type HistoryRow,
  type ReportOrder,
  type ReportOwner,
  type ReportPeriod,
} from "./sales-report";

const PERIODS: ReportPeriod[] = ["week", "month", "quarter", "year"];
const spDay = (column: string) => `to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')`;
const todaySp = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/** Dono da venda: loja online, vendedor/distribuidor (criou o pedido ou tem o cliente na carteira) ou venda direta. */
export const OWNER_SQL = `CASE
  WHEN COALESCE(o."orderNumber",'') LIKE 'WEB-%' THEN '${OWNER_WEB}'
  ELSE COALESCE(
    (SELECT p.id FROM "StorefrontPartner" p WHERE p.id=o."createdByStorefrontPartnerId" AND p."isSalesPartner"=true),
    (SELECT MIN(l."partnerId") FROM "StorefrontPartnerCustomer" l JOIN "StorefrontPartner" p ON p.id=l."partnerId" AND p."isSalesPartner"=true
      WHERE l."customerId"=o."customerId"),
    '${OWNER_DIRECT}')
END`;

/** Relatório de vendas por vendedor e canal (só liderança). */
@Controller("sales-report")
export class SalesReportController {
  private readonly database = prisma;
  constructor(private readonly auth: AuthService) {}

  private async orders(companyId: string, from: string, to: string): Promise<ReportOrder[]> {
    const [own, market] = await Promise.all([
      this.database.$queryRawUnsafe<Array<ReportOrder>>(
        `SELECT o.id AS "orderId",${OWNER_SQL} AS "ownerKey",o."customerId",c.name AS "customerName",c.city,
                ${spDay('o."orderedAt"')} AS day,o."totalAmount"::float AS revenue,
                COALESCE((SELECT SUM(COALESCE(v."netWeightGrams",0)*i.quantity/1000.0) FROM "SalesOrderItem" i
                           LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId" WHERE i."salesOrderId"=o.id),0)::float AS kg
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND ${NOT_INTERNAL}
            AND ${spDay('o."orderedAt"')} BETWEEN $2 AND $3`,
        companyId, from, to,
      ),
      this.database.$queryRawUnsafe<Array<{ orderId: string; buyer: string | null; city: string | null; day: string; revenue: number; items: Array<{ title?: string; quantity?: number }> | null }>>(
        `SELECT moi.id AS "orderId",moi.payload->'buyer'->>'nickname' AS buyer,NULL AS city,
                ${spDay('COALESCE(moi."orderedAt",moi."firstSeenAt")')} AS day,COALESCE(moi."grossAmount",0)::float AS revenue,
                (SELECT jsonb_agg(jsonb_build_object('title',oi->'item'->>'title','quantity',COALESCE((oi->>'quantity')::numeric,1)))
                   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) oi) AS items
           FROM "MarketplaceOrderInbox" moi
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND ${spDay('COALESCE(moi."orderedAt",moi."firstSeenAt")')} BETWEEN $2 AND $3`,
        companyId, from, to,
      ).catch(() => []),
    ]);
    return [
      ...own.map((o) => ({ ...o, revenue: Number(o.revenue), kg: Number(o.kg) })),
      ...market.map((m) => ({
        orderId: m.orderId,
        ownerKey: OWNER_MARKETPLACE,
        customerId: null,
        customerName: m.buyer,
        city: null,
        day: m.day,
        revenue: Number(m.revenue),
        kg: (m.items ?? []).reduce((s, i) => s + titleKg(i.title ?? null, Number(i.quantity ?? 1)), 0),
      })),
    ];
  }

  @Get()
  @Header("Cache-Control", "private, no-store")
  async report(@Req() req: Request, @Query("period") periodRaw?: string, @Query("ref") refRaw?: string) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    if (!["ADMIN", "EXECUTIVE"].includes(String(actor.role))) throw new ForbiddenException("Só a liderança vê o relatório de vendas.");
    const period = (PERIODS.includes(periodRaw as ReportPeriod) ? periodRaw : "month") as ReportPeriod;
    const today = todaySp();
    const ref = String(refRaw ?? today).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ref)) throw new BadRequestException("Data inválida (use AAAA-MM-DD).");
    const range = periodRange(period, ref, today);
    const previous = previousRange(period, range);
    const companyId = actor.companyId;

    const [orders, previousOrders, partners, goalRows, companyGoals, history, newCustomers] = await Promise.all([
      this.orders(companyId, range.from, range.to),
      this.orders(companyId, previous.from, previous.to),
      this.database.$queryRawUnsafe<Array<{ id: string; name: string; level: string | null; size: number }>>(
        `SELECT p.id,p.name,p."portalAccessLevel"::text AS level,
                (SELECT COUNT(*)::int FROM "StorefrontPartnerCustomer" l WHERE l."partnerId"=p.id) AS size
           FROM "StorefrontPartner" p WHERE p."companyId"=$1 AND p."isSalesPartner"=true`,
        companyId,
      ),
      this.database.$queryRawUnsafe<Array<{ partnerId: string; month: string; salesTarget: number | null }>>(
        `SELECT "partnerId",month,"salesTarget"::float AS "salesTarget" FROM "SellerGoal" WHERE "companyId"=$1 AND month = ANY($2::text[])`,
        companyId, range.months,
      ).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ month: string; salesTarget: number | null }>>(
        `SELECT month,"salesTarget"::float AS "salesTarget" FROM "CommandCenterGoal" WHERE "companyId"=$1 AND month = ANY($2::text[])`,
        companyId, range.months,
      ).catch(() => []),
      // Histórico de compra dos clientes (últimos 400 dias) para "pedem atenção".
      this.database.$queryRawUnsafe<Array<HistoryRow>>(
        `SELECT o."customerId",MIN(c.name) AS name,MIN(c.city) AS city,MIN(${OWNER_SQL}) AS "ownerKey",COUNT(*)::int AS orders,
                MIN(${spDay('o."orderedAt"')}) AS "firstOrder",MAX(${spDay('o."orderedAt"')}) AS "lastOrder",SUM(o."totalAmount")::float AS revenue
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND ${NOT_INTERNAL}
            AND c.active=true AND COALESCE(o."orderNumber",'') NOT LIKE 'WEB-%' AND o."orderedAt">NOW()-INTERVAL '400 days'
          GROUP BY o."customerId"`,
        companyId,
      ).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ n: number }>>(
        `SELECT COUNT(*)::int AS n FROM (
           SELECT o."customerId",MIN(${spDay('o."orderedAt"')}) AS first FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
            WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND ${NOT_INTERNAL}
            GROUP BY o."customerId") f WHERE f.first BETWEEN $2 AND $3`,
        companyId, range.from, range.to,
      ).catch(() => [{ n: 0 }]),
    ]);

    const goals: Record<string, number> = {};
    for (const g of goalRows) if (g.salesTarget) goals[g.partnerId] = (goals[g.partnerId] ?? 0) + Number(g.salesTarget);
    const companyGoalSum = companyGoals.reduce((s, g) => s + Number(g.salesTarget ?? 0), 0);
    const owners: ReportOwner[] = [
      ...partners
        .filter((p) => ["SELLER", "SALES_MANAGER", "DISTRIBUTOR"].includes(String(p.level)) || goals[p.id])
        .map((p) => ({ key: p.id, name: p.name, kind: p.level === "DISTRIBUTOR" ? ("distributor" as const) : ("seller" as const), portfolioSize: p.size })),
      { key: OWNER_DIRECT, name: "Vendas diretas", kind: "direct" },
      { key: OWNER_MARKETPLACE, name: "Mercado Livre", kind: "marketplace" },
      { key: OWNER_WEB, name: "Loja online", kind: "web" },
    ];
    const { rows, totals } = buildReport({ owners, orders, previous: previousOrders, goals, companyGoal: companyGoalSum || null, range });
    const historyRows = history.map((h) => ({ ...h, orders: Number(h.orders), revenue: Number(h.revenue) }));
    const staleCount = historyRows.filter((h) => {
      const idle = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${h.lastOrder}T12:00:00Z`)) / 86_400_000);
      return idle >= 45 && idle <= 180;
    }).length;
    return {
      generatedAt: new Date().toISOString(),
      period,
      range: { from: range.from, to: range.to, label: range.label, days: range.days, elapsed: range.elapsed, months: range.months },
      previous,
      totals: { ...totals, newCustomers: newCustomers[0]?.n ?? 0, staleCustomers: staleCount },
      rows,
      customers: customersByOwner(orders),
      attention: attentionList(historyRows, orders, today),
      goalMonth: range.months.length === 1 ? range.months[0] : null,
    };
  }
}
