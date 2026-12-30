import { Controller, Get, Header, Query, Req, UnauthorizedException } from "@nestjs/common";
import { prisma } from "@bbos/database";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { NOT_INTERNAL } from "./bi-data";
import { salesPortfolioPartnerId } from "./sales-portfolio";
import { OWNER_SQL } from "./sales-report.controller";
import { OWNER_DIRECT } from "./sales-report";
import { findOpportunities, type CustomerProduct, type OpportunityCustomer } from "./sales-opportunities";

const spDay = (column: string) => `to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')`;
const todaySp = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/** Pedidos que contam: comerciais, sem cancelados/rascunhos, sem contas internas e sem a loja online (cliente final). */
const ORDER_FILTER = `o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND ${NOT_INTERNAL}
  AND COALESCE(o."orderNumber",'') NOT LIKE 'WEB-%'`;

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

    const [customers, products, partners] = await Promise.all([
      this.database.$queryRawUnsafe<Array<OpportunityCustomer>>(
        `SELECT o."customerId",MIN(c.name) AS name,MIN(c.city) AS city,MIN(COALESCE(c.phone,'')) AS phone,MIN(${OWNER_SQL}) AS "ownerKey",
                COUNT(*)::int AS orders,MIN(${spDay('o."orderedAt"')}) AS "firstOrder",MAX(${spDay('o."orderedAt"')}) AS "lastOrder",
                SUM(o."totalAmount")::float AS revenue,
                COALESCE(SUM(o."totalAmount") FILTER (WHERE o."orderedAt">NOW()-INTERVAL '365 days'),0)::float AS "revenueYear",
                (ARRAY_AGG(o."totalAmount"::float ORDER BY o."orderedAt" DESC))[1:8] AS "lastTotals"
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE ${ORDER_FILTER} AND c.active=true AND o."orderedAt">NOW()-INTERVAL '730 days'
          GROUP BY o."customerId"`,
        companyId,
      ),
      this.database.$queryRawUnsafe<Array<CustomerProduct>>(
        `SELECT o."customerId",COALESCE(p.name,i."productName") AS product,COUNT(DISTINCT o.id)::int AS orders,
                SUM(i."totalAmount")::float AS revenue,MAX(${spDay('o."orderedAt"')}) AS "lastOrder"
           FROM "SalesOrder" o JOIN "SalesOrderItem" i ON i."salesOrderId"=o.id
           LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId" LEFT JOIN "Product" p ON p.id=v."productId"
          WHERE ${ORDER_FILTER} AND o."orderedAt">NOW()-INTERVAL '365 days'
          GROUP BY 1,2`,
        companyId,
      ),
      this.database.$queryRawUnsafe<Array<{ id: string; name: string }>>(
        `SELECT id,name FROM "StorefrontPartner" WHERE "companyId"=$1 AND "isSalesPartner"=true ORDER BY name`,
        companyId,
      ),
    ]);

    const clean = customers.map((c) => ({
      ...c,
      phone: c.phone || null,
      revenue: Number(c.revenue),
      revenueYear: Number(c.revenueYear),
      lastTotals: (c.lastTotals ?? []).map(Number),
    }));
    const result = findOpportunities(
      { customers: clean, products: products.map((p) => ({ ...p, revenue: Number(p.revenue) })), today: todaySp() },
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
