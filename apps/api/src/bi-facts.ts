import { NOT_INTERNAL } from "./bi-data";
import { salesGroup } from "./sales-group";
import { titleKg } from "./command-center-insights";
import { shortItem } from "./performance-overview";
import type { SaleFact } from "./bi-performance";

type Db = { $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T> };

const titleCase = (v: string | null) => (v ? v.trim().toLocaleLowerCase("pt-BR").replace(/(^|\s)\S/g, (m) => m.toLocaleUpperCase("pt-BR")) : null);

/**
 * Fatos de venda (uma linha por item vendido) desde uma data: pedidos do BBOS
 * (sem contas internas) e Mercado Livre ainda não importado, com grupo, cidade,
 * produto, cliente, kg e receita. Base da Performance e do "Monte um gráfico".
 */
export async function loadSaleFacts(db: Db, companyId: string, since: Date): Promise<SaleFact[]> {
  const [orderRows, inboxRows] = await Promise.all([
    db.$queryRawUnsafe<Array<{ orderId: string; customer: string | null; at: Date; segment: string | null; partner: boolean; web: boolean; kg: number; revenue: number; city: string | null; product: string | null }>>(
      `SELECT o.id AS "orderId",COALESCE(NULLIF(TRIM(c."tradeName"),''),c.name) AS customer,o."orderedAt" AS at,c.segment,
              NULLIF(TRIM(c.city),'') AS city,COALESCE(bp.name,i."productName") AS product,
              (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                        WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
               OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS partner,
              (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS web,
              (i.quantity*COALESCE(v."netWeightGrams",0)/1000.0)::float AS kg,i."totalAmount"::float AS revenue
         FROM "SalesOrderItem" i JOIN "SalesOrder" o ON o.id=i."salesOrderId" JOIN "Customer" c ON c.id=o."customerId"
         LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId"
         LEFT JOIN "Product" p ON p.id=v."productId"
         LEFT JOIN "Product" bp ON bp.id=COALESCE(p."baseCoffeeProductId",p.id)
        WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text<>'CANCELLED'
          AND o."orderedAt">=$2 AND ${NOT_INTERNAL}`,
      companyId, since,
    ),
    db.$queryRawUnsafe<Array<{ id: string; at: Date; title: string | null; quantity: number; gross: number; first: boolean; city: string | null }>>(
      `SELECT moi.id,COALESCE(moi."orderedAt",moi."firstSeenAt") AS at,oi->'item'->>'title' AS title,
              (SELECT d.city FROM "MarketplaceOrderDestination" d WHERE d."inboxId"=moi.id) AS city,COALESCE((oi->>'quantity')::numeric,1)::float AS quantity,
              COALESCE(moi."grossAmount",0)::float AS gross,(ordinality=1) AS first
         FROM "MarketplaceOrderInbox" moi,
              jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) WITH ORDINALITY AS t(oi,ordinality)
        WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
          AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
          AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2`,
      companyId, since,
    ).catch(() => []),
  ]);
  return [
    ...orderRows.map((r) => ({ orderId: r.orderId, customer: r.customer, at: new Date(r.at), group: salesGroup({ partnerB2B: r.partner, webStore: r.web, segment: r.segment }) as string, city: titleCase(r.city), product: r.product, kg: r.kg, revenue: r.revenue })),
    ...inboxRows.map((r) => ({ orderId: `ml:${r.id}`, customer: "Comprador do Mercado Livre", at: new Date(r.at), group: "Mercado Livre", city: titleCase(r.city), product: shortItem(r.title, 1).replace(/^1× /, ""), kg: titleKg(r.title, r.quantity), revenue: r.first ? r.gross : 0 })),
  ];
}
