import { Controller, Get, Header, Query, Req, UnauthorizedException } from "@nestjs/common";
import { prisma } from "@bbos/database";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { NOT_INTERNAL, loadCostContext, loadSaleItems } from "./bi-data";
import { marginBreakdown } from "./business-intelligence";
import { salesPortfolioPartnerId } from "./sales-portfolio";
import { OWNER_SQL } from "./sales-report.controller";
import { OWNER_DIRECT } from "./sales-report";
import { findOpportunities, type CustomerProduct, type OpportunityCustomer, type ProductStat, type ProspectPoint } from "./sales-opportunities";

const spDay = (column: string) => `to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')`;
const todaySp = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/** Pedidos que contam: comerciais, sem cancelados/rascunhos, sem contas internas e sem a loja online (cliente final). */
const ORDER_FILTER = `o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND ${NOT_INTERNAL}
  AND COALESCE(o."orderNumber",'') NOT LIKE 'WEB-%'`;

/** Café que pode ser oferecido a qualquer cliente (fora white label, cafés com marca de cliente e amostras). */
const OFFERABLE = `(COALESCE(p."commercialKind",'STANDARD')<>'WHITE_LABEL' AND COALESCE(p.name,i."productName") !~* '(label|amostra)')`;

/**
 * Oportunidades de venda (aba Oportunidades da Inteligência e tela do vendedor).
 * Vendedor: só a própria carteira. Liderança: tudo, ou um vendedor (?owner=).
 */
@Controller("sales-opportunities")
export class SalesOpportunitiesController {
  private readonly database = prisma;
  constructor(private readonly auth: AuthService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list(@Req() req: Request, @Query("owner") ownerRaw?: string) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    const own = salesPortfolioPartnerId(actor as never);
    const owner = own ?? (String(ownerRaw ?? "").trim() || null);
    const companyId = actor.companyId;

    const yearAgo = new Date(Date.now() - 365 * 86_400_000);
    const [customers, products, partners, prospects, productStats, catalog, margins] = await Promise.all([
      this.database.$queryRawUnsafe<Array<OpportunityCustomer>>(
        `SELECT o."customerId",MIN(c.name) AS name,MIN(c.city) AS city,MIN(COALESCE(c.phone,'')) AS phone,MIN(${OWNER_SQL}) AS "ownerKey",
                COUNT(*)::int AS orders,MIN(${spDay('o."orderedAt"')}) AS "firstOrder",MAX(${spDay('o."orderedAt"')}) AS "lastOrder",
                SUM(o."totalAmount")::float AS revenue,
                COALESCE(SUM(o."totalAmount") FILTER (WHERE o."orderedAt">NOW()-INTERVAL '365 days'),0)::float AS "revenueYear",
                (ARRAY_AGG(o."totalAmount"::float ORDER BY o."orderedAt" DESC))[1:8] AS "lastTotals",
                MIN(c.latitude)::float AS lat,MIN(c.longitude)::float AS lng
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE ${ORDER_FILTER} AND c.active=true AND o."orderedAt">NOW()-INTERVAL '730 days'
          GROUP BY o."customerId"`,
        companyId,
      ),
      this.database.$queryRawUnsafe<Array<CustomerProduct>>(
        `SELECT o."customerId",COALESCE(p.name,i."productName") AS product,COUNT(DISTINCT o.id)::int AS orders,
                SUM(i."totalAmount")::float AS revenue,MAX(${spDay('o."orderedAt"')}) AS "lastOrder",
                BOOL_AND(${OFFERABLE}) AS offerable,MIN(COALESCE(bp.name,p.name,i."productName")) AS coffee
           FROM "SalesOrder" o JOIN "SalesOrderItem" i ON i."salesOrderId"=o.id
           LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId" LEFT JOIN "Product" p ON p.id=v."productId"
           LEFT JOIN "Product" bp ON bp.id=COALESCE(p."baseCoffeeProductId",p.id)
          WHERE ${ORDER_FILTER} AND o."orderedAt">NOW()-INTERVAL '365 days'
          GROUP BY 1,2`,
        companyId,
      ),
      this.database.$queryRawUnsafe<Array<{ id: string; name: string }>>(
        `SELECT id,name FROM "StorefrontPartner" WHERE "companyId"=$1 AND "isSalesPartner"=true ORDER BY name`,
        companyId,
      ),
      // Território: prospects em aberto com localização.
      this.database.$queryRawUnsafe<Array<ProspectPoint>>(
        `SELECT p.id,p.name,p.city,p.segment,p.stage::text AS stage,NULLIF(p.phone,'') AS phone,p.latitude::float AS lat,p.longitude::float AS lng
           FROM "Prospect" p
          WHERE p."companyId"=$1 AND p."customerId" IS NULL AND p.stage::text NOT IN ('CLIENTE','SEM_INTERESSE')
            AND p.latitude IS NOT NULL AND p.longitude IS NOT NULL`,
        companyId,
      ).catch(() => []),
      // BCG e Hick: venda de cada café em 90 dias, 90 dias anteriores, clientes e clientes que voltaram.
      this.database.$queryRawUnsafe<Array<ProductStat>>(
        `WITH lines AS (
           SELECT COALESCE(p.name,i."productName") AS product,COALESCE(bp.name,p.name,i."productName") AS coffee,
                  o."customerId",o.id AS "orderId",o."orderedAt",i."totalAmount"
             FROM "SalesOrder" o JOIN "SalesOrderItem" i ON i."salesOrderId"=o.id
             LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId" LEFT JOIN "Product" p ON p.id=v."productId"
             LEFT JOIN "Product" bp ON bp.id=COALESCE(p."baseCoffeeProductId",p.id)
            WHERE ${ORDER_FILTER} AND o."orderedAt">NOW()-INTERVAL '365 days' AND ${OFFERABLE})
         SELECT product,MIN(coffee) AS coffee,
                COALESCE(SUM("totalAmount") FILTER (WHERE "orderedAt">NOW()-INTERVAL '90 days'),0)::float AS "revenue90",
                COALESCE(SUM("totalAmount") FILTER (WHERE "orderedAt"<=NOW()-INTERVAL '90 days' AND "orderedAt">NOW()-INTERVAL '180 days'),0)::float AS "revenuePrev90",
                COUNT(DISTINCT "customerId")::int AS buyers,
                (SELECT COUNT(*)::int FROM (SELECT l2."customerId" FROM lines l2 WHERE l2.product=l.product GROUP BY 1 HAVING COUNT(DISTINCT l2."orderId")>=2) r) AS "repeatBuyers"
           FROM lines l GROUP BY product`,
        companyId,
      ).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ n: number }>>(
        `SELECT COUNT(*)::int AS n FROM "ProductVariant" v JOIN "Product" p ON p.id=v."productId" JOIN "ProductLine" l ON l.id=p."productLineId"
          WHERE l."companyId"=$1 AND v.active AND p.active`,
        companyId,
      ).catch(() => [{ n: 0 }]),
      // Margem de cada café nos últimos 180 dias: mesma regra de custo da aba Margem.
      Promise.all([
        loadCostContext(this.database, companyId, yearAgo),
        loadSaleItems(this.database, companyId, new Date(Date.now() - 180 * 86_400_000), new Date()),
      ])
        .then(([ctx, items]) => {
          const result: Record<string, number> = {};
          for (const c of marginBreakdown(items, ctx.costs, ctx.packagingPerUnit).byCoffee) if (c.marginPercent !== null) result[c.name] = c.marginPercent;
          return result;
        })
        .catch(() => ({}) as Record<string, number>),
    ]);

    const clean = customers.map((c) => ({
      ...c,
      phone: c.phone || null,
      revenue: Number(c.revenue),
      revenueYear: Number(c.revenueYear),
      lastTotals: (c.lastTotals ?? []).map(Number),
      lat: c.lat == null ? null : Number(c.lat),
      lng: c.lng == null ? null : Number(c.lng),
    }));
    const result = findOpportunities(
      {
        customers: clean,
        products: products.map((p) => ({ ...p, revenue: Number(p.revenue) })),
        today: todaySp(),
        prospects: prospects.map((p) => ({ ...p, lat: Number(p.lat), lng: Number(p.lng) })),
        productStats: productStats.map((p) => ({ ...p, revenue90: Number(p.revenue90), revenuePrev90: Number(p.revenuePrev90) })),
        catalogSize: Number(catalog[0]?.n ?? 0),
        margins,
      },
      owner,
    );
    const names: Record<string, string> = { [OWNER_DIRECT]: "Vendas diretas" };
    for (const p of partners) names[p.id] = p.name;
    const withOwners = new Set(clean.map((c) => c.ownerKey));
    return {
      generatedAt: new Date().toISOString(),
      scope: own ? "seller" : "company",
      owner,
      owners: own ? [] : Object.entries(names).filter(([key]) => withOwners.has(key)).map(([key, name]) => ({ key, name })),
      ownerNames: names,
      ...result,
    };
  }
}
