import { NOT_INTERNAL, loadCostContext, loadSaleItems } from "./bi-data";
import { fullMonthMargin, monthCostTotals, titleKg } from "./command-center-insights";

import { prisma } from "@bbos/database";

type Db = Pick<typeof prisma, "$queryRawUnsafe">;

/**
 * Margem de contribuição de uma janela de datas com todos os custos variáveis:
 * café e embalagem (regra da aba Margem), gás e energia por kg torrado, frete,
 * tarifa do Mercado Livre, comissão e imposto (5% sobre CNPJ, CPF zero).
 * Mercado Livre ainda não importado entra com o custo médio do café.
 * Mesma regra na Central de comando e no Plano.
 * Rascunho não é venda: só entram pedidos fora de DRAFT e CANCELLED.
 * Frete cobrado do cliente (Melhor Envio ou valor informado à mão) é repasse e
 * não entra como custo; só o frete que a Bispo absorve.
 */
/** Frete pago ao Melhor Envio menos o que os clientes pagaram de frete nesses envios. */
export function netFreightCost(paidToPlatform: number, chargedToCustomers: number) {
  return Math.max(0, paidToPlatform - chargedToCustomers);
}

export async function loadMarginWindow(db: Db, companyId: string, start: Date, until: Date, yearAgo: Date) {
    const [items, ctx, orderRows, mlRows, payRows, energyRows] = await Promise.all([
      loadSaleItems(db, companyId, start, until),
      loadCostContext(db, companyId, yearAgo),
      db.$queryRawUnsafe<Array<{ cnpj: number; chargedPlatformFreight: number }>>(
        `SELECT COALESCE(SUM(o."totalAmount") FILTER (WHERE length(regexp_replace(upper(COALESCE(c."taxId",'')),'[^0-9A-Z]','','g'))=14),0)::float AS cnpj,
                COALESCE(SUM(o.freight) FILTER (WHERE o."shippingProvider"='MELHOR_ENVIO'),0)::float AS "chargedPlatformFreight"
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."orderedAt"<$3 AND ${NOT_INTERNAL}`,
        companyId, start, until,
      ),
      db.$queryRawUnsafe<Array<{ imported: boolean; first: boolean; title: string | null; quantity: number; gross: number; fee: number; freight: number }>>(
        `SELECT (moi."salesOrderId" IS NOT NULL) AS imported,(ordinality=1) AS first,oi->'item'->>'title' AS title,
                COALESCE((oi->>'quantity')::numeric,1)::float AS quantity,COALESCE(moi."grossAmount",0)::float AS gross,
                (COALESCE((oi->>'sale_fee')::numeric,0)*COALESCE((oi->>'quantity')::numeric,1))::float AS fee,
                COALESCE(moi."freightAmount",0)::float AS freight
           FROM "MarketplaceOrderInbox" moi,
                jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) WITH ORDINALITY AS t(oi,ordinality)
          WHERE moi."companyId"=$1 AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2 AND COALESCE(moi."orderedAt",moi."firstSeenAt")<$3`,
        companyId, start, until,
      ).catch(() => []),
      db.$queryRawUnsafe<Array<{ freight: number; commission: number }>>(
        `SELECT COALESCE(SUM(amount) FILTER (WHERE category ILIKE 'Frete%Melhor Envio%'),0)::float AS freight,
                COALESCE(SUM(amount) FILTER (WHERE category IN ('COMISSAO_VENDA','Comissões')),0)::float AS commission
           FROM "AccountsPayable" WHERE "companyId"=$1 AND "dueDate">=$2 AND "dueDate"<$3 AND status::text<>'CANCELLED'`,
        companyId, start, until,
      ).catch(() => [{ freight: 0, commission: 0 }]),
      db.$queryRawUnsafe<Array<{ cost: number; kg: number }>>(
        `WITH ops AS (SELECT DISTINCT e."productionOrderId" AS id FROM "CostEvent" e
                       WHERE e."companyId"=$1 AND e."productionOrderId" IS NOT NULL AND e.type::text IN ('ENERGY','GAS') AND e."occurredAt">=$2)
         SELECT (SELECT COALESCE(SUM(e.amount),0) FROM "CostEvent" e JOIN ops ON ops.id=e."productionOrderId" WHERE e.type::text IN ('ENERGY','GAS'))::float AS cost,
                (SELECT COALESCE(SUM(b."roastedOutputKg"),0) FROM "ProductionBatch" b JOIN ops ON ops.id=b."productionOrderId")::float AS kg`,
        companyId, yearAgo,
      ).catch(() => [{ cost: 0, kg: 0 }]),
    ]);
    const totals = monthCostTotals(items, ctx.costs, ctx.packagingPerUnit);
    const ml = mlRows.filter((r) => !r.imported);
    const mlKg = ml.reduce((s, r) => s + titleKg(r.title, r.quantity), 0);
    const mlUnits = ml.reduce((s, r) => s + r.quantity, 0);
    const mlRevenue = ml.reduce((s, r) => s + (r.first ? r.gross : 0), 0);
    const avg = ctx.average ?? 0;
    const energyPerKg = energyRows[0] && energyRows[0].kg > 0 ? energyRows[0].cost / energyRows[0].kg : null;
    const full = fullMonthMargin({
      revenue: totals.revenue + mlRevenue,
      coffee: totals.coffee + mlKg * avg,
      packaging: totals.packaging + mlUnits * ctx.packagingPerUnit,
      roastEnergy: energyPerKg === null ? null : (totals.kg + mlKg) * energyPerKg,
      // Frete cobrado do cliente é repasse: não é custo da Bispo. Fica como custo
      // só o que a Bispo paga ao Melhor Envio além do que o cliente pagou.
      freight: netFreightCost(payRows[0]?.freight ?? 0, orderRows[0]?.chargedPlatformFreight ?? 0) + mlRows.reduce((s, r) => s + (r.first ? r.freight : 0), 0),
      marketplaceFee: mlRows.reduce((s, r) => s + r.fee, 0),
      commission: payRows[0]?.commission ?? 0,
      cnpjRevenue: orderRows[0]?.cnpj ?? 0,
    });
    return { totals, full };
}

