import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, Param, Post, Put, Query, Req, UnauthorizedException } from "@nestjs/common";
import { prisma } from "@bbos/database";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { NOT_INTERNAL } from "./bi-data";
import { loadMarginWindow } from "./margin-data";
import { SALES_GROUPS, dailySalesGroups, groupSales, monthlySalesGroups, salesGroup } from "./sales-group";
import { channelPanel, dailySeries, lineCosts, orderChannel, roastedCostPerKg, shipQueue, shortItem, weightedLoss } from "./performance-overview";
import {
  itemLabel,
  marketplaceOrderList,
  marketplaceShipState,
  monthMargin,
  orderShipState,
  salesOfTheDay,
  payerDelays,
  repurchaseHealth,
  snoozeUntil,
  validateGoalUpdate,
  titleKg,
  validateTaskKey,
  type CustomerOrderDates,
  type PaidReceivable,
} from "./command-center-insights";

function badRequest(error: unknown): never {
  throw new BadRequestException(error instanceof Error ? error.message : "Dados inválidos.");
}

/** Mês corrente em São Paulo, como AAAA-MM, e o instante em que começou (UTC). */
/** Pedido a partir deste valor conta como "pedido grande" na previsão do mês. */
const LARGE_ORDER_BRL = 5000;

function saoPauloMonth(now = new Date()) {
  const local = new Date(now.getTime() - 3 * 3_600_000);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  return {
    key: `${year}-${String(month + 1).padStart(2, "0")}`,
    start: new Date(Date.UTC(year, month, 1, 3, 0, 0)),
    nextKey: `${month === 11 ? year + 1 : year}-${String(month === 11 ? 1 : month + 2).padStart(2, "0")}`,
  };
}

/**
 * Central de comando v6: lucro, meta, vitórias, crescimento, recompra, canais
 * e atraso de pagamento, num só pedido de leitura. Também guarda a meta do mês
 * e as tarefas marcadas como Feito / Amanhã / Adiar 7 dias.
 */
@Controller("command-center")
export class CommandCenterController {
  private readonly database = prisma;

  constructor(private readonly auth: AuthService) {}

  private async actor(req: Request) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  @Get("insights")
  @Header("Cache-Control", "private, no-store")
  async insights(@Req() req: Request) {
    const { companyId } = await this.actor(req);
    const now = new Date();
    const month = saoPauloMonth(now);
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const yearAgo = new Date(now.getTime() - 365 * 86_400_000);
    const db = this.database;
    const [
      marginRows, goals, deliveredRows, receivedRows, firstOrderRows, prospectRows, visitRows,
      channelRows, topRows, orderHistory, paidRows, snoozes, directRows,
    ] = await Promise.all([
      // Mesma regra da aba Margem da Inteligência: custo do café verde das
      // torras (÷ kg torrado) + embalagem por pacote. Sem venda de conta interna.
      loadMarginWindow(db, companyId, month.start, new Date(now.getTime() + 86_400_000), yearAgo).then((m) => [m]),
      db.$queryRawUnsafe<any[]>(
        `SELECT month,"salesTarget"::float AS "salesTarget","volumeTargetKg"::float AS "volumeTargetKg","updatedByName","updatedAt"
           FROM "CommandCenterGoal" WHERE "companyId"=$1 AND month IN ($2,$3)`,
        companyId, month.key, month.nextKey,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT COUNT(*)::int AS count FROM "SalesOrder"
          WHERE "companyId"=$1 AND "deliveredAt">=$2 AND status::text<>'CANCELLED'`,
        companyId, weekAgo,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT COALESCE(SUM(amount),0)::float AS amount FROM "FinancialTransaction"
          WHERE "companyId"=$1 AND type::text='RECEIPT' AND "occurredAt">=$2`,
        companyId, weekAgo,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT first."customerId",c.name,first.at
           FROM (SELECT "customerId",MIN("orderedAt") AS at FROM "SalesOrder"
                  WHERE "companyId"=$1 AND "orderType"='COMMERCIAL' AND status::text<>'CANCELLED'
                  GROUP BY "customerId") first
           JOIN "Customer" c ON c.id=first."customerId"
          WHERE first.at>=$2 ORDER BY first.at DESC`,
        companyId, month.start,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT stage,COUNT(*)::int AS count FROM "Prospect" WHERE "companyId"=$1 GROUP BY stage`,
        companyId,
      ).catch(() => []),
      db.$queryRawUnsafe<any[]>(
        `SELECT (SELECT COUNT(*) FROM "ProspectVisit" WHERE "companyId"=$1 AND "visitAt">=$2)::int AS prospects,
                (SELECT COUNT(*) FROM "CustomerVisit" WHERE "companyId"=$1 AND "visitAt">=$2)::int AS customers`,
        companyId, month.start,
      ).catch(() => [{ prospects: 0, customers: 0 }]),
      db.$queryRawUnsafe<any[]>(
        `SELECT COALESCE(ch.name,'Sem canal') AS name,SUM(o."totalAmount")::float AS revenue,COUNT(*)::int AS orders
           FROM "SalesOrder" o LEFT JOIN "SalesChannel" ch ON ch.id=o."salesChannelId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2
          GROUP BY 1 ORDER BY 2 DESC`,
        companyId, month.start,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT c.name,SUM(o."totalAmount")::float AS revenue
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2
          GROUP BY c.id,c.name ORDER BY 2 DESC LIMIT 1`,
        companyId, month.start,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT o."customerId",c.name,array_agg(o."orderedAt" ORDER BY o."orderedAt") AS dates
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2
          GROUP BY o."customerId",c.name HAVING COUNT(*)>=3`,
        companyId, yearAgo,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT r."customerId",c.name,r."dueDate",r."paymentDate"
           FROM "AccountsReceivable" r JOIN "Customer" c ON c.id=r."customerId"
          WHERE r."companyId"=$1 AND r.status::text='PAID' AND r."paymentDate" IS NOT NULL AND r."dueDate">=$2`,
        companyId, yearAgo,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT "taskKey",action,until FROM "CommandCenterTaskSnooze" WHERE "companyId"=$1 AND until>NOW()`,
        companyId,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT COUNT(*)::int AS count FROM "PartnerDirectShipment" WHERE "companyId"=$1 AND "postedAt">=$2`,
        companyId, weekAgo,
      ).catch(() => [{ count: 0 }]),
    ]);

    const { totals, full } = marginRows[0]!;
    const margin = { ...monthMargin(totals), full };
    const goal = goals.find((g) => g.month === month.key) ?? null;
    const nextGoal = goals.find((g) => g.month === month.nextKey) ?? null;
    const stages = new Map<string, number>(prospectRows.map((row) => [row.stage, Number(row.count)]));
    const activeProspects = [...stages.entries()]
      .filter(([stage]) => !["CLIENTE", "SEM_INTERESSE"].includes(stage))
      .reduce((sum, [, count]) => sum + count, 0);
    const monthRevenue = channelRows.reduce((sum, row) => sum + Number(row.revenue), 0);
    const repurchase = repurchaseHealth(
      orderHistory.map((row): CustomerOrderDates => ({ customerId: row.customerId, name: row.name, orderedAt: row.dates })),
      now,
    );
    const delays = payerDelays(paidRows as PaidReceivable[]);
    const newThisWeek = firstOrderRows.filter((row) => new Date(row.at) >= weekAgo).length;

    return {
      generatedAt: now.toISOString(),
      month: month.key,
      margin,
      goal: { month: month.key, salesTarget: goal?.salesTarget ?? null, volumeTargetKg: goal?.volumeTargetKg ?? null, updatedByName: goal?.updatedByName ?? null },
      nextGoal: { month: month.nextKey, salesTarget: nextGoal?.salesTarget ?? null },
      wins: {
        deliveredOrders: Number(deliveredRows[0]?.count ?? 0),
        received: Number(receivedRows[0]?.amount ?? 0),
        newCustomers: newThisWeek,
        directShipmentsPosted: Number(directRows[0]?.count ?? 0),
      },
      growth: {
        activeProspects,
        proposals: (stages.get("PROPOSTA") ?? 0) + (stages.get("DEGUSTACAO") ?? 0),
        visitsMonth: Number(visitRows[0]?.prospects ?? 0) + Number(visitRows[0]?.customers ?? 0),
        newCustomersMonth: firstOrderRows.length,
        newCustomerNames: firstOrderRows.slice(0, 3).map((row) => row.name),
      },
      customers: {
        recurring: repurchase.recurring,
        onTimeRate: repurchase.onTimeRate,
        lapsed: repurchase.lapsed.slice(0, 5),
        topCustomer: topRows[0] && monthRevenue > 0
          ? { name: topRows[0].name, share: Math.round((Number(topRows[0].revenue) / monthRevenue) * 100) }
          : null,
      },
      channels: channelRows.map((row) => ({ name: row.name, revenue: Number(row.revenue), orders: Number(row.orders) })),
      payerDelays: delays.slice(0, 30),
      snoozes: snoozes.map((row) => ({ taskKey: row.taskKey, action: row.action, until: row.until })),
    };
  }

  /**
   * Vendas de hoje, leve para atualizar a cada minuto: pedidos do BBOS mais os
   * de marketplace que ainda não viraram pedido (sem contar duas vezes), por
   * canal, e os últimos pedidos que chegaram. Também o mês do marketplace que
   * ainda está só na caixa de entrada.
   */
  @Get("today")
  @Header("Cache-Control", "private, no-store")
  async today(@Req() req: Request) {
    const { companyId } = await this.actor(req);
    const now = new Date();
    const local = new Date(now.getTime() - 3 * 3_600_000);
    const dayStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 3, 0, 0));
    const month = saoPauloMonth(now);
    const [orders, inbox, inboxMonth, pending] = await Promise.all([
      this.database.$queryRawUnsafe<any[]>(
        `SELECT o.id,COALESCE(o."orderNumber",o.code) AS code,o."createdAt" AS at,o."totalAmount"::float AS amount,
                c.name AS customer,COALESCE(ch.name,'Venda direta') AS channel,ch."platformCode" AS platform,o.status::text AS status,
                (SELECT COALESCE(jsonb_agg(jsonb_build_object('name',i."productName",'quantity',i.quantity) ORDER BY i."totalAmount" DESC),'[]'::jsonb)
                   FROM "SalesOrderItem" i WHERE i."salesOrderId"=o.id) AS items
           FROM "SalesOrder" o
           JOIN "Customer" c ON c.id=o."customerId"
           LEFT JOIN "SalesChannel" ch ON ch.id=o."salesChannelId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND (o."orderedAt">=$2 OR o."createdAt">=$2)
          ORDER BY o."createdAt" DESC`,
        companyId, dayStart,
      ),
      this.database.$queryRawUnsafe<any[]>(
        `SELECT moi.id,moi."externalOrderId" AS code,COALESCE(moi."orderedAt",moi."firstSeenAt") AS at,
                COALESCE(moi."grossAmount",0)::float AS amount,ch.name AS channel,ch."platformCode" AS platform,
                moi.payload->'tags' AS tags,moi.payload->'order_items' AS items
           FROM "MarketplaceOrderInbox" moi
           JOIN "SalesChannel" ch ON ch.id=moi."salesChannelId"
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2
          ORDER BY 3 DESC`,
        companyId, dayStart,
      ).catch(() => []),
      this.database.$queryRawUnsafe<any[]>(
        `SELECT ch.name AS channel,COUNT(*)::int AS orders,COALESCE(SUM(moi."grossAmount"),0)::float AS amount
           FROM "MarketplaceOrderInbox" moi
           JOIN "SalesChannel" ch ON ch.id=moi."salesChannelId"
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2
          GROUP BY ch.name ORDER BY 3 DESC`,
        companyId, month.start,
      ).catch(() => []),
      // Pedidos do BBOS que ainda não saíram (e quantos já passaram da data de entrega).
      this.database.$queryRawUnsafe<Array<{ open: number; late: number }>>(
        `SELECT COUNT(*)::int AS open,
                COUNT(*) FILTER (WHERE "expectedDeliveryDate" IS NOT NULL AND "expectedDeliveryDate"::date < (now() AT TIME ZONE 'America/Sao_Paulo')::date)::int AS late
           FROM "SalesOrder" WHERE "companyId"=$1 AND "orderType"='COMMERCIAL'
            AND status::text IN ('CONFIRMED','RESERVED','IN_PRODUCTION','PICKING','READY_TO_SHIP')`,
        companyId,
      ).catch(() => [{ open: 0, late: 0 }]),
    ]);
    const sales = salesOfTheDay(
      orders.map((o) => ({
        id: o.id, code: o.code, at: o.at, amount: o.amount, customer: o.customer, channel: o.channel,
        marketplace: Boolean(o.platform && o.platform !== "BISPO_STORE"),
        item: itemLabel((Array.isArray(o.items) ? o.items : []).map((i: any) => ({ name: String(i.name ?? ""), quantity: Number(i.quantity) || 1 }))),
        ship: orderShipState(String(o.status ?? "")),
      })),
      inbox.map((o) => ({
        id: `mp-${o.id}`, code: o.code, at: o.at, amount: o.amount, customer: null, channel: o.channel, marketplace: true,
        item: itemLabel((Array.isArray(o.items) ? o.items : []).map((i: any) => ({ name: String(i?.item?.title ?? "Item"), quantity: Number(i?.quantity) || 1 }))),
        ship: marketplaceShipState(o.tags),
      })),
    );
    const bbosOpen = pending[0] ?? { open: 0, late: 0 };
    return {
      generatedAt: now.toISOString(),
      ...sales,
      // Expedição: pedidos do BBOS em aberto + os de marketplace de hoje ainda não entregues.
      shipping: {
        toShip: Number(bbosOpen.open) + inbox.filter((o) => marketplaceShipState(o.tags) === "TO_SHIP").length,
        late: Number(bbosOpen.late),
        // Só os pedidos do BBOS (os que aparecem na tela Pedidos).
        bbos: Number(bbosOpen.open),
      },
      marketplaceMonth: {
        amount: inboxMonth.reduce((sum, row) => sum + Number(row.amount), 0),
        orders: inboxMonth.reduce((sum, row) => sum + Number(row.orders), 0),
        byChannel: inboxMonth.map((row) => ({ channel: row.channel, amount: Number(row.amount), orders: Number(row.orders) })),
      },
    };
  }

  /**
   * Vendas por grupo (Signa, Distribuidores, White Label, Pontos de consumo,
   * Mercado Livre, Loja online) dia a dia nas últimas 8 semanas, para o gráfico
   * da Central. Só a liderança vê.
   */
  @Get("sales-groups")
  @Header("Cache-Control", "private, no-store")
  async salesGroups(@Req() req: Request) {
    const actor = await this.actor(req);
    if (!["ADMIN", "EXECUTIVE"].includes(String(actor.role))) throw new ForbiddenException("Só a liderança vê as vendas por grupo.");
    const now = new Date();
    const local = new Date(now.getTime() - 3 * 3_600_000);
    // Segunda-feira de 7 semanas atrás (8 semanas contando a atual), meia-noite em São Paulo.
    const dow = (local.getUTCDay() + 6) % 7;
    const since = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow - 49, 3, 0, 0));
    // Também o mês passado inteiro, para comparar no mesmo período (1 até o dia de hoje).
    const previousStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1, 3, 0, 0));
    // E o ano inteiro e os 3 últimos meses, para o mês a mês e as metas do ano.
    const yearStart = new Date(Date.UTC(local.getUTCFullYear(), 0, 1, 3, 0, 0));
    const threeMonths = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 2, 1, 3, 0, 0));
    const queryFrom = new Date(Math.min(previousStart.getTime(), since.getTime(), yearStart.getTime(), threeMonths.getTime()));
    const day = (column: string) => `to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')`;
    const rows = await this.database.$queryRawUnsafe<Array<{ day: string; segment: string | null; partnerB2B: boolean; webStore: boolean; marketplace: boolean; revenue: number; orders: number }>>(
      `SELECT ${day('o."orderedAt"')} AS day,c.segment,
              (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                        WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
               OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS "partnerB2B",
              (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS "webStore", false AS marketplace,
              SUM(o."totalAmount")::float AS revenue,COUNT(*)::int AS orders
         FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
        WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
        GROUP BY 1,2,3,4
       UNION ALL
       SELECT ${day('COALESCE(moi."orderedAt",moi."firstSeenAt")')},NULL,false,false,true,SUM(COALESCE(moi."grossAmount",0))::float,COUNT(*)::int
         FROM "MarketplaceOrderInbox" moi
        WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
          AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
          AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2
        GROUP BY 1`,
      actor.companyId, queryFrom,
    );
    const roast = await this.database.$queryRawUnsafe<Array<{ key: string; kg: number; green: number; batches: number }>>(
      `SELECT to_char((b."completedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS key,
              COALESCE(SUM(b."roastedOutputKg"),0)::float AS kg,COALESCE(SUM(b."greenInputKg"),0)::float AS green,COUNT(*)::int AS batches
         FROM "ProductionBatch" b WHERE b."companyId"=$1 AND b."completedAt">=$2 GROUP BY 1 ORDER BY 1`,
      actor.companyId, queryFrom,
    ).catch(() => []);
    // Volume vendido (kg de café) por mês do ano: BBOS pelo peso da embalagem; Mercado Livre pelo título do anúncio.
    const [kgRows, mlItems] = await Promise.all([
      this.database.$queryRawUnsafe<Array<{ key: string; kg: number; unknown: number }>>(
        `SELECT to_char((o."orderedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS key,
                COALESCE(SUM(COALESCE(v."netWeightGrams",0)*i.quantity/1000.0),0)::float AS kg,
                COUNT(*) FILTER (WHERE COALESCE(v."netWeightGrams",0)=0)::int AS unknown
           FROM "SalesOrderItem" i JOIN "SalesOrder" o ON o.id=i."salesOrderId" JOIN "Customer" c ON c.id=o."customerId"
           LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY 1`,
        actor.companyId, yearStart,
      ).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ key: string; title: string | null; quantity: number }>>(
        `SELECT to_char((COALESCE(moi."orderedAt",moi."firstSeenAt") AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS key,
                oi->'item'->>'title' AS title,COALESCE((oi->>'quantity')::numeric,1)::float AS quantity
           FROM "MarketplaceOrderInbox" moi,
                jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) oi
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2`,
        actor.companyId, yearStart,
      ).catch(() => []),
    ]);
    const volume = new Map<string, { kg: number; marketplaceKg: number; unknownItems: number }>();
    for (const r of kgRows) volume.set(r.key, { kg: r.kg, marketplaceKg: 0, unknownItems: r.unknown });
    for (const r of mlItems) {
      const cur = volume.get(r.key) ?? { kg: 0, marketplaceKg: 0, unknownItems: 0 };
      const kg = titleKg(r.title, r.quantity);
      volume.set(r.key, { kg: cur.kg + kg, marketplaceKg: cur.marketplaceKg + kg, unknownItems: cur.unknownItems + (kg ? 0 : 1) });
    }
    const round1 = (n: number) => Math.round(n * 10) / 10;
    const volumeMonths = [...volume.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => ({ key, kg: round1(v.kg), marketplaceKg: round1(v.marketplaceKg), unknownItems: v.unknownItems }));
    const month = saoPauloMonth(now).key;
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const prevSameEnd = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, Math.min(local.getUTCDate(), new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 0)).getUTCDate()) + 1, 3, 0, 0));
    // Pedidos grandes do mês (não se repetem todo dia): a previsão do mês soma uma vez só.
    // Café torrado no mesmo período do mês passado (1 até o dia de hoje), para comparar igual com igual.
    const [largeRows, roastSameRows, prevLargeRows] = await Promise.all([
      this.database.$queryRawUnsafe<Array<{ count: number; total: number; kg: number }>>(
        `SELECT COUNT(*)::int AS count,COALESCE(SUM(o."totalAmount"),0)::float AS total,
                COALESCE(SUM((SELECT SUM(COALESCE(v."netWeightGrams",0)*i.quantity/1000.0) FROM "SalesOrderItem" i
                               LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId" WHERE i."salesOrderId"=o.id)),0)::float AS kg
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."totalAmount">=$3 AND ${NOT_INTERNAL}`,
        actor.companyId, saoPauloMonth(now).start, LARGE_ORDER_BRL,
      ).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ kg: number; batches: number }>>(
        `SELECT COALESCE(SUM(b."roastedOutputKg"),0)::float AS kg,COUNT(*)::int AS batches
           FROM "ProductionBatch" b WHERE b."companyId"=$1 AND b."completedAt">=$2 AND b."completedAt"<$3`,
        actor.companyId, previousStart, prevSameEnd,
      ).catch(() => []),
      // Pedidos grandes no mesmo período do mês passado: para comparar "sem os grandes" igual com igual.
      this.database.$queryRawUnsafe<Array<{ count: number; total: number }>>(
        `SELECT COUNT(*)::int AS count,COALESCE(SUM(o."totalAmount"),0)::float AS total
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."orderedAt"<$3 AND o."totalAmount">=$4 AND ${NOT_INTERNAL}`,
        actor.companyId, previousStart, prevSameEnd, LARGE_ORDER_BRL,
      ).catch(() => []),
    ]);
    const todayIso = iso(local);
    const prevKey = iso(previousStart).slice(0, 7);
    const prevDays = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 0)).getUTCDate();
    const prevUntil = `${prevKey}-${String(Math.min(local.getUTCDate(), prevDays)).padStart(2, "0")}`;
    const monthRows = rows.filter((r) => r.day.startsWith(month) && r.day <= todayIso);
    const monthGroups = groupSales(monthRows);
    return {
      generatedAt: now.toISOString(),
      since: iso(since).slice(0, 10),
      groups: SALES_GROUPS,
      days: dailySalesGroups(rows.filter((r) => r.day >= iso(since).slice(0, 10))),
      month: {
        key: month,
        total: Math.round(monthGroups.reduce((sum, g) => sum + g.revenue, 0) * 100) / 100,
        orders: monthGroups.reduce((sum, g) => sum + g.orders, 0),
        previousTotal: Math.round(rows.filter((r) => r.day.startsWith(prevKey) && r.day <= prevUntil).reduce((sum, r) => sum + Number(r.revenue || 0), 0) * 100) / 100,
        groups: monthGroups.map((g) => ({ name: g.name, revenue: Math.round(g.revenue * 100) / 100, orders: g.orders })),
        volumeKg: volumeMonths.find((v) => v.key === month)?.kg ?? 0,
        volumeUnknownItems: volumeMonths.find((v) => v.key === month)?.unknownItems ?? 0,
        large: {
          threshold: LARGE_ORDER_BRL,
          count: Number(largeRows[0]?.count ?? 0),
          total: Math.round(Number(largeRows[0]?.total ?? 0) * 100) / 100,
          kg: round1(Number(largeRows[0]?.kg ?? 0)),
        },
        previousLarge: {
          count: Number(prevLargeRows[0]?.count ?? 0),
          total: Math.round(Number(prevLargeRows[0]?.total ?? 0) * 100) / 100,
        },
      },
      roastSamePeriod: { key: prevKey, until: prevUntil, kg: round1(Number(roastSameRows[0]?.kg ?? 0)), batches: Number(roastSameRows[0]?.batches ?? 0) },
      months: monthlySalesGroups(rows, iso(threeMonths).slice(0, 7), todayIso),
      year: {
        key: String(local.getUTCFullYear()),
        total: Math.round(rows.filter((r) => r.day.startsWith(String(local.getUTCFullYear())) && r.day <= todayIso).reduce((sum, r) => sum + Number(r.revenue || 0), 0) * 100) / 100,
        months: monthlySalesGroups(rows, `${local.getUTCFullYear()}-01`, todayIso).map((m) => ({ key: m.key, total: m.total })),
        volumeKg: round1(volumeMonths.reduce((sum, v) => sum + v.kg, 0)),
        volumeMonths,
      },
      roast: roast.map((r) => ({ key: r.key, kg: Math.round(Number(r.kg) * 10) / 10, green: Math.round(Number(r.green) * 10) / 10, batches: Number(r.batches) })),
    };
  }

  /**
   * Visão geral de Vendas (padrão "overview page"): o mês por grupo (da mesma
   * conta de sales-groups), maiores clientes, pedidos em aberto por situação,
   * a receber por semana e a margem. Só liderança.
   */
  @Get("sales-overview")
  @Header("Cache-Control", "private, no-store")
  async salesOverview(@Req() req: Request) {
    const actor = await this.actor(req);
    if (!["ADMIN", "EXECUTIVE"].includes(String(actor.role))) throw new ForbiddenException("Só a liderança vê a visão geral de vendas.");
    const monthStart = saoPauloMonth(new Date()).start;
    const [groups, insights, customers, open, receivables] = await Promise.all([
      this.salesGroups(req),
      this.insights(req).catch(() => null),
      this.database.$queryRawUnsafe<Array<{ id: string; name: string; segment: string | null; partnerB2B: boolean; webStore: boolean; orders: number; revenue: number }>>(
        `SELECT c.id,c.name,c.segment,
                bool_or(EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                          WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
                 OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS "partnerB2B",
                bool_or(COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS "webStore",
                COUNT(*)::int AS orders,SUM(o."totalAmount")::float AS revenue
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY c.id,c.name,c.segment ORDER BY revenue DESC LIMIT 30`,
        actor.companyId, monthStart,
      ),
      this.database.$queryRawUnsafe<Array<{ id: string; number: string; customer: string; status: string; expected: string | null; total: number }>>(
        `SELECT o.id,COALESCE(o."orderNumber",o.code) AS number,c.name AS customer,o.status::text AS status,
                to_char(o."expectedDeliveryDate",'YYYY-MM-DD') AS expected,o."totalAmount"::float AS total
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL'
            AND o.status::text IN ('CONFIRMED','RESERVED','IN_PRODUCTION','PICKING','READY_TO_SHIP')
          ORDER BY o."expectedDeliveryDate" NULLS LAST LIMIT 40`,
        actor.companyId,
      ),
      this.database.$queryRawUnsafe<Array<{ week: string; amount: number; count: number; overdue: boolean }>>(
        `SELECT to_char(date_trunc('week',"dueDate"),'YYYY-MM-DD') AS week,SUM("openAmount")::float AS amount,COUNT(*)::int AS count,
                bool_or("dueDate"::date < (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS overdue
           FROM "AccountsReceivable" WHERE "companyId"=$1 AND status::text IN ('OPEN','PARTIALLY_PAID','OVERDUE') AND "openAmount">0
          GROUP BY 1 ORDER BY 1 LIMIT 12`,
        actor.companyId,
      ),
    ]);
    return {
      ...groups,
      margin: insights?.margin ?? null,
      goal: insights?.goal ?? null,
      customers: customers.map((c) => ({ id: c.id, name: c.name, group: salesGroup(c), orders: c.orders, revenue: Math.round(c.revenue * 100) / 100 })),
      openOrders: open.map((o) => ({ ...o, total: Math.round(o.total * 100) / 100 })),
      receivables: receivables.map((r) => ({ week: r.week, amount: Math.round(r.amount * 100) / 100, count: r.count, overdue: r.overdue })),
    };
  }

  /**
   * Café verde · visão geral: estoque livre por lote, cobertura no ritmo de
   * torra, compras por situação, custo médio, parcelas a pagar e consumo por
   * mês. Liderança, indústria e financeiro.
   */
  @Get("green-overview")
  @Header("Cache-Control", "private, no-store")
  async greenOverview(@Req() req: Request) {
    const actor = await this.actor(req);
    if (!["ADMIN", "EXECUTIVE", "INDUSTRIAL", "FINANCE"].includes(String(actor.role))) throw new ForbiddenException("Visão geral de café verde disponível para liderança, indústria e financeiro.");
    const c = actor.companyId;
    const since30 = new Date(Date.now() - 30 * 86_400_000);
    const sixMonths = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 5, 1, 3));
    const [lots, purchases, installments, used30, monthly] = await Promise.all([
      this.database.$queryRawUnsafe<Array<{ id: string; code: string | null; origin: string | null; variety: string | null; status: string; current: number; reserved: number; cost: number; score: number | null; initial: number; lines: string[] | null }>>(
        `SELECT id,code,origin,variety,status::text AS status,"currentWeightKg"::float AS current,"reservedWeightKg"::float AS reserved,
                COALESCE(NULLIF("landedCost",0),"purchaseCost")::float AS cost,"qualityScore"::float AS score,
                "initialWeightKg"::float AS initial,"intendedLines"::text[] AS lines
           FROM "CoffeeLot" WHERE "companyId"=$1 AND "currentWeightKg">0 ORDER BY "receivedAt" DESC LIMIT 40`, c),
      this.database.$queryRawUnsafe<Array<{ approval: string; operational: string; acceptance: string; n: number; kg: number; value: number }>>(
        `SELECT "approvalStatus"::text AS approval,"operationalStatus"::text AS operational,"externalAcceptanceStatus"::text AS acceptance,
                COUNT(*)::int AS n,COALESCE(SUM("contractedWeightKg"),0)::float AS kg,COALESCE(SUM("totalValue"),0)::float AS value
           FROM "GreenCoffeePurchase" WHERE "companyId"=$1 GROUP BY 1,2,3`, c),
      this.database.$queryRawUnsafe<Array<{ due: string | null; amount: number; payable: boolean }>>(
        `SELECT to_char(i."dueDate",'YYYY-MM-DD') AS due,i.amount::float AS amount,(i."accountsPayableId" IS NOT NULL) AS payable
           FROM "GreenCoffeePurchaseInstallment" i JOIN "GreenCoffeePurchase" p ON p.id=i."purchaseId"
          WHERE p."companyId"=$1 AND i.status::text IN ('PLANNED','COMMITTED')
            -- Mesma regra do Financeiro: parcela com conta a pagar já está lá (e pode estar paga);
            -- vencida antes do início do caixa já foi acertada fora do extrato.
            AND i."accountsPayableId" IS NULL
            AND i."dueDate" >= COALESCE((SELECT "cashStartDate" FROM "FinanceSettings" WHERE "companyId"=$1), '1900-01-01'::date)
          ORDER BY i."dueDate" NULLS LAST LIMIT 20`, c).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ green: number }>>(
        `SELECT COALESCE(SUM("greenInputKg"),0)::float AS green FROM "ProductionBatch" WHERE "companyId"=$1 AND "completedAt">=$2`, c, since30),
      this.database.$queryRawUnsafe<Array<{ key: string; green: number; roasted: number }>>(
        `SELECT to_char(("completedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS key,
                COALESCE(SUM("greenInputKg"),0)::float AS green,COALESCE(SUM("roastedOutputKg"),0)::float AS roasted
           FROM "ProductionBatch" WHERE "companyId"=$1 AND "completedAt">=$2 GROUP BY 1 ORDER BY 1`, c, sixMonths),
    ]);
    const loss90 = await this.database.$queryRawUnsafe<Array<{ green: number; roasted: number }>>(
      `SELECT COALESCE(SUM("greenInputKg"),0)::float AS green,COALESCE(SUM("roastedOutputKg"),0)::float AS roasted
         FROM "ProductionBatch" WHERE "companyId"=$1 AND "completedAt">=NOW()-INTERVAL '90 days'`, c).catch(() => []);
    const lossPercent = weightedLoss(loss90);
    // Tela Café verde (SAP): compras em trânsito, parcelas com número da compra,
    // recebido por mês, consumo do período anterior e lotes esperando análise.
    const since60 = new Date(Date.now() - 60 * 86_400_000);
    const [openPurchases, payables, receivedMonthly, usedPrev, waitingLots] = await Promise.all([
      this.database.$queryRawUnsafe<Array<{ id: string; number: string; supplier: string; kg: number; received: number; value: number; expected: string | null; status: string }>>(
        `SELECT p.id,p."purchaseNumber" AS number,COALESCE(NULLIF(s."tradeName",''),s.name) AS supplier,p."contractedWeightKg"::float AS kg,
                COALESCE((SELECT SUM(r."netWeightKg") FROM "GreenCoffeeReceipt" r WHERE r."purchaseId"=p.id AND r.status::text='CONFIRMED'),0)::float AS received,
                p."totalValue"::float AS value,to_char(p."expectedAt",'YYYY-MM-DD') AS expected,p."operationalStatus"::text AS status
           FROM "GreenCoffeePurchase" p JOIN "Supplier" s ON s.id=p."supplierId"
          WHERE p."companyId"=$1 AND p."operationalStatus"::text IN ('AWAITING_DELIVERY','PARTIALLY_RECEIVED')
          ORDER BY p."expectedAt" NULLS LAST LIMIT 8`, c).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ due: string | null; amount: number; number: string | null; payable: boolean }>>(
        `SELECT to_char(ap."dueDate",'YYYY-MM-DD') AS due,ap."openAmount"::float AS amount,p."purchaseNumber" AS number,true AS payable
           FROM "AccountsPayable" ap JOIN "GreenCoffeePurchase" p ON p.id=ap."purchaseId"
          WHERE ap."companyId"=$1 AND ap.status::text IN ('OPEN','PARTIALLY_PAID','OVERDUE') AND ap."openAmount">0
         UNION ALL
         SELECT to_char(i."dueDate",'YYYY-MM-DD'),i.amount::float,p."purchaseNumber",false
           FROM "GreenCoffeePurchaseInstallment" i JOIN "GreenCoffeePurchase" p ON p.id=i."purchaseId"
          WHERE p."companyId"=$1 AND i.status::text IN ('PLANNED','COMMITTED') AND i."accountsPayableId" IS NULL
            AND i."dueDate" >= COALESCE((SELECT "cashStartDate" FROM "FinanceSettings" WHERE "companyId"=$1), '1900-01-01'::date)
          ORDER BY 1 NULLS LAST LIMIT 12`, c).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ key: string; kg: number }>>(
        `SELECT to_char((r."confirmedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS key,COALESCE(SUM(r."netWeightKg"),0)::float AS kg
           FROM "GreenCoffeeReceipt" r WHERE r."companyId"=$1 AND r."confirmedAt">=$2 AND r.status::text='CONFIRMED' GROUP BY 1`, c, sixMonths).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ green: number }>>(
        `SELECT COALESCE(SUM("greenInputKg"),0)::float AS green FROM "ProductionBatch" WHERE "companyId"=$1 AND "completedAt">=$2 AND "completedAt"<$3`, c, since60, since30).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ id: string; code: string | null; status: string; since: string | null }>>(
        `SELECT id,code,status::text AS status,to_char("receivedAt",'YYYY-MM-DD') AS since
           FROM "CoffeeLot" WHERE "companyId"=$1 AND "currentWeightKg">0 AND status::text IN ('RECEIVED','QUALITY_REVIEW','BLOCKED')
          ORDER BY "receivedAt" LIMIT 10`, c).catch(() => []),
    ]);
    const freeKg = lots.filter((l) => l.status === "APPROVED").reduce((s, l) => s + Math.max(0, l.current - l.reserved), 0);
    const perDay = (used30[0]?.green ?? 0) / 30;
    const kgBought = purchases.reduce((s, p) => s + p.kg, 0);
    const valueBought = purchases.reduce((s, p) => s + p.value, 0);
    return {
      freeKg: Math.round(freeKg * 10) / 10,
      coverageDays: perDay > 0 ? Math.round(freeKg / perDay) : null,
      used30: Math.round((used30[0]?.green ?? 0) * 10) / 10,
      avgPricePerKg: kgBought > 0 ? Math.round((valueBought / kgBought) * 100) / 100 : null,
      lots,
      lossPercent,
      lineCosts: lineCosts(lots, lossPercent),
      purchases,
      installments,
      monthly,
      openPurchases,
      payables,
      receivedMonthly,
      usedPrev30: Math.round((usedPrev[0]?.green ?? 0) * 10) / 10,
      waitingLots,
    };
  }

  /**
   * Torra · visão geral: kg torrados por dia (30 dias), perda ponderada,
   * ordens por situação, ordens atrasadas, torradas esperando empacotar,
   * produção do mês por produto e custo do café verde por kg torrado.
   */
  @Get("roast-overview")
  @Header("Cache-Control", "private, no-store")
  async roastOverview(@Req() req: Request) {
    const actor = await this.actor(req);
    if (!["ADMIN", "EXECUTIVE", "INDUSTRIAL"].includes(String(actor.role))) throw new ForbiddenException("Visão geral da torra disponível para liderança e indústria.");
    const c = actor.companyId;
    const now = new Date();
    const local = new Date(now.getTime() - 3 * 3_600_000);
    const today = local.toISOString().slice(0, 10);
    const from = new Date(local.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
    const since = new Date(`${from}T03:00:00Z`);
    const monthStart = saoPauloMonth(now).start;
    const day = (column: string) => `to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')`;
    const [batches, statuses, late, waiting, products, greenCost, machines] = await Promise.all([
      this.database.$queryRawUnsafe<Array<{ day: string; green: number; roasted: number; batches: number }>>(
        `SELECT ${day('"completedAt"')} AS day,COALESCE(SUM("greenInputKg"),0)::float AS green,COALESCE(SUM("roastedOutputKg"),0)::float AS roasted,COUNT(*)::int AS batches
           FROM "ProductionBatch" WHERE "companyId"=$1 AND "completedAt">=$2 GROUP BY 1`, c, since),
      this.database.$queryRawUnsafe<Array<{ status: string; n: number; kg: number }>>(
        `SELECT status::text AS status,COUNT(*)::int AS n,COALESCE(SUM(COALESCE("actualOutputKg","plannedWeightKg")),0)::float AS kg
           FROM "ProductionOrder" WHERE "companyId"=$1 AND status::text NOT IN ('CANCELLED') AND ("completedAt" IS NULL OR "completedAt">=$2) GROUP BY 1`, c, monthStart),
      this.database.$queryRawUnsafe<Array<{ id: string; code: string; product: string; kg: number; planned: string | null }>>(
        `SELECT id,code,"productName" AS product,"plannedWeightKg"::float AS kg,to_char("plannedAt",'YYYY-MM-DD') AS planned
           FROM "ProductionOrder" WHERE "companyId"=$1 AND status::text IN ('PLANNED','RESERVED','IN_PROGRESS','BLOCKED')
            AND "plannedAt" IS NOT NULL AND "plannedAt"::date < $2::date ORDER BY "plannedAt" LIMIT 12`, c, today),
      this.database.$queryRawUnsafe<Array<{ id: string; code: string; product: string; kg: number; since: string | null }>>(
        `SELECT id,code,"productName" AS product,COALESCE("actualOutputKg","plannedWeightKg")::float AS kg,to_char(COALESCE("completedAt","updatedAt"),'YYYY-MM-DD') AS since
           FROM "ProductionOrder" WHERE "companyId"=$1 AND status::text IN ('ROASTED','PACKAGING') ORDER BY COALESCE("completedAt","updatedAt") LIMIT 20`, c),
      this.database.$queryRawUnsafe<Array<{ product: string; kg: number; orders: number }>>(
        `SELECT "productName" AS product,COALESCE(SUM(COALESCE("actualOutputKg",0)),0)::float AS kg,COUNT(*)::int AS orders
           FROM "ProductionOrder" WHERE "companyId"=$1 AND status::text IN ('ROASTED','PACKAGING','COMPLETED') AND COALESCE("completedAt","updatedAt")>=$2
          GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, c, monthStart),
      this.database.$queryRawUnsafe<Array<{ perKg: number | null }>>(
        `SELECT (SUM(COALESCE(NULLIF("landedCost",0),"purchaseCost"))/NULLIF(SUM("initialWeightKg"),0))::float AS "perKg"
           FROM "CoffeeLot" WHERE "companyId"=$1 AND "currentWeightKg">0 AND COALESCE(NULLIF("landedCost",0),"purchaseCost")>0`, c),
      this.database.$queryRawUnsafe<Array<{ machine: string | null; green: number; roasted: number; batches: number }>>(
        `SELECT machine,COALESCE(SUM("greenInputKg"),0)::float AS green,COALESCE(SUM("roastedOutputKg"),0)::float AS roasted,COUNT(*)::int AS batches
           FROM "ProductionBatch" WHERE "companyId"=$1 AND "completedAt">=$2 GROUP BY 1 ORDER BY 4 DESC`, c, since),
    ]);
    const loss = weightedLoss(batches);
    const greenPerKg = greenCost[0]?.perKg ? Math.round(greenCost[0].perKg * 100) / 100 : null;
    const monthKey = saoPauloMonth(now).key;
    return {
      generatedAt: now.toISOString(),
      days: dailySeries(batches, from, today, (r) => r.roasted),
      monthKg: Math.round(batches.filter((b) => b.day.startsWith(monthKey)).reduce((s, b) => s + b.roasted, 0) * 10) / 10,
      batches30: batches.reduce((s, b) => s + b.batches, 0),
      lossPercent: loss,
      greenCostPerKg: greenPerKg,
      roastedCostPerKg: roastedCostPerKg(greenPerKg, loss),
      statuses,
      late,
      waiting,
      products,
      machines: machines.map((m) => ({ machine: m.machine ?? "Sem máquina", batches: m.batches, roasted: Math.round(m.roasted * 10) / 10, lossPercent: weightedLoss([m]) })),
    };
  }

  /**
   * Vendas online · visão geral: Mercado Livre e loja do site. Vendas por dia
   * (30 dias), totais do mês por canal, produtos mais vendidos e a fila de envio.
   */
  @Get("online-overview")
  @Header("Cache-Control", "private, no-store")
  async onlineOverview(@Req() req: Request) {
    const actor = await this.actor(req);
    if (!["ADMIN", "EXECUTIVE", "SALES", "INDUSTRIAL"].includes(String(actor.role))) throw new ForbiddenException("Vendas online disponível para liderança, vendas e expedição.");
    const c = actor.companyId;
    const now = new Date();
    const local = new Date(now.getTime() - 3 * 3_600_000);
    const today = local.toISOString().slice(0, 10);
    const from = new Date(local.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
    const since = new Date(`${from}T03:00:00Z`);
    const monthKey = saoPauloMonth(now).key;
    const day = (column: string) => `to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')`;
    const [ml, web, webItems] = await Promise.all([
      this.database.$queryRawUnsafe<Array<{ id: string; number: string; at: string; day: string; tags: unknown; status: string | null; gross: number; fee: number; city: string | null; items: unknown }>>(
        `SELECT moi.id,moi."externalOrderId" AS number,COALESCE(moi."orderedAt",moi."firstSeenAt") AS at,${day('COALESCE(moi."orderedAt",moi."firstSeenAt")')} AS day,
                moi.payload->'tags' AS tags,moi."externalStatus" AS status,COALESCE(moi."grossAmount",0)::float AS gross,COALESCE(moi."feeAmount",0)::float AS fee,
                d.city,moi.payload->'order_items' AS items
           FROM "MarketplaceOrderInbox" moi LEFT JOIN "MarketplaceOrderDestination" d ON d."inboxId"=moi.id
          WHERE moi."companyId"=$1 AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2 ORDER BY 3 DESC LIMIT 600`, c, since).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ id: string; number: string; at: string; day: string; status: string; amount: number; city: string | null; item: string | null }>>(
        `SELECT o.id,o."orderNumber" AS number,o."orderedAt" AS at,${day('o."orderedAt"')} AS day,o.status::text AS status,o."totalAmount"::float AS amount,cu.city,
                (SELECT ROUND(i.quantity)::int||'× '||i."productName" FROM "SalesOrderItem" i WHERE i."salesOrderId"=o.id ORDER BY i."totalAmount" DESC LIMIT 1) AS item
           FROM "SalesOrder" o JOIN "Customer" cu ON cu.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderNumber" LIKE 'WEB-%' AND (o."orderedAt">=$2 OR o.status::text NOT IN ('DELIVERED','CANCELLED'))
          ORDER BY o."orderedAt" DESC LIMIT 300`, c, since).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ name: string; units: number }>>(
        `SELECT i."productName" AS name,SUM(i.quantity)::float AS units
           FROM "SalesOrderItem" i JOIN "SalesOrder" o ON o.id=i."salesOrderId"
          WHERE o."companyId"=$1 AND o."orderNumber" LIKE 'WEB-%' AND o.status::text<>'CANCELLED' AND o."orderedAt">=$2 GROUP BY 1`, c, since).catch(() => []),
    ]);
    // Todas as vendas por canal: mês até hoje contra o mesmo período do mês anterior.
    const prevStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1, 3, 0, 0));
    const prevKey = prevStart.toISOString().slice(0, 7);
    const prevDays = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 0)).getUTCDate();
    const prevUntil = `${prevKey}-${String(Math.min(local.getUTCDate(), prevDays)).padStart(2, "0")}`;
    const panelFrom = new Date(Math.min(prevStart.getTime(), since.getTime()));
    const [orderSales, inboxSales, contracts, integrations] = await Promise.all([
      this.database.$queryRawUnsafe<Array<{ day: string; amount: number; platform: string | null; web: boolean; partner: boolean; seller: string | null }>>(
        `SELECT ${day('o."orderedAt"')} AS day,o."totalAmount"::float AS amount,ch."platformCode"::text AS platform,
                (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS web,
                (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                          WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
                 OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS partner,
                (SELECT su.name FROM "StorefrontPartnerCustomer" sl JOIN "User" su ON su."storefrontPartnerId"=sl."partnerId"
                  WHERE sl."customerId"=o."customerId" AND su.role::text='SALES' ORDER BY su.name LIMIT 1) AS seller
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId" LEFT JOIN "SalesChannel" ch ON ch.id=o."salesChannelId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}`, c, panelFrom).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ day: string; amount: number; provider: string }>>(
        `SELECT ${day('COALESCE(moi."orderedAt",moi."firstSeenAt")')} AS day,COALESCE(moi."grossAmount",0)::float AS amount,moi.provider::text AS provider
           FROM "MarketplaceOrderInbox" moi
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')`, c, panelFrom).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ id: string; code: string | null; product: string | null; status: string; quantityKg: number; unitPrice: number; priceUnit: string; currency: string | null; buyer: string | null; createdAt: string }>>(
        `SELECT ec.id,ec.code,ec.product,ec.status::text AS status,ec."quantityKg"::float AS "quantityKg",ec."unitPrice"::float AS "unitPrice",ec."priceUnit"::text AS "priceUnit",
                ec.currency::text AS currency,b.name AS buyer,to_char(ec."createdAt",'YYYY-MM-DD') AS "createdAt"
           FROM "ExportContract" ec LEFT JOIN "ExportBuyer" b ON b.id=ec."buyerId"
          WHERE ec."companyId"=$1 AND ec.status::text<>'CANCELLED' ORDER BY ec."createdAt" DESC LIMIT 20`, c).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ provider: string; status: string }>>(
        `SELECT provider::text AS provider,status::text AS status FROM "ExternalIntegration" WHERE "companyId"=$1`, c).catch(() => []),
    ]);
    const panel = channelPanel([
      ...orderSales.map((o) => ({ channel: orderChannel(o), day: o.day, amount: o.amount, seller: o.seller })),
      ...inboxSales.map((o) => ({ channel: (o.provider === "AMAZON" ? "amazon" : "mercadoLivre") as "amazon" | "mercadoLivre", day: o.day, amount: o.amount, seller: null })),
    ], { today, monthKey, prevKey, prevUntil });
    const connected = (provider: string) => integrations.some((i) => i.provider === provider && i.status === "CONNECTED");
    const cancelled = (s: string | null) => ["cancelled", "canceled", "cancelado"].includes(String(s ?? "").toLowerCase());
    const mlOk = ml.filter((o) => !cancelled(o.status));
    const webOk = web.filter((o) => o.status !== "CANCELLED" && o.day >= from);
    const firstItem = (items: unknown) => {
      const list = Array.isArray(items) ? items : [];
      const it = list[0] as { item?: { title?: string }; quantity?: number } | undefined;
      return { title: it?.item?.title ?? null, quantity: Number(it?.quantity ?? 1) };
    };
    const units = new Map<string, number>();
    for (const o of mlOk) for (const it of (Array.isArray(o.items) ? o.items : []) as Array<{ item?: { title?: string }; quantity?: number }>) {
      const key = shortItem(it.item?.title ?? null, 1).replace(/^1× /, "");
      units.set(key, (units.get(key) ?? 0) + Number(it.quantity ?? 1));
    }
    for (const r of webItems) units.set(r.name, (units.get(r.name) ?? 0) + r.units);
    const month = <T extends { day: string }>(rows: T[]) => rows.filter((r) => r.day.startsWith(monthKey));
    return {
      generatedAt: now.toISOString(),
      days: dailySeries([...mlOk.map((o) => ({ day: o.day, v: o.gross })), ...webOk.map((o) => ({ day: o.day, v: o.amount }))], from, today, (r) => r.v),
      ordersByDay: dailySeries([...mlOk, ...webOk].map((o) => ({ day: o.day })), from, today, () => 1),
      month: {
        key: monthKey,
        mercadoLivre: { orders: month(mlOk).length, gross: Math.round(month(mlOk).reduce((s, o) => s + o.gross, 0) * 100) / 100, fees: Math.round(month(mlOk).reduce((s, o) => s + o.fee, 0) * 100) / 100 },
        site: { orders: month(webOk).length, gross: Math.round(month(webOk).reduce((s, o) => s + o.amount, 0) * 100) / 100 },
        cancelled: month(ml.filter((o) => cancelled(o.status))).length + month(web.filter((o) => o.status === "CANCELLED")).length,
      },
      cities: [...[...mlOk, ...webOk].reduce((m, o) => (o.city ? m.set(o.city, (m.get(o.city) ?? 0) + 1) : m), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([city, orders]) => ({ city, orders })),
      products: [...units].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, u]) => ({ name, units: u })),
      panel: { ...panel, connected: { mercadoLivre: connected("MERCADO_LIVRE"), amazon: connected("AMAZON") } },
      exports: contracts,
      queue: shipQueue(
        ml.map((o) => ({ id: o.id, number: o.number, at: new Date(o.at).toISOString(), tags: o.tags, status: o.status, ...firstItem(o.items), gross: o.gross, city: o.city })),
        web.map((o) => ({ id: o.id, number: o.number, at: new Date(o.at).toISOString(), status: o.status, item: o.item, amount: o.amount, city: o.city })),
        now,
      ),
    };
  }

  /**
   * Pedidos de marketplace (ex.: Mercado Livre) de hoje, 7 dias ou do mês, para
   * a página aberta pelo card "Vendas de hoje". Mostra o que foi vendido, a
   * cidade de entrega e a situação; não expõe dados pessoais do comprador.
   */
  @Get("marketplace-orders")
  @Header("Cache-Control", "private, no-store")
  async marketplaceOrders(@Req() req: Request, @Query("period") period?: string, @Query("channel") channel?: string) {
    const { companyId } = await this.actor(req);
    const now = new Date();
    const local = new Date(now.getTime() - 3 * 3_600_000);
    const today = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 3, 0, 0));
    const key = period === "7d" || period === "month" ? period : "today";
    const since = key === "today" ? today : key === "7d" ? new Date(today.getTime() - 6 * 86_400_000) : saoPauloMonth(now).start;
    const rows = await this.database.$queryRawUnsafe<any[]>(
      `SELECT moi.id,moi."externalOrderId",moi."externalStatus",COALESCE(moi."orderedAt",moi."firstSeenAt") AS "orderedAt",
              COALESCE(moi."grossAmount",0)::float AS gross,COALESCE(NULLIF(moi."feeAmount",0),(SELECT SUM(COALESCE((oi->>'sale_fee')::numeric,0)*COALESCE((oi->>'quantity')::numeric,1)) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) oi),0)::float AS fee,
              COALESCE(moi."freightAmount",0)::float AS freight,moi."importStatus",moi."salesOrderId",
              ch.name AS channel,ch."platformCode" AS platform,d.city,d.state,
              moi.payload->'order_items' AS items
         FROM "MarketplaceOrderInbox" moi
         JOIN "SalesChannel" ch ON ch.id=moi."salesChannelId"
         LEFT JOIN "MarketplaceOrderDestination" d ON d."inboxId"=moi.id
        WHERE moi."companyId"=$1 AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2
          AND ($3::text IS NULL OR ch.name=$3)
        ORDER BY 4 DESC LIMIT 500`,
      companyId, since, channel?.trim() || null,
    ).catch(() => []);
    const channels = await this.database.$queryRawUnsafe<any[]>(
      `SELECT DISTINCT ch.name FROM "MarketplaceOrderInbox" moi JOIN "SalesChannel" ch ON ch.id=moi."salesChannelId"
        WHERE moi."companyId"=$1 ORDER BY 1`,
      companyId,
    ).catch(() => []);
    return {
      period: key,
      since: since.toISOString(),
      channels: channels.map((row) => row.name as string),
      ...marketplaceOrderList(rows),
    };
  }

  @Put("goal")
  async saveGoal(@Body() body: { month?: string; salesTarget?: number | string | null; volumeTargetKg?: number | string | null }, @Req() req: Request) {
    const actor = await this.actor(req);
    let update;
    try {
      update = validateGoalUpdate(body ?? {});
    } catch (error) {
      badRequest(error);
    }
    const current = (await this.database.$queryRawUnsafe<Array<{ salesTarget: number | null; volumeTargetKg: number | null }>>(
      `SELECT "salesTarget"::float AS "salesTarget","volumeTargetKg"::float AS "volumeTargetKg" FROM "CommandCenterGoal" WHERE "companyId"=$1 AND month=$2`,
      actor.companyId, update.month,
    ))[0];
    const salesTarget = update.salesTarget === undefined ? current?.salesTarget ?? null : update.salesTarget;
    const volumeTargetKg = update.volumeTargetKg === undefined ? current?.volumeTargetKg ?? null : update.volumeTargetKg;
    if (salesTarget === null && volumeTargetKg === null) {
      await this.database.$executeRawUnsafe(`DELETE FROM "CommandCenterGoal" WHERE "companyId"=$1 AND month=$2`, actor.companyId, update.month);
    } else {
      await this.database.$executeRawUnsafe(
        `INSERT INTO "CommandCenterGoal" ("companyId",month,"salesTarget","volumeTargetKg","updatedByName","updatedAt")
         VALUES ($1,$2,$3::numeric,$4::numeric,$5,NOW())
         ON CONFLICT ("companyId",month) DO UPDATE SET "salesTarget"=EXCLUDED."salesTarget","volumeTargetKg"=EXCLUDED."volumeTargetKg","updatedByName"=EXCLUDED."updatedByName","updatedAt"=NOW()`,
        actor.companyId, update.month, salesTarget === null ? null : salesTarget.toFixed(2), volumeTargetKg === null ? null : volumeTargetKg.toFixed(1), String(actor.name ?? "").slice(0, 120),
      );
    }
    return { month: update.month, salesTarget, volumeTargetKg };
  }

  @Post("tasks/snooze")
  async snooze(@Body() body: { taskKey?: string; action?: string }, @Req() req: Request) {
    const actor = await this.actor(req);
    let taskKey: string;
    let until: Date;
    try {
      taskKey = validateTaskKey(body.taskKey);
      until = snoozeUntil(String(body.action ?? ""));
    } catch (error) {
      badRequest(error);
    }
    await this.database.$executeRawUnsafe(
      `INSERT INTO "CommandCenterTaskSnooze" ("companyId","taskKey",action,until,"createdByName")
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT ("companyId","taskKey") DO UPDATE SET action=EXCLUDED.action,until=EXCLUDED.until,"createdByName"=EXCLUDED."createdByName","createdAt"=NOW()`,
      actor.companyId, taskKey, String(body.action), until, String(actor.name ?? "").slice(0, 120),
    );
    return { taskKey, action: body.action, until };
  }

  @Delete("tasks/snooze/:taskKey")
  async unsnooze(@Param("taskKey") taskKey: string, @Req() req: Request) {
    const actor = await this.actor(req);
    await this.database.$executeRawUnsafe(
      `DELETE FROM "CommandCenterTaskSnooze" WHERE "companyId"=$1 AND "taskKey"=$2`,
      actor.companyId, taskKey,
    );
    return { taskKey, restored: true };
  }
}
