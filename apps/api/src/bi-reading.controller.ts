import { BadRequestException, Body, Controller, Get, Header, NotFoundException, Post, Put, Query, Req, UnauthorizedException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { computePlan, currentMonthRemaining, sanitizeAssumptions, seasonalityFromHistory } from "@bbos/shared";
import { prisma } from "@bbos/database";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { loadMarginWindow } from "./margin-data";
import { distributeAnnual, planProgress, validatePlanMonth, yearMonths } from "./annual-plan";
import { groupSales, salesGroup } from "./sales-group";
import { applyFilters, facets, monthBottleneck, planActualForecast, priceVolumeMix, unitEconomics, type Filters, type GroupSales, type SaleFact } from "./bi-performance";
import { monthlyFixedCosts } from "./fixed-costs";
import { planningFiscalBasis } from "./planning-fiscal-basis";
import { titleKg } from "./command-center-insights";
import { shortItem } from "./performance-overview";
import { customerInsights, itemPackagingCost, marginBreakdown, type CoffeeCost } from "./business-intelligence";
import { loadCostContext, loadCustomerOrders, loadSaleItems, NOT_INTERNAL, type DatedSaleItemRow } from "./bi-data";
import {
  abcCurve,
  buildActions,
  cityKey,
  cityLabel,
  forecast,
  greenCoverage,
  marginWhatIf,
  productMatrix,
  profitBridge,
  resultTree,
  swot,
  threeSentences,
  windowMetrics,
} from "./bi-reading";

/** Pedido a partir deste valor é "pedido grande" na previsão do mês (o mesmo da Central). */
const LARGE_ORDER_BRL = 5000;

const DAY = 86_400_000;
const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const ACTION_STATUSES = ["TODO", "DOING", "DONE", "DISMISSED"] as const;

function monthKey(date: Date) {
  const local = new Date(date.getTime() - 3 * 3_600_000);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`;
}

function nextMonthKey(date: Date) {
  const local = new Date(date.getTime() - 3 * 3_600_000);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  return m === 11 ? `${y + 1}-01` : `${y}-${String(m + 2).padStart(2, "0")}`;
}

function windowOf(items: DatedSaleItemRow[], firstAt: Map<string, number>, from: Date, to: Date, costs: Map<string, CoffeeCost>, packagingPerUnit: number) {
  const inside = items.filter((i) => {
    const t = new Date(i.orderedAt).getTime();
    return t >= from.getTime() && t < to.getTime();
  });
  const margin = marginBreakdown(inside, costs, packagingPerUnit);
  const orders = new Map<string, { customerId: string; revenue: number }>();
  for (const i of inside) {
    const o = orders.get(i.orderId) ?? { customerId: i.customerId, revenue: 0 };
    o.revenue += i.revenue;
    orders.set(i.orderId, o);
  }
  const clients = new Set([...orders.values()].map((o) => o.customerId));
  const isNew = (id: string) => {
    const first = firstAt.get(id);
    return first !== undefined && first >= from.getTime() && first < to.getTime();
  };
  const newClients = [...clients].filter(isNew);
  const newClientsRevenue = [...orders.values()].filter((o) => isNew(o.customerId)).reduce((s, o) => s + o.revenue, 0);
  const costedRevenue = inside.filter((i) => i.coffeeId && costs.get(i.coffeeId)?.costPerRoastedKg && i.kg > 0).reduce((s, i) => s + i.revenue, 0);
  return {
    margin,
    window: {
      revenue: inside.reduce((s, i) => s + i.revenue, 0),
      orders: orders.size,
      clients: clients.size,
      newClients: newClients.length,
      newClientsRevenue,
      kg: inside.reduce((s, i) => s + i.kg, 0),
      units: inside.reduce((s, i) => s + i.units, 0),
      cost: margin.total.cost,
      costedRevenue,
    },
  };
}

/**
 * Leitura (BI) e painéis de Vendas, Caixa e Operação. Só leitura, exceto o
 * status das ações do plano. Compara os últimos 30 dias com os 30 anteriores.
 */
@Controller("bi")
export class BiReadingController {
  private readonly database = prisma;

  constructor(private readonly auth: AuthService) {}

  private async actor(req: Request) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  /** Receita e kg por mês (pedidos sem contas internas + Mercado Livre ainda não importado), horário de Brasília. */
  private async monthlySales(companyId: string, from: Date, until: Date) {
    const db = this.database;
    const month = (col: string) => `to_char((${col} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM')`;
    const [orders, kgRows, ml] = await Promise.all([
      db.$queryRawUnsafe<Array<{ month: string; revenue: number; orders: number }>>(
        `SELECT ${month('o."orderedAt"')} AS month,SUM(o."totalAmount")::float AS revenue,COUNT(*)::int AS orders
           FROM "SalesOrder" o WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."orderedAt"<$3 AND ${NOT_INTERNAL} GROUP BY 1`, companyId, from, until),
      db.$queryRawUnsafe<Array<{ month: string; kg: number }>>(
        `SELECT ${month('o."orderedAt"')} AS month,SUM(i.quantity*COALESCE(v."netWeightGrams",0)/1000.0)::float AS kg
           FROM "SalesOrderItem" i JOIN "SalesOrder" o ON o.id=i."salesOrderId" LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."orderedAt"<$3 AND ${NOT_INTERNAL} GROUP BY 1`, companyId, from, until),
      db.$queryRawUnsafe<Array<{ month: string; title: string | null; quantity: number; gross: number; first: boolean }>>(
        `SELECT ${month('COALESCE(moi."orderedAt",moi."firstSeenAt")')} AS month,oi->'item'->>'title' AS title,
                COALESCE((oi->>'quantity')::numeric,1)::float AS quantity,COALESCE(moi."grossAmount",0)::float AS gross,(ordinality=1) AS first
           FROM "MarketplaceOrderInbox" moi,
                jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) WITH ORDINALITY AS t(oi,ordinality)
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2 AND COALESCE(moi."orderedAt",moi."firstSeenAt")<$3`, companyId, from, until).catch(() => []),
    ]);
    const out = new Map<string, { revenue: number; kg: number; orders: number }>();
    const at = (m: string) => out.get(m) ?? out.set(m, { revenue: 0, kg: 0, orders: 0 }).get(m)!;
    for (const r of orders) { const x = at(r.month); x.revenue += r.revenue; x.orders += r.orders; }
    for (const r of kgRows) at(r.month).kg += r.kg;
    for (const r of ml) { const x = at(r.month); if (r.first) { x.revenue += r.gross; x.orders += 1; } x.kg += titleKg(r.title, r.quantity); }
    return out;
  }

  /**
   * Plano anual: metas mês a mês (José e Suzi editam), executado das vendas,
   * o mesmo mês do ano anterior, e os números reais para o teste de estresse
   * (margem com todos os custos variáveis, preço por kg, ticket, despesas fixas)
   * e a leitura por linha de onde dá para crescer com mais margem.
   */
  @Get("plan")
  @Header("Cache-Control", "private, no-store")
  async plan(@Query("year") yearParam: string | undefined, @Req() req: Request) {
    const { companyId } = await this.actor(req);
    const now = new Date();
    const current = new Date(now.getTime() - 3 * 3_600_000);
    const currentMonth = `${current.getUTCFullYear()}-${String(current.getUTCMonth() + 1).padStart(2, "0")}`;
    const year = Number(yearParam) >= 2024 && Number(yearParam) <= 2100 ? Number(yearParam) : current.getUTCFullYear() + (current.getUTCMonth() >= 9 ? 1 : 0);
    const months = yearMonths(year);
    const utc = (y: number, m: number) => new Date(Date.UTC(y, m, 1, 3));
    const db = this.database;
    const day = 86_400_000;
    const since90 = new Date(now.getTime() - 90 * day);
    const [goals, sales, previous, margin, fixedRows, items, itemsPrev] = await Promise.all([
      db.$queryRawUnsafe<Array<{ month: string; salesTarget: number | null; volumeTargetKg: number | null; strategy: string | null; updatedByName: string | null; baselineSalesTarget: number | null; baselineVolumeTargetKg: number | null; baselineLockedAt: Date | null; baselineLockedBy: string | null }>>(
        `SELECT month,"salesTarget"::float AS "salesTarget","volumeTargetKg"::float AS "volumeTargetKg",strategy,"updatedByName",
                "baselineSalesTarget"::float AS "baselineSalesTarget","baselineVolumeTargetKg"::float AS "baselineVolumeTargetKg",
                "baselineLockedAt","baselineLockedBy"
           FROM "CommandCenterGoal" WHERE "companyId"=$1 AND month LIKE $2`, companyId, `${year}-%`),
      this.monthlySales(companyId, utc(year, 0), utc(year + 1, 0)),
      this.monthlySales(companyId, utc(year - 1, 0), utc(year, 0)),
      loadMarginWindow(db, companyId, since90, new Date(now.getTime() + day), new Date(now.getTime() - 365 * day)),
      db.$queryRawUnsafe<Array<{ category: string; total: number }>>(
        `SELECT category,SUM(amount)::float AS total FROM "AccountsPayable"
          WHERE "companyId"=$1 AND "dueDate">=$2 AND "dueDate"<$3 AND status::text<>'CANCELLED'
            AND category NOT IN ('COMPRA_CAFE_VERDE','Embalagens','COMISSAO_VENDA','Comissões') AND category NOT ILIKE 'Frete%'
          GROUP BY category`, companyId, since90, now),
      loadSaleItems(db, companyId, since90, new Date(now.getTime() + day)),
      loadSaleItems(db, companyId, new Date(now.getTime() - 180 * day), since90),
    ]);
    // Despesas fixas cadastradas (as mesmas da previsão do caixa).
    const recurring = await db.$queryRawUnsafe<Array<{ label: string; category: string; amount: number }>>(
      `SELECT label,category,amount::float AS amount FROM "RecurringExpense" WHERE "companyId"=$1 AND active ORDER BY amount DESC`,
      companyId,
    ).catch(() => []);
    const ctx = await loadCostContext(db, companyId, new Date(now.getTime() - 365 * day));
    const goal = new Map(goals.map((g) => [g.month, g]));
    const rows = months.map((m) => {
      const g = goal.get(m);
      const exec = sales.get(m);
      const prevKey = `${year - 1}${m.slice(4)}`;
      const prev = previous.get(prevKey);
      return {
        month: m,
        salesTarget: g?.salesTarget ?? null,
        volumeTargetKg: g?.volumeTargetKg ?? null,
        strategy: g?.strategy ?? null,
        updatedByName: g?.updatedByName ?? null,
        baselineSalesTarget: g?.baselineSalesTarget ?? null,
        baselineVolumeTargetKg: g?.baselineVolumeTargetKg ?? null,
        executedRevenue: m <= currentMonth ? Math.round((exec?.revenue ?? 0) * 100) / 100 : null,
        executedKg: m <= currentMonth ? Math.round((exec?.kg ?? 0) * 10) / 10 : null,
        previousRevenue: prev ? Math.round(prev.revenue) : null,
        previousKg: prev ? Math.round(prev.kg * 10) / 10 : null,
      };
    });
    const progress = planProgress(rows.map((r) => ({ month: r.month, target: r.salesTarget, executed: r.executedRevenue })), currentMonth);
    // Despesas fixas: cadastro de despesas fixas + média de 90 dias das categorias sem cadastro.
    const group = (c: string) => /aluguel/i.test(c) ? "rent" : /marketing|consultoria|publicidade/i.test(c) ? "marketing" : /sal[aá]rio|folha|pr[oó]-?labore|encargo/i.test(c) ? "payroll" : "other";
    const { fixed, items: fixedItems } = monthlyFixedCosts(recurring, fixedRows, group);
    // Por linha: receita, kg, margem do café + embalagem (90 dias) e crescimento vs 90 dias anteriores.
    const lineOf = (coffeeId: string | null) => (coffeeId ? ctx.costs.get(coffeeId)?.line ?? null : null);
    const byLine = new Map<string, { revenue: number; kg: number; cost: number; previous: number }>();
    for (const i of items) {
      const line = lineOf(i.coffeeId); if (!line) continue;
      const perKg = ctx.costs.get(i.coffeeId!)?.costPerRoastedKg ?? null;
      const b = byLine.get(line) ?? byLine.set(line, { revenue: 0, kg: 0, cost: 0, previous: 0 }).get(line)!;
      b.revenue += i.revenue; b.kg += i.kg; b.cost += perKg === null ? 0 : i.kg * perKg + itemPackagingCost(i, ctx.packagingPerUnit);
    }
    for (const i of itemsPrev) { const line = lineOf(i.coffeeId); if (line && byLine.has(line)) byLine.get(line)!.previous += i.revenue; }
    const lines = [...byLine.entries()].map(([line, b]) => ({
      line,
      revenue: Math.round(b.revenue),
      kg: Math.round(b.kg * 10) / 10,
      pricePerKg: b.kg > 0 ? Math.round((b.revenue / b.kg) * 100) / 100 : null,
      marginPercent: b.revenue > 0 ? Math.round(((b.revenue - b.cost) / b.revenue) * 1000) / 10 : null,
      marginPerKg: b.kg > 0 ? Math.round(((b.revenue - b.cost) / b.kg) * 100) / 100 : null,
      growthPercent: b.previous > 0 ? Math.round(((b.revenue - b.previous) / b.previous) * 1000) / 10 : null,
    })).sort((a, b) => (b.marginPerKg ?? 0) - (a.marginPerKg ?? 0));
    const revenue90 = margin.full.revenue;
    const kg90 = items.reduce((s, i) => s + i.kg, 0);
    const orders90 = new Set(items.map((i) => i.orderId)).size;
    const locked = goals.find((g) => g.baselineLockedAt);
    return {
      year,
      currentMonth,
      canEdit: true,
      baseline: locked ? { lockedAt: new Date(locked.baselineLockedAt!).toISOString(), lockedBy: locked.baselineLockedBy } : null,
      months: rows,
      progress,
      stress: {
        window: "últimos 90 dias",
        marginPercent: margin.full.percent,
        marginParts: margin.full.parts,
        pricePerKg: kg90 > 0 ? Math.round((margin.totals.revenue / kg90) * 100) / 100 : null,
        ticket: orders90 > 0 ? Math.round(margin.totals.revenue / orders90) : null,
        monthlyRevenue: Math.round(revenue90 / 3),
        fixed: { rent: Math.round(fixed.rent), marketing: Math.round(fixed.marketing), payroll: Math.round(fixed.payroll), other: Math.round(fixed.other) },
        fixedItems,
      },
      lines,
    };
  }

  /**
   * Um mês do plano em detalhe (clique na barra): meta e realizado; de onde
   * veio a receita por linha, produto, cidade, vendedor e canal, contra o mês
   * anterior; o ritmo dia a dia; e a tendência de 6 meses de cada categoria.
   */
  @Get("plan/month")
  @Header("Cache-Control", "private, no-store")
  async planMonth(@Query("month") monthParam: string | undefined, @Req() req: Request) {
    const { companyId } = await this.actor(req);
    const month = String(monthParam ?? "");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException("Mês inválido (use AAAA-MM).");
    const [y, m] = month.split("-").map(Number) as [number, number];
    const monthStart = (k: number) => new Date(Date.UTC(y, m - 1 + k, 1, 3));
    const from = monthStart(-5);
    const until = monthStart(1);
    const keyOf = (d: Date) => { const l = new Date(new Date(d).getTime() - 3 * 3_600_000); return `${l.getUTCFullYear()}-${String(l.getUTCMonth() + 1).padStart(2, "0")}`; };
    const dayOf = (d: Date) => new Date(new Date(d).getTime() - 3 * 3_600_000).getUTCDate();
    const months6 = Array.from({ length: 6 }, (_, i) => keyOf(new Date(monthStart(i - 5).getTime() + 86_400_000)));
    const prevKey = months6[4]!;
    const db = this.database;
    const titleCase = (v: string | null) => (v ? v.trim().toLocaleLowerCase("pt-BR").replace(/(^|\s)\S/g, (c) => c.toLocaleUpperCase("pt-BR")) : null);
    const LINE: Record<string, string> = { SUPERIOR: "Superior", GOURMET: "Gourmet", CLASSICOS: "Clássicos", EPICOS: "Épicos", RAROS: "Raros", GREEN_COFFEE: "Café verde" };
    const [items, ml, goalRows] = await Promise.all([
      db.$queryRawUnsafe<Array<{ orderId: string; at: Date; revenue: number; kg: number; product: string | null; line: string | null; city: string | null; seller: string | null; segment: string | null; partner: boolean; web: boolean }>>(
        `SELECT o.id AS "orderId",o."orderedAt" AS at,i."totalAmount"::float AS revenue,(i.quantity*COALESCE(v."netWeightGrams",0)/1000.0)::float AS kg,
                COALESCE(bp.name,i."productName") AS product,bl.code::text AS line,NULLIF(TRIM(c.city),'') AS city,c.segment,
                (SELECT su.name FROM "StorefrontPartnerCustomer" sl JOIN "User" su ON su."storefrontPartnerId"=sl."partnerId"
                  WHERE sl."customerId"=o."customerId" AND su.role::text='SALES' ORDER BY su.name LIMIT 1) AS seller,
                (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                          WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
                 OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS partner,
                (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS web
           FROM "SalesOrderItem" i JOIN "SalesOrder" o ON o.id=i."salesOrderId" JOIN "Customer" c ON c.id=o."customerId"
           LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId" LEFT JOIN "Product" p ON p.id=v."productId"
           LEFT JOIN "Product" bp ON bp.id=COALESCE(p."baseCoffeeProductId",p.id) LEFT JOIN "ProductLine" bl ON bl.id=bp."productLineId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."orderedAt"<$3 AND ${NOT_INTERNAL}`, companyId, from, until),
      db.$queryRawUnsafe<Array<{ id: string; at: Date; title: string | null; quantity: number; gross: number; first: boolean; city: string | null }>>(
        `SELECT moi.id,COALESCE(moi."orderedAt",moi."firstSeenAt") AS at,oi->'item'->>'title' AS title,COALESCE((oi->>'quantity')::numeric,1)::float AS quantity,
                COALESCE(moi."grossAmount",0)::float AS gross,(ordinality=1) AS first,
                (SELECT d.city FROM "MarketplaceOrderDestination" d WHERE d."inboxId"=moi.id) AS city
           FROM "MarketplaceOrderInbox" moi,
                jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) WITH ORDINALITY AS t(oi,ordinality)
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2 AND COALESCE(moi."orderedAt",moi."firstSeenAt")<$3`, companyId, from, until).catch(() => []),
      db.$queryRawUnsafe<Array<{ salesTarget: number | null; volumeTargetKg: number | null; baselineSalesTarget: number | null; strategy: string | null }>>(
        `SELECT "salesTarget"::float AS "salesTarget","volumeTargetKg"::float AS "volumeTargetKg","baselineSalesTarget"::float AS "baselineSalesTarget",strategy
           FROM "CommandCenterGoal" WHERE "companyId"=$1 AND month=$2`, companyId, month),
    ]);
    type Dim = "line" | "product" | "city" | "seller" | "channel";
    type Fact = { month: string; day: number; orderId: string; revenue: number; kg: number } & Record<Dim, string>;
    const facts: Fact[] = [
      ...items.map((i) => ({
        month: keyOf(i.at), day: dayOf(i.at), orderId: i.orderId, revenue: i.revenue, kg: i.kg,
        line: i.line ? LINE[i.line] ?? i.line : "Sem linha",
        product: i.product ?? "Sem produto",
        city: titleCase(i.city) ?? "Sem cidade",
        seller: i.seller ?? (i.web ? "Loja online" : i.partner ? "Parceiro (Signa)" : "Equipe Bispo"),
        channel: salesGroup({ partnerB2B: i.partner, webStore: i.web, segment: i.segment }) as string,
      })),
      ...ml.map((r) => ({
        month: keyOf(r.at), day: dayOf(r.at), orderId: `ml:${r.id}`, revenue: r.first ? r.gross : 0, kg: titleKg(r.title, r.quantity),
        line: "Mercado Livre (sem linha)",
        product: shortItem(r.title, 1).replace(/^1× /, ""),
        city: titleCase(r.city) ?? "Sem cidade",
        seller: "Mercado Livre",
        channel: "Mercado Livre",
      })),
    ];
    const cur = facts.filter((f) => f.month === month);
    const prev = facts.filter((f) => f.month === prevKey);
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const breakdown = (dim: Dim) => {
      const map = new Map<string, { revenue: number; kg: number; orders: Set<string>; previous: number; trend: number[] }>();
      const at = (k: string) => map.get(k) ?? map.set(k, { revenue: 0, kg: 0, orders: new Set(), previous: 0, trend: Array(6).fill(0) }).get(k)!;
      for (const f of cur) { const r = at(f[dim]); r.revenue += f.revenue; r.kg += f.kg; r.orders.add(f.orderId); }
      for (const f of prev) at(f[dim]).previous += f.revenue;
      for (const f of facts) { const idx = months6.indexOf(f.month); if (idx >= 0) at(f[dim]).trend[idx]! += f.revenue; }
      return [...map.entries()]
        .map(([name, r]) => ({ name, revenue: r2(r.revenue), kg: Math.round(r.kg * 10) / 10, orders: r.orders.size, previous: r2(r.previous), trend: r.trend.map((v) => Math.round(v)) }))
        .filter((r) => r.revenue > 0 || r.previous > 0)
        .sort((a, b) => b.revenue - a.revenue || b.previous - a.previous);
    };
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const daily = Array.from({ length: daysInMonth }, (_, i) => r2(cur.filter((f) => f.day === i + 1).reduce((s, f) => s + f.revenue, 0)));
    const sum = (list: Fact[], k: "revenue" | "kg") => list.reduce((s, f) => s + f[k], 0);
    const goal = goalRows[0];
    return {
      month,
      previousMonth: prevKey,
      months: months6,
      revenue: r2(sum(cur, "revenue")),
      kg: Math.round(sum(cur, "kg") * 10) / 10,
      orders: new Set(cur.map((f) => f.orderId)).size,
      previousRevenue: r2(sum(prev, "revenue")),
      salesTarget: goal?.salesTarget ?? null,
      baselineSalesTarget: goal?.baselineSalesTarget ?? null,
      volumeTargetKg: goal?.volumeTargetKg ?? null,
      strategy: goal?.strategy ?? null,
      daily,
      breakdown: { line: breakdown("line"), product: breakdown("product"), city: breakdown("city"), seller: breakdown("seller"), channel: breakdown("channel") },
    };
  }

  /** Salva metas do plano (uma ou várias linhas). Só diretoria (José e Suzi): controller é LEADERSHIP. */
  @Put("plan")
  async savePlan(@Body() body: { months?: unknown[]; distribute?: { year?: number; total?: number; growthPercent?: number }; lock?: { year?: number } }, @Req() req: Request) {
    const actor = await this.actor(req);
    if (body?.lock) {
      // Trava o plano original do ano: guarda a meta atual de cada mês como a aprovada.
      const year = Number(body.lock.year);
      if (!(year >= 2024 && year <= 2100)) throw new BadRequestException("Ano inválido.");
      const saved = await this.database.$executeRawUnsafe(
        `UPDATE "CommandCenterGoal" SET "baselineSalesTarget"="salesTarget","baselineVolumeTargetKg"="volumeTargetKg",
                "baselineLockedAt"=NOW(),"baselineLockedBy"=$3
          WHERE "companyId"=$1 AND month LIKE $2 AND ("salesTarget" IS NOT NULL OR "volumeTargetKg" IS NOT NULL)`,
        actor.companyId, `${year}-%`, String(actor.name ?? "").slice(0, 120),
      );
      if (!saved) throw new BadRequestException("Coloque as metas do ano antes de travar o plano original.");
      return { locked: saved };
    }
    let rows: Array<ReturnType<typeof validatePlanMonth>>;
    try {
      if (body?.distribute) {
        const year = Number(body.distribute.year);
        if (!(year >= 2024 && year <= 2100)) throw new Error("Ano inválido.");
        const values = distributeAnnual(Number(body.distribute.total), Number(body.distribute.growthPercent ?? 0));
        rows = yearMonths(year).map((month, i) => ({ month, salesTarget: values[i]!, volumeTargetKg: undefined, strategy: undefined }));
      } else {
        if (!Array.isArray(body?.months) || !body.months.length || body.months.length > 12) throw new Error("Envie de 1 a 12 meses.");
        rows = body.months.map((m) => validatePlanMonth((m ?? {}) as Record<string, unknown>));
      }
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Plano inválido.");
    }
    for (const r of rows) {
      await this.database.$executeRawUnsafe(
        `INSERT INTO "CommandCenterGoal" ("companyId",month,"salesTarget","volumeTargetKg",strategy,"updatedByName","updatedAt")
         VALUES ($1,$2,$3::numeric,$4::numeric,$5,$6,NOW())
         ON CONFLICT ("companyId",month) DO UPDATE SET
           "salesTarget"=CASE WHEN $7 THEN EXCLUDED."salesTarget" ELSE "CommandCenterGoal"."salesTarget" END,
           "volumeTargetKg"=CASE WHEN $8 THEN EXCLUDED."volumeTargetKg" ELSE "CommandCenterGoal"."volumeTargetKg" END,
           strategy=CASE WHEN $9 THEN EXCLUDED.strategy ELSE "CommandCenterGoal".strategy END,
           "updatedByName"=EXCLUDED."updatedByName","updatedAt"=NOW()`,
        actor.companyId, r.month,
        r.salesTarget == null ? null : r.salesTarget.toFixed(2),
        r.volumeTargetKg == null ? null : r.volumeTargetKg.toFixed(1),
        r.strategy ?? null, String(actor.name ?? "").slice(0, 120),
        r.salesTarget !== undefined, r.volumeTargetKg !== undefined, r.strategy !== undefined,
      );
    }
    return { saved: rows.length };
  }

  /**
   * Assistente de planejamento: histórico que alimenta as premissas (margem,
   * despesas, linhas, receita por canal mês a mês e sazonalidade de cada
   * canal) e as versões salvas do plano do ano.
   */
  @Get("planning")
  @Header("Cache-Control", "private, no-store")
  async planning(@Query("year") yearParam: string | undefined, @Req() req: Request) {
    const { companyId } = await this.actor(req);
    const base = await this.plan(yearParam, req);
    const now = new Date();
    const local = new Date(now.getTime() - 3 * 3_600_000);
    const from = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 12, 1, 3));
    const until = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, 3));
    const keyOf = (d: Date) => new Date(new Date(d).getTime() - 3 * 3_600_000).toISOString().slice(0, 7);
    const yearStart = new Date(Date.UTC(base.year, 0, 1, 3));
    const yearEnd = new Date(Date.UTC(base.year + 1, 0, 1, 3));
    const [orders, ml, scenarios, firstSale, payables, fiscalRows] = await Promise.all([
      this.database.$queryRawUnsafe<Array<{ at: Date; revenue: number; segment: string | null; partner: boolean; web: boolean }>>(
        `SELECT o."orderedAt" AS at,o."totalAmount"::float AS revenue,c.segment,
                (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                          WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
                 OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS partner,
                (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS web
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."orderedAt"<$3 AND ${NOT_INTERNAL}`, companyId, from, until),
      this.database.$queryRawUnsafe<Array<{ at: Date; gross: number }>>(
        `SELECT COALESCE(moi."orderedAt",moi."firstSeenAt") AS at,COALESCE(moi."grossAmount",0)::float AS gross
           FROM "MarketplaceOrderInbox" moi
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2 AND COALESCE(moi."orderedAt",moi."firstSeenAt")<$3`, companyId, from, until).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ id: string; name: string; kind: string; status: string; assumptions: unknown; appliedAt: Date | null; updatedByName: string | null; updatedAt: Date }>>(
        `SELECT id,name,kind,status,assumptions,"appliedAt","updatedByName","updatedAt" FROM "PlanningScenario"
          WHERE "companyId"=$1 AND year=$2 ORDER BY CASE kind WHEN 'BASE' THEN 0 WHEN 'OPTIMISTIC' THEN 1 WHEN 'PESSIMISTIC' THEN 2 ELSE 3 END,name`,
        companyId, base.year).catch(() => []),
      this.database.$queryRawUnsafe<Array<{ first: Date | null }>>(
        `SELECT MIN(o."orderedAt") AS first FROM "SalesOrder" o WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')`, companyId).catch(() => []),
      // Despesas lançadas no ano (mesmos filtros das despesas fixas), por mês.
      this.database.$queryRawUnsafe<Array<{ month: number; category: string; total: number }>>(
        `SELECT EXTRACT(MONTH FROM ("dueDate" - interval '3 hours'))::int AS month,category,SUM(amount)::float AS total FROM "AccountsPayable"
          WHERE "companyId"=$1 AND "dueDate">=$2 AND "dueDate"<$3 AND status::text<>'CANCELLED'
            AND category NOT IN ('COMPRA_CAFE_VERDE','Embalagens','COMISSAO_VENDA','Comissões') AND category NOT ILIKE 'Frete%'
          GROUP BY 1,2`, companyId, yearStart, yearEnd).catch(() => []),
      // Read-only ledger, scoped to this company and fiscal issue year. No orders or charges are created.
      this.database.$queryRawUnsafe<Array<{ amount: number; status: string; classification: string; issueDay: Date }>>(
        `SELECT amount::float AS amount,status,classification,"issueDay" FROM "BlingFiscalHistory"
          WHERE "companyId"=$1 AND "issueDay">=$2::date AND "issueDay"<$3::date`,
        companyId, `${base.year}-01-01`, `${base.year + 1}-01-01`),
    ]);
    // Receita por canal em cada mês-calendário (jan..dez) dos últimos 12 meses fechados.
    const byChannel = new Map<string, number[]>();
    const add = (channel: string, at: Date, value: number) => {
      const month = Number(keyOf(at).slice(5, 7)) - 1;
      const row = byChannel.get(channel) ?? byChannel.set(channel, Array.from({ length: 12 }, () => 0)).get(channel)!;
      row[month] = (row[month] ?? 0) + value;
    };
    for (const o of orders) add(salesGroup({ partnerB2B: o.partner, webStore: o.web, segment: o.segment }), o.at, o.revenue);
    for (const m of ml) add("Mercado Livre", m.at, m.gross);
    const total12 = [...byChannel.values()].reduce((t, row) => t + row.reduce((a, b) => a + b, 0), 0);
    const channels = [...byChannel.entries()].map(([label, monthly]) => {
      const revenue = monthly.reduce((a, b) => a + b, 0);
      return { key: label, label, revenue12m: Math.round(revenue), sharePercent: total12 > 0 ? Math.round((revenue / total12) * 1000) / 10 : 0, monthly: monthly.map((v) => Math.round(v)), seasonality: seasonalityFromHistory(monthly) };
    }).sort((a, b) => b.revenue12m - a.revenue12m);
    const totalMonthly = Array.from({ length: 12 }, (_, i) => channels.reduce((t, c) => t + (c.monthly[i] ?? 0), 0));
    // Com menos de 12 meses de histórico, a "sazonalidade" seria só o crescimento: usa meses iguais.
    const monthsWithData = totalMonthly.filter((v) => v > 0).length;
    const flat = Array.from({ length: 12 }, () => 100);
    if (monthsWithData < 12) for (const c of channels) c.seasonality = flat;
    // Realizado do ano escolhido: receita dos meses passados e despesas lançadas.
    const thisYear = local.getUTCFullYear();
    const currentMonth = base.year < thisYear ? 13 : base.year > thisYear ? 0 : local.getUTCMonth() + 1;
    const first = firstSale[0]?.first ? new Date(new Date(firstSale[0].first).getTime() - 3 * 3_600_000) : null;
    const firstDataMonth = !first ? 13 : first.getUTCFullYear() < base.year ? 0 : first.getUTCFullYear() > base.year ? 13 : first.getUTCMonth() + 1;
    const isMarketing = (c: string) => /marketing|consultoria|publicidade/i.test(c);
    const fiscalBasis = planningFiscalBasis(fiscalRows, base.year, base.months, payables.map((p) => p.month));
    const actualMonths = base.months.map((m, i) => {
      const rows = payables.filter((p) => p.month === i + 1);
      return {
        month: i + 1,
        revenue: fiscalBasis.available ? fiscalBasis.monthly[i]!.confirmed : m.executedRevenue,
        expenses: Math.round(rows.filter((p) => !isMarketing(p.category)).reduce((t, p) => t + p.total, 0)),
        marketing: Math.round(rows.filter((p) => isMarketing(p.category)).reduce((t, p) => t + p.total, 0)),
      };
    });
    // Mês corrente: o realizado + o que falta pelo ritmo dos pedidos normais (pedidos grandes uma vez só), como na Central.
    let currentRemaining: number | null = null;
    let currentLarge: { count: number; total: number } | null = null;
    if (currentMonth >= 1 && currentMonth <= 12) {
      const monthStart = new Date(Date.UTC(base.year, currentMonth - 1, 1, 3));
      const daysInMonth = new Date(Date.UTC(base.year, currentMonth, 0)).getUTCDate();
      const [large] = await this.database.$queryRawUnsafe<Array<{ count: number; total: number }>>(
        `SELECT COUNT(*)::int AS count,COALESCE(SUM(o."totalAmount"),0)::float AS total FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."totalAmount">=$3 AND ${NOT_INTERNAL}`,
        companyId, monthStart, LARGE_ORDER_BRL,
      ).catch(() => []);
      currentLarge = { count: Number(large?.count ?? 0), total: Math.round(Number(large?.total ?? 0) * 100) / 100 };
      const monthToDate = Number(base.months[currentMonth - 1]?.executedRevenue ?? 0);
      currentRemaining = currentMonthRemaining(monthToDate, currentLarge.total, local.getUTCDate(), daysInMonth);
    }
    return {
      year: base.year,
      history: {
        window: "últimos 12 meses fechados",
        revenue12m: Math.round(total12),
        monthsWithData,
        monthly: totalMonthly,
        seasonality: monthsWithData < 12 ? flat : seasonalityFromHistory(totalMonthly),
        channels,
        marginPercent: base.stress.marginPercent,
        marginParts: base.stress.marginParts,
        fixed: base.stress.fixed,
        fixedItems: base.stress.fixedItems,
        monthlyRevenue90: base.stress.monthlyRevenue,
        lines: base.lines,
        previousYear: base.months.map((m) => m.previousRevenue),
        baseline: base.baseline,
      },
      fiscalBasis,
      expenseEntries: payables,
      actuals: { firstDataMonth: fiscalBasis.available ? fiscalBasis.firstDataMonth : firstDataMonth, currentMonth, months: actualMonths, currentRemaining },
      currentMonthBasis: currentLarge ? { day: local.getUTCDate(), large: currentLarge, threshold: LARGE_ORDER_BRL } : null,
      scenarios: scenarios.map((x) => ({ ...x, assumptions: sanitizeAssumptions(x.assumptions), appliedAt: x.appliedAt ? new Date(x.appliedAt).toISOString() : null, updatedAt: new Date(x.updatedAt).toISOString() })),
    };
  }

  /** Salva (ou atualiza) uma versão do plano. Só diretoria (controller LEADERSHIP). */
  @Put("planning")
  async savePlanning(@Body() body: { year?: number; name?: string; kind?: string; status?: string; assumptions?: unknown }, @Req() req: Request) {
    const actor = await this.actor(req);
    const year = Number(body?.year);
    if (!(year >= 2024 && year <= 2100)) throw new BadRequestException("Ano inválido.");
    const name = typeof body?.name === "string" ? body.name.trim().slice(0, 60) : "";
    if (!name) throw new BadRequestException("Dê um nome para a versão.");
    const kind = ["BASE", "OPTIMISTIC", "PESSIMISTIC"].includes(String(body?.kind)) ? String(body.kind) : "CUSTOM";
    const status = body?.status === "APPROVED" ? "APPROVED" : "DRAFT";
    const assumptions = sanitizeAssumptions(body?.assumptions);
    const rows = await this.database.$queryRawUnsafe<Array<{ id: string }>>(
      `INSERT INTO "PlanningScenario" (id,"companyId",year,name,kind,status,assumptions,"updatedByName","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,NOW())
       ON CONFLICT ("companyId",year,name) DO UPDATE SET kind=EXCLUDED.kind,status=EXCLUDED.status,assumptions=EXCLUDED.assumptions,
         "updatedByName"=EXCLUDED."updatedByName","updatedAt"=NOW()
       RETURNING id`,
      randomUUID(), actor.companyId, year, name, kind, status, JSON.stringify(assumptions), String(actor.name ?? "").slice(0, 120),
    );
    return { id: rows[0]?.id, name, year, kind, status };
  }

  /**
   * Aplica uma versão ao Plano e metas: a receita e os kg de cada mês viram a
   * meta revisada (o plano original travado não muda) e a estratégia do mês
   * recebe o nome da versão.
   */
  @Post("planning/apply")
  async applyPlanning(@Body() body: { year?: number; name?: string }, @Req() req: Request) {
    const actor = await this.actor(req);
    const year = Number(body?.year);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const rows = await this.database.$queryRawUnsafe<Array<{ id: string; assumptions: unknown }>>(
      `SELECT id,assumptions FROM "PlanningScenario" WHERE "companyId"=$1 AND year=$2 AND name=$3`, actor.companyId, year, name,
    );
    if (!rows[0]) throw new NotFoundException("Versão do plano não encontrada. Salve antes de aplicar.");
    const result = computePlan(sanitizeAssumptions(rows[0].assumptions));
    if (result.totals.revenue <= 0) throw new BadRequestException("A versão não tem receita para aplicar.");
    const months = yearMonths(year);
    for (const [index, month] of months.entries()) {
      const m = result.months[index]!;
      await this.database.$executeRawUnsafe(
        `INSERT INTO "CommandCenterGoal" ("companyId",month,"salesTarget","volumeTargetKg","updatedByName","updatedAt")
         VALUES ($1,$2,$3::numeric,$4::numeric,$5,NOW())
         ON CONFLICT ("companyId",month) DO UPDATE SET "salesTarget"=EXCLUDED."salesTarget","volumeTargetKg"=EXCLUDED."volumeTargetKg",
           "updatedByName"=EXCLUDED."updatedByName","updatedAt"=NOW()`,
        actor.companyId, month, m.revenue.toFixed(2), m.kg > 0 ? m.kg.toFixed(1) : null, `${String(actor.name ?? "").slice(0, 90)} · ${name.slice(0, 28)}`,
      );
    }
    await this.database.$executeRawUnsafe(`UPDATE "PlanningScenario" SET "appliedAt"=NOW() WHERE id=$1`, rows[0].id);
    return { applied: months.length, revenue: result.totals.revenue };
  }

  @Get("reading")
  @Header("Cache-Control", "private, no-store")
  async reading(@Req() req: Request) {
    const { companyId } = await this.actor(req);
    const db = this.database;
    const now = new Date();
    const d30 = new Date(now.getTime() - 30 * DAY);
    const d60 = new Date(now.getTime() - 60 * DAY);
    const d90 = new Date(now.getTime() - 90 * DAY);
    const yearAgo = new Date(now.getTime() - 365 * DAY);
    const tomorrow = new Date(now.getTime() + DAY);
    const [items60, items90, orders365, ctx, firstRows, mpRows, roastRows, greenRows, arRows, payerRows, deliveryRows, cityRows, weekdayRows, goalRows, statusRows] = await Promise.all([
      loadSaleItems(db, companyId, d60, tomorrow),
      loadSaleItems(db, companyId, d90, tomorrow),
      loadCustomerOrders(db, companyId, yearAgo),
      loadCostContext(db, companyId, yearAgo),
      db.$queryRawUnsafe<Array<{ customerId: string; firstAt: Date }>>(
        `SELECT o."customerId",MIN(o."orderedAt") AS "firstAt" FROM "SalesOrder" o
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') GROUP BY o."customerId"`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ cur: number; prev: number; curN: number; prevN: number }>>(
        `SELECT COALESCE(SUM(CASE WHEN at>=$2 THEN amt END),0)::float AS cur,COALESCE(SUM(CASE WHEN at<$2 THEN amt END),0)::float AS prev,
                COUNT(*) FILTER (WHERE at>=$2)::int AS "curN",COUNT(*) FILTER (WHERE at<$2)::int AS "prevN"
           FROM (SELECT COALESCE(moi."orderedAt",moi."firstSeenAt") AS at,COALESCE(moi."grossAmount",0) AS amt
                   FROM "MarketplaceOrderInbox" moi
                  WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
                    AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
                    AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$3) x`,
        companyId, d30, d60,
      ).catch(() => [{ cur: 0, prev: 0, curN: 0, prevN: 0 }]),
      db.$queryRawUnsafe<Array<{ curGreen: number; curRoasted: number; prevGreen: number; prevRoasted: number }>>(
        `SELECT COALESCE(SUM(CASE WHEN b."completedAt">=$2 THEN b."greenInputKg" END),0)::float AS "curGreen",
                COALESCE(SUM(CASE WHEN b."completedAt">=$2 THEN b."roastedOutputKg" END),0)::float AS "curRoasted",
                COALESCE(SUM(CASE WHEN b."completedAt"<$2 THEN b."greenInputKg" END),0)::float AS "prevGreen",
                COALESCE(SUM(CASE WHEN b."completedAt"<$2 THEN b."roastedOutputKg" END),0)::float AS "prevRoasted"
           FROM "ProductionBatch" b WHERE b."companyId"=$1 AND b."completedAt">=$3`,
        companyId, d30, d60,
      ),
      db.$queryRawUnsafe<Array<{ available: number; costPerKg: number | null }>>(
        `SELECT COALESCE(SUM(CASE WHEN status::text='APPROVED' THEN "currentWeightKg"-"reservedWeightKg" END),0)::float AS available,
                (SUM("landedCost") FILTER (WHERE "landedCost">0)/NULLIF(SUM("initialWeightKg") FILTER (WHERE "landedCost">0),0))::float AS "costPerKg"
           FROM "CoffeeLot" WHERE "companyId"=$1`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ overdue: number; daysToCash: number | null }>>(
        `SELECT COALESCE((SELECT SUM("openAmount") FROM "AccountsReceivable" WHERE "companyId"=$1 AND "openAmount">0
                   AND status::text IN ('OPEN','OVERDUE','PARTIALLY_PAID') AND "dueDate"<date_trunc('day',NOW())),0)::float AS overdue,
                (SELECT AVG(EXTRACT(EPOCH FROM ("paymentDate"-"issueDate"))/86400) FROM "AccountsReceivable"
                  WHERE "companyId"=$1 AND status::text='PAID' AND "paymentDate">=$2)::float AS "daysToCash"`,
        companyId, new Date(now.getTime() - 180 * DAY),
      ),
      db.$queryRawUnsafe<Array<{ id: string; name: string; days: number; n: number }>>(
        `SELECT c.id,c.name,AVG(EXTRACT(EPOCH FROM (ar."paymentDate"-ar."dueDate"))/86400)::float AS days,COUNT(*)::int AS n
           FROM "AccountsReceivable" ar JOIN "Customer" c ON c.id=ar."customerId"
          WHERE ar."companyId"=$1 AND ar.status::text='PAID' AND ar."paymentDate">=$2
          GROUP BY c.id,c.name HAVING COUNT(*)>=2 ORDER BY 3 DESC LIMIT 1`,
        companyId, new Date(now.getTime() - 180 * DAY),
      ),
      db.$queryRawUnsafe<Array<{ total: number; batched: number }>>(
        `WITH d AS (SELECT "deliveredAt"::date AS day FROM "SalesOrder"
                     WHERE "companyId"=$1 AND "deliveredAt">=$2 AND "orderType"='COMMERCIAL')
         SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE (SELECT COUNT(*) FROM d d2 WHERE d2.day=d.day)>=4)::int AS batched FROM d`,
        companyId, d90,
      ),
      db.$queryRawUnsafe<Array<{ city: string | null; state: string | null; customerId: string; amount: number }>>(
        `SELECT c.city,c.state,o."customerId",SUM(o."totalAmount")::float AS amount
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY c.city,c.state,o."customerId"`,
        companyId, yearAgo,
      ),
      db.$queryRawUnsafe<Array<{ dow: number; amount: number }>>(
        `SELECT EXTRACT(DOW FROM (o."orderedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::int AS dow,SUM(o."totalAmount")::float AS amount
           FROM "SalesOrder" o WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY 1`,
        companyId, d90,
      ),
      db.$queryRawUnsafe<Array<{ salesTarget: number | null }>>(
        `SELECT "salesTarget"::float AS "salesTarget" FROM "CommandCenterGoal" WHERE "companyId"=$1 AND month=$2`,
        companyId, nextMonthKey(now),
      ).catch(() => []),
      db.$queryRawUnsafe<Array<{ actionKey: string; status: string; updatedByName: string | null; updatedAt: Date }>>(
        `SELECT "actionKey",status,"updatedByName","updatedAt" FROM "BiActionStatus" WHERE "companyId"=$1 AND month=$2`,
        companyId, monthKey(now),
      ).catch(() => []),
    ]);

    const firstAt = new Map(firstRows.map((r) => [r.customerId, new Date(r.firstAt).getTime()]));
    const curW = windowOf(items60, firstAt, d30, tomorrow, ctx.costs, ctx.packagingPerUnit);
    const prevW = windowOf(items60, firstAt, d60, d30, ctx.costs, ctx.packagingPerUnit);
    const mp = mpRows[0] ?? { cur: 0, prev: 0, curN: 0, prevN: 0 };
    const roast = roastRows[0] ?? { curGreen: 0, curRoasted: 0, prevGreen: 0, prevRoasted: 0 };
    const cur = windowMetrics({ ...curW.window, marketplaceRevenue: mp.cur, marketplaceOrders: mp.curN, greenInputKg: roast.curGreen, roastedKg: roast.curRoasted });
    const prev = windowMetrics({ ...prevW.window, marketplaceRevenue: mp.prev, marketplaceOrders: mp.prevN, greenInputKg: roast.prevGreen, roastedKg: roast.prevRoasted });

    const greenCostPerKg = greenRows[0]?.costPerKg ?? 0;
    const green = greenCoverage(greenRows[0]?.available ?? 0, roast.curGreen, now);
    const customers = customerInsights(orders365, now);
    const perCustomer = new Map<string, { name: string; total: number; orders: number }>();
    for (const o of orders365) {
      const c = perCustomer.get(o.customerId) ?? { name: o.name, total: 0, orders: 0 };
      c.total += o.amount;
      c.orders += 1;
      perCustomer.set(o.customerId, c);
    }
    const activeIds = new Set(items60.filter((i) => new Date(i.orderedAt).getTime() >= d30.getTime()).map((i) => i.customerId));
    const recurringActive = [...activeIds].filter((id) => (perCustomer.get(id)?.orders ?? 0) >= 2).length;
    const stalled = customers.callList.find((c) => c.segment === "GRANDE_PARADO" || c.segment === "PARADO") ?? customers.callList[0] ?? null;

    const margin90 = marginBreakdown(items90, ctx.costs, ctx.packagingPerUnit);
    const matrix = productMatrix(margin90.byCoffee.filter((c) => c.name !== "Café verde (revenda)"), margin90.total.marginPercent);
    const adjustCoffees = matrix.groups.AJUSTAR_PRECO!.map((c) => c.name);
    const pushCoffees = matrix.groups.EMPURRAR!.map((c) => c.name);
    const bestChannel = [...margin90.byChannel].filter((c) => c.marginPercent !== null && c.revenue > 0).sort((a, b) => (b.marginPercent ?? 0) - (a.marginPercent ?? 0))[0] ?? null;

    const cities = new Map<string, { name: string; revenue: number; clients: Set<string> }>();
    for (const row of cityRows) {
      const key = cityKey(row.city, row.state);
      if (!key) continue;
      const entry = cities.get(key) ?? { name: cityLabel(row.city ?? ""), revenue: 0, clients: new Set<string>() };
      entry.revenue += row.amount;
      entry.clients.add(row.customerId);
      cities.set(key, entry);
    }
    const bestCity = [...cities.values()].filter((c) => c.revenue > 0).sort((a, b) => b.revenue / b.clients.size - a.revenue / a.clients.size)[0];
    const maxDow = Math.max(0, ...weekdayRows.map((w) => w.amount));
    const weekdayAmounts = WEEKDAYS.map((_, dow) => weekdayRows.find((w) => w.dow === dow)?.amount ?? 0);
    const weakDow = maxDow > 0 ? weekdayAmounts.map((amount, dow) => ({ dow, amount })).filter((w) => w.dow >= 1 && w.dow <= 5).sort((a, b) => a.amount - b.amount)[0] : undefined;
    const weakDay = weakDow && weakDow.amount < maxDow * 0.3 ? WEEKDAYS[weakDow.dow]! : null;

    const delivery = deliveryRows[0] ?? { total: 0, batched: 0 };
    const batchConfirmShare = delivery.total >= 5 ? (delivery.batched / delivery.total) * 100 : 0;
    const payer = payerRows[0] && payerRows[0].days >= 5 ? { id: payerRows[0].id, name: payerRows[0].name, days: Math.round(payerRows[0].days * 10) / 10 } : null;
    const materialsRevenue = margin90.byCoffee.reduce((s, c) => s + c.revenue, 0);
    const exactRevenue = margin90.byCoffee.reduce((s, c) => s + (c.marginPercent !== null ? c.revenue * (1 - c.estimatedShare / 100) : 0), 0);
    const exactCostShare = materialsRevenue ? Math.round((exactRevenue / materialsRevenue) * 100) : 0;
    const mpGrowth = mp.prev > 0 ? Math.round(((mp.cur - mp.prev) / mp.prev) * 100) : null;

    const watch: string[] = [];
    if (green.days !== null && green.days < 45) watch.push(`o café verde, que acaba por volta de ${green.runOutAt?.slice(8, 10)}/${green.runOutAt?.slice(5, 7)}`);
    if (cur.pricePerKg && prev.pricePerKg && cur.pricePerKg < prev.pricePerKg * 0.92) watch.push("crescer volume sem perder preço");
    if (customers.concentration.topShare >= 50) watch.push(`a dependência de 3 clientes (${customers.concentration.topShare}% da receita)`);
    if (stalled) watch.push(`${stalled.name}, há ${stalled.daysSince} dias sem comprar`);

    const statusMap = new Map(statusRows.map((s) => [s.actionKey, s]));
    const actions = buildActions({
      cur, prev, green, greenCostPerKg,
      reactivate: stalled ? { id: stalled.id, name: stalled.name, value: stalled.avgTicket, daysSince: stalled.daysSince } : null,
      newClients: cur.newClients, topShare: customers.concentration.topShare, latePayer: payer, batchConfirmShare, pushCoffees, adjustCoffees,
    }).slice(0, 6).map((a) => {
      const s = statusMap.get(a.key);
      return { ...a, status: s?.status ?? "TODO", statusBy: s?.updatedByName ?? null, statusAt: s?.updatedAt ?? null };
    });

    const fc = forecast(cur, recurringActive);
    return {
      generatedAt: now.toISOString(),
      window: { from: d30.toISOString(), previousFrom: d60.toISOString(), days: 30 },
      month: monthKey(now),
      current: cur,
      previous: prev,
      tree: resultTree(cur, prev),
      bridge: profitBridge(cur, prev),
      sentences: threeSentences(cur, prev, watch),
      ahead: {
        forecast: fc,
        green,
        overdue: Math.round(arRows[0]?.overdue ?? 0),
        whatIf: marginWhatIf(cur, greenCostPerKg),
        greenCostPerKg: Math.round(greenCostPerKg * 100) / 100,
        goal: goalRows[0]?.salesTarget ?? null,
        suggestedGoal: Math.round(fc.likely / 1000) * 1000,
      },
      actions,
      matrix,
      abc: abcCurve([...perCustomer.values()]),
      swot: swot({
        cur, prev, repeatRate: customers.repeatRate,
        bestChannel: bestChannel ? { name: bestChannel.name, marginPercent: bestChannel.marginPercent } : null,
        overdueAmount: arRows[0]?.overdue ?? 0, avgDaysToCash: arRows[0]?.daysToCash != null ? Math.round(arRows[0].daysToCash * 10) / 10 : null,
        topShare: customers.concentration.topShare, topName: customers.concentration.top[0]?.name ?? null, green,
        stalledBig: stalled ? { name: stalled.name, value: stalled.avgTicket } : null, latePayer: payer,
        pushCoffees, bestCity: bestCity ? { name: bestCity.name, revenue: Math.round(bestCity.revenue), clients: bestCity.clients.size } : null,
        marketplaceGrowth: mpGrowth, weakDay, exactCostShare, batchConfirmShare, adjustCoffees,
      }),
      quality: { exactCostShare, batchConfirmShare: Math.round(batchConfirmShare) },
    };
  }

  /**
   * Performance (SAP/Oracle): ponte da receita dos últimos 30 dias contra os 30
   * anteriores (volume, mix de grupos e preço por kg) e real × meta × previsão
   * do mês (faturamento, volume, margem, perda de torra e café verde).
   */
  @Get("performance")
  @Header("Cache-Control", "private, no-store")
  async performance(
    @Req() req: Request,
    @Query("grupo") grupoParam?: string,
    @Query("cidade") cidadeParam?: string,
    @Query("produto") produtoParam?: string,
    @Query("periodo") periodoParam?: string,
  ) {
    const { companyId } = await this.actor(req);
    const db = this.database;
    const now = new Date();
    const windowDays = [30, 90, 365].includes(Number(periodoParam)) ? Number(periodoParam) : 30;
    const d30 = new Date(now.getTime() - windowDays * DAY);
    const d60 = new Date(now.getTime() - 2 * windowDays * DAY);
    const local = new Date(now.getTime() - 3 * 3_600_000);
    const monthStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, 3, 0, 0));
    const dayOfMonth = local.getUTCDate();
    const daysInMonth = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
    const month = monthKey(now);
    const [orderRows, inboxRows, goalRows, reading] = await Promise.all([
      db.$queryRawUnsafe<Array<{ at: Date; segment: string | null; partner: boolean; web: boolean; kg: number; revenue: number; city: string | null; product: string | null }>>(
        `SELECT o."orderedAt" AS at,c.segment,NULLIF(TRIM(c.city),'') AS city,COALESCE(bp.name,i."productName") AS product,
                (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                          WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
                 OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS partner,
                (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS web,
                (i.quantity*COALESCE(v."netWeightGrams",0)/1000.0)::float AS kg,i."totalAmount"::float AS revenue
           FROM "SalesOrderItem" i JOIN "SalesOrder" o ON o.id=i."salesOrderId" JOIN "Customer" c ON c.id=o."customerId"
           LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId"
           LEFT JOIN "Product" p ON p.id=v."productId"
           LEFT JOIN "Product" bp ON bp.id=COALESCE(p."baseCoffeeProductId",p.id)
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND ${NOT_INTERNAL}`,
        companyId, new Date(Math.min(d60.getTime(), monthStart.getTime())),
      ),
      db.$queryRawUnsafe<Array<{ at: Date; title: string | null; quantity: number; gross: number; first: boolean; city: string | null }>>(
        `SELECT COALESCE(moi."orderedAt",moi."firstSeenAt") AS at,oi->'item'->>'title' AS title,
                (SELECT d.city FROM "MarketplaceOrderDestination" d WHERE d."inboxId"=moi.id) AS city,COALESCE((oi->>'quantity')::numeric,1)::float AS quantity,
                COALESCE(moi."grossAmount",0)::float AS gross,(ordinality=1) AS first
           FROM "MarketplaceOrderInbox" moi,
                jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) WITH ORDINALITY AS t(oi,ordinality)
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2`,
        companyId, new Date(Math.min(d60.getTime(), monthStart.getTime())),
      ).catch(() => []),
      db.$queryRawUnsafe<Array<{ salesTarget: number | null; volumeTargetKg: number | null }>>(
        `SELECT "salesTarget"::float AS "salesTarget","volumeTargetKg"::float AS "volumeTargetKg" FROM "CommandCenterGoal" WHERE "companyId"=$1 AND month=$2`,
        companyId, month,
      ).catch(() => []),
      this.reading(req),
    ]);
    const titleCase = (v: string | null) => (v ? v.trim().toLocaleLowerCase("pt-BR").replace(/(^|\s)\S/g, (m) => m.toLocaleUpperCase("pt-BR")) : null);
    const sales: SaleFact[] = [
      ...orderRows.map((r) => ({ at: new Date(r.at), group: salesGroup({ partnerB2B: r.partner, webStore: r.web, segment: r.segment }) as string, city: titleCase(r.city), product: r.product, kg: r.kg, revenue: r.revenue })),
      ...inboxRows.map((r) => ({ at: new Date(r.at), group: "Mercado Livre", city: titleCase(r.city), product: shortItem(r.title, 1).replace(/^1× /, ""), kg: titleKg(r.title, r.quantity), revenue: r.first ? r.gross : 0 })),
    ];
    const groupNames = [...new Set(sales.map((x) => x.group))].sort();
    const grupo = grupoParam && groupNames.includes(grupoParam) ? grupoParam : null;
    const filters: Filters = { group: grupo, city: cidadeParam?.trim() || null, product: produtoParam?.trim() || null };
    const filtered = Boolean(filters.group || filters.city || filters.product);
    const scoped = applyFilters(sales, filters);
    const facetList = facets(sales.filter((x) => x.at >= d30), filters);
    const byGroup = (from: Date, to: Date): GroupSales[] => {
      const map = new Map<string, GroupSales>();
      for (const s of scoped) {
        if (s.at < from || s.at >= to) continue;
        const g = map.get(s.group) ?? { group: s.group, kg: 0, revenue: 0 };
        g.kg += s.kg; g.revenue += s.revenue;
        map.set(s.group, g);
      }
      return [...map.values()];
    };
    const monthSales = scoped.filter((s) => s.at >= monthStart);
    const monthRevenue = monthSales.reduce((t, s) => t + s.revenue, 0);
    const monthKg = monthSales.reduce((t, s) => t + s.kg, 0);
    // A meta é da empresa toda; com um grupo escolhido, não há meta para comparar.
    const goal = filtered ? { salesTarget: null, volumeTargetKg: null } : goalRows[0] ?? { salesTarget: null, volumeTargetKg: null };
    const cur = reading.current;
    const prev = reading.previous;
    const bridge = priceVolumeMix(byGroup(d60, d30), byGroup(d30, new Date(now.getTime() + DAY)));
    const unit = unitEconomics({ kg: cur.kg, pricePerKg: cur.pricePerKg, costPerKg: cur.costPerKg, marginPerKg: cur.marginPerKg, profit: cur.profit, lossPercent: cur.lossPercent, greenCostPerKg: reading.ahead.greenCostPerKg });
    const volumePlan = planActualForecast(monthKg, goal.volumeTargetKg, dayOfMonth, daysInMonth);
    const bottleneck = monthBottleneck({
      priceEffect: bridge.price, mixEffect: bridge.mix, volumeGapKg: volumePlan.gap, marginPerKg: unit.marginPerKg,
      lossPercent: cur.lossPercent, lossReference: 17, kg: cur.kg, greenCostPerKg: unit.greenCostPerKg, greenDays: reading.ahead.green.days,
    });
    return {
      generatedAt: now.toISOString(),
      window: { days: windowDays, from: d30.toISOString(), previousFrom: d60.toISOString() },
      filter: { group: grupo, city: filters.city, product: filters.product, groups: groupNames, facets: facetList },
      bridge,
      unit,
      bottleneck: filtered ? null : bottleneck,
      actions: (reading.actions as Array<{ key: string; title: string; why: string; how: string; who: string; when: string; impact: number | null; impactLabel: string; link: string; status: string }>).slice(0, 6),
      month: { key: month, dayOfMonth, daysInMonth },
      plan: {
        revenue: planActualForecast(monthRevenue, goal.salesTarget, dayOfMonth, daysInMonth),
        volumeKg: volumePlan,
        marginPercent: { actual: cur.marginPercent, previous: prev.marginPercent, target: null },
        lossPercent: { actual: cur.lossPercent, previous: prev.lossPercent, reference: 17 },
        green: { days: reading.ahead.green.days, runOutAt: reading.ahead.green.runOutAt, buyBy: reading.ahead.green.buyBy, availableKg: reading.ahead.green.availableKg, healthyDays: 45 },
      },
    };
  }

  /** Painéis de Vendas, Caixa e Operação. */
  @Get("panels")
  @Header("Cache-Control", "private, no-store")
  async panels(@Req() req: Request, @Query("days") daysParam?: string) {
    const { companyId } = await this.actor(req);
    const days = [30, 90, 365].includes(Number(daysParam)) ? Number(daysParam) : 90;
    const db = this.database;
    const now = new Date();
    const since = new Date(now.getTime() - days * DAY);
    const sixMonths = new Date(now.getTime() - 185 * DAY);
    const [months, mpMonths, channels, cities, weekdays, sellers, ar, aging, weeks, received, payers, roastMonths, green, green30, lead, onTime, open, finished] = await Promise.all([
      db.$queryRawUnsafe<Array<{ month: string; revenue: number; orders: number; clients: number }>>(
        `SELECT to_char((o."orderedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS month,SUM(o."totalAmount")::float AS revenue,
                COUNT(*)::int AS orders,COUNT(DISTINCT o."customerId")::int AS clients
           FROM "SalesOrder" o WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY 1 ORDER BY 1`,
        companyId, sixMonths,
      ),
      db.$queryRawUnsafe<Array<{ month: string; revenue: number; orders: number }>>(
        `SELECT to_char((COALESCE(moi."orderedAt",moi."firstSeenAt") AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS month,
                SUM(COALESCE(moi."grossAmount",0))::float AS revenue,COUNT(*)::int AS orders
           FROM "MarketplaceOrderInbox" moi WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2 GROUP BY 1 ORDER BY 1`,
        companyId, sixMonths,
      ).catch(() => []),
      db.$queryRawUnsafe<Array<{ segment: string | null; partnerB2B: boolean; webStore: boolean; marketplace: boolean; revenue: number; orders: number }>>(
        `SELECT c.segment,
                (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                          WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
                 OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS "partnerB2B",
                (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS "webStore", false AS marketplace,
                SUM(o."totalAmount")::float AS revenue,COUNT(*)::int AS orders
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY 1,2,3
         UNION ALL
         SELECT NULL,false,false,true,SUM(COALESCE(moi."grossAmount",0))::float,COUNT(*)::int
           FROM "MarketplaceOrderInbox" moi
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2`,
        companyId, since,
      ),
      db.$queryRawUnsafe<Array<{ city: string | null; state: string | null; customerId: string; amount: number }>>(
        `SELECT c.city,c.state,o."customerId",SUM(o."totalAmount")::float AS amount
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY c.city,c.state,o."customerId"`,
        companyId, since,
      ),
      db.$queryRawUnsafe<Array<{ dow: number; amount: number; orders: number }>>(
        `SELECT EXTRACT(DOW FROM (o."orderedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::int AS dow,SUM(o."totalAmount")::float AS amount,COUNT(*)::int AS orders
           FROM "SalesOrder" o WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY 1`,
        companyId, since,
      ),
      db.$queryRawUnsafe<Array<{ name: string; revenue: number; orders: number }>>(
        `SELECT COALESCE(sp.name,'Equipe Bispo') AS name,SUM(o."totalAmount")::float AS revenue,COUNT(*)::int AS orders
           FROM "SalesOrder" o LEFT JOIN "StorefrontPartner" sp ON sp.id=o."createdByStorefrontPartnerId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
          GROUP BY 1 ORDER BY 2 DESC`,
        companyId, since,
      ),
      db.$queryRawUnsafe<Array<{ open: number; titles: number; overdue: number; daysToCash: number | null; onTimeShare: number | null }>>(
        `SELECT COALESCE(SUM("openAmount") FILTER (WHERE status::text IN ('OPEN','OVERDUE','PARTIALLY_PAID') AND "openAmount">0),0)::float AS open,
                COUNT(*) FILTER (WHERE status::text IN ('OPEN','OVERDUE','PARTIALLY_PAID') AND "openAmount">0)::int AS titles,
                COALESCE(SUM("openAmount") FILTER (WHERE status::text IN ('OPEN','OVERDUE','PARTIALLY_PAID') AND "openAmount">0 AND "dueDate"<date_trunc('day',NOW())),0)::float AS overdue,
                AVG(EXTRACT(EPOCH FROM ("paymentDate"-"issueDate"))/86400) FILTER (WHERE status::text='PAID' AND "paymentDate">=$2)::float AS "daysToCash",
                (100.0*COUNT(*) FILTER (WHERE status::text='PAID' AND "paymentDate">=$2 AND "paymentDate"::date<="dueDate"::date)
                  /NULLIF(COUNT(*) FILTER (WHERE status::text='PAID' AND "paymentDate">=$2),0))::float AS "onTimeShare"
           FROM "AccountsReceivable" WHERE "companyId"=$1`,
        companyId, new Date(now.getTime() - 180 * DAY),
      ),
      db.$queryRawUnsafe<Array<{ bucket: string; amount: number; titles: number }>>(
        `SELECT CASE WHEN "dueDate"::date>=CURRENT_DATE THEN 'a vencer' WHEN CURRENT_DATE-"dueDate"::date<=7 THEN '1 a 7 dias'
                     WHEN CURRENT_DATE-"dueDate"::date<=30 THEN '8 a 30 dias' ELSE 'mais de 30 dias' END AS bucket,
                SUM("openAmount")::float AS amount,COUNT(*)::int AS titles
           FROM "AccountsReceivable" WHERE "companyId"=$1 AND status::text IN ('OPEN','OVERDUE','PARTIALLY_PAID') AND "openAmount">0 GROUP BY 1`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ week: string; amount: number; titles: number }>>(
        `SELECT to_char(date_trunc('week',"dueDate"),'YYYY-MM-DD') AS week,SUM("openAmount")::float AS amount,COUNT(*)::int AS titles
           FROM "AccountsReceivable" WHERE "companyId"=$1 AND status::text IN ('OPEN','OVERDUE','PARTIALLY_PAID') AND "openAmount">0
            AND "dueDate">=date_trunc('week',NOW()) AND "dueDate"<date_trunc('week',NOW())+interval '6 weeks' GROUP BY 1 ORDER BY 1`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ month: string; amount: number }>>(
        `SELECT to_char(("occurredAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS month,SUM(amount)::float AS amount
           FROM "FinancialTransaction" WHERE "companyId"=$1 AND type::text='RECEIPT' AND "occurredAt">=$2 GROUP BY 1 ORDER BY 1`,
        companyId, sixMonths,
      ),
      db.$queryRawUnsafe<Array<{ id: string; name: string; days: number; titles: number; total: number }>>(
        `SELECT c.id,c.name,AVG(EXTRACT(EPOCH FROM (ar."paymentDate"-ar."dueDate"))/86400)::float AS days,COUNT(*)::int AS titles,SUM(ar.amount)::float AS total
           FROM "AccountsReceivable" ar JOIN "Customer" c ON c.id=ar."customerId"
          WHERE ar."companyId"=$1 AND ar.status::text='PAID' AND ar."paymentDate">=$2
          GROUP BY c.id,c.name ORDER BY ABS(AVG(EXTRACT(EPOCH FROM (ar."paymentDate"-ar."dueDate"))/86400)) DESC LIMIT 8`,
        companyId, new Date(now.getTime() - 180 * DAY),
      ),
      db.$queryRawUnsafe<Array<{ month: string; batches: number; green: number; roasted: number }>>(
        `SELECT to_char((b."completedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') AS month,COUNT(*)::int AS batches,
                SUM(b."greenInputKg")::float AS green,SUM(b."roastedOutputKg")::float AS roasted
           FROM "ProductionBatch" b WHERE b."companyId"=$1 AND b."completedAt">=$2 GROUP BY 1 ORDER BY 1`,
        companyId, sixMonths,
      ),
      db.$queryRawUnsafe<Array<{ available: number; lots: number }>>(
        `SELECT COALESCE(SUM("currentWeightKg"-"reservedWeightKg"),0)::float AS available,COUNT(*)::int AS lots
           FROM "CoffeeLot" WHERE "companyId"=$1 AND status::text='APPROVED' AND "currentWeightKg">0`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ green: number }>>(
        `SELECT COALESCE(SUM("greenInputKg"),0)::float AS green FROM "ProductionBatch" WHERE "companyId"=$1 AND "completedAt">=$2`,
        companyId, new Date(now.getTime() - 30 * DAY),
      ),
      db.$queryRawUnsafe<Array<{ median: number | null; n: number }>>(
        `SELECT (percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM ("deliveredAt"-"orderedAt"))/86400))::float AS median,COUNT(*)::int AS n
           FROM "SalesOrder" WHERE "companyId"=$1 AND "orderType"='COMMERCIAL' AND "deliveredAt">=$2`,
        companyId, since,
      ),
      db.$queryRawUnsafe<Array<{ total: number; onTime: number; batched: number }>>(
        `WITH d AS (SELECT "deliveredAt","expectedDeliveryDate" FROM "SalesOrder"
                     WHERE "companyId"=$1 AND "orderType"='COMMERCIAL' AND "deliveredAt">=$2 AND "expectedDeliveryDate" IS NOT NULL)
         SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE "deliveredAt"::date<="expectedDeliveryDate"::date)::int AS "onTime",
                COUNT(*) FILTER (WHERE (SELECT COUNT(*) FROM d d2 WHERE d2."deliveredAt"::date=d."deliveredAt"::date)>=4)::int AS batched FROM d`,
        companyId, since,
      ),
      db.$queryRawUnsafe<Array<{ status: string; orders: number; late: number }>>(
        `SELECT status::text AS status,COUNT(*)::int AS orders,COUNT(*) FILTER (WHERE "expectedDeliveryDate"::date<CURRENT_DATE)::int AS late
           FROM "SalesOrder" WHERE "companyId"=$1 AND "orderType"='COMMERCIAL'
            AND status::text IN ('CONFIRMED','RESERVED','IN_PRODUCTION','PICKING','READY_TO_SHIP','INVOICED','SHIPPED') GROUP BY 1`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ units: number; reserved: number }>>(
        `SELECT COALESCE(SUM("quantityOnHand"),0)::int AS units,COALESCE(SUM("reservedQuantity"),0)::int AS reserved FROM "FinishedProduct" WHERE "companyId"=$1`,
        companyId,
      ),
    ]);

    const cityMap = new Map<string, { name: string; revenue: number; clients: Set<string> }>();
    for (const row of cities) {
      const key = cityKey(row.city, row.state);
      if (!key) continue;
      const entry = cityMap.get(key) ?? { name: cityLabel(row.city ?? ""), revenue: 0, clients: new Set<string>() };
      entry.revenue += row.amount;
      entry.clients.add(row.customerId);
      cityMap.set(key, entry);
    }
    const monthSet = [...new Set([...months.map((m) => m.month), ...mpMonths.map((m) => m.month)])].sort();
    const greenAvailable = green[0]?.available ?? 0;
    const coverage = greenCoverage(greenAvailable, green30[0]?.green ?? 0, now);
    const statusOrder = ["CONFIRMED", "RESERVED", "IN_PRODUCTION", "PICKING", "READY_TO_SHIP", "INVOICED", "SHIPPED"];
    const ot = onTime[0] ?? { total: 0, onTime: 0, batched: 0 };
    return {
      period: { days, since: since.toISOString() },
      sales: {
        months: monthSet.map((month) => ({
          month,
          direct: Math.round(months.find((m) => m.month === month)?.revenue ?? 0),
          marketplace: Math.round(mpMonths.find((m) => m.month === month)?.revenue ?? 0),
          orders: (months.find((m) => m.month === month)?.orders ?? 0) + (mpMonths.find((m) => m.month === month)?.orders ?? 0),
          clients: months.find((m) => m.month === month)?.clients ?? 0,
        })),
        channels: groupSales(channels).map((c) => ({ name: c.name, revenue: Math.round(c.revenue), orders: c.orders })),
        cities: [...cityMap.values()].map((c) => ({ name: c.name, revenue: Math.round(c.revenue), clients: c.clients.size })).sort((a, b) => b.revenue - a.revenue).slice(0, 8),
        weekdays: WEEKDAYS.map((label, dow) => ({ label, amount: Math.round(weekdays.find((w) => w.dow === dow)?.amount ?? 0), orders: weekdays.find((w) => w.dow === dow)?.orders ?? 0 })),
        sellers: sellers.map((s) => ({ name: s.name, revenue: Math.round(s.revenue), orders: s.orders })),
      },
      cash: {
        open: Math.round(ar[0]?.open ?? 0),
        titles: ar[0]?.titles ?? 0,
        overdue: Math.round(ar[0]?.overdue ?? 0),
        daysToCash: ar[0]?.daysToCash != null ? Math.round(ar[0].daysToCash * 10) / 10 : null,
        onTimeShare: ar[0]?.onTimeShare != null ? Math.round(ar[0].onTimeShare) : null,
        aging: ["a vencer", "1 a 7 dias", "8 a 30 dias", "mais de 30 dias"].map((bucket) => ({ bucket, amount: Math.round(aging.find((a) => a.bucket === bucket)?.amount ?? 0), titles: aging.find((a) => a.bucket === bucket)?.titles ?? 0 })),
        weeks: Array.from({ length: 6 }, (_, i) => {
          const monday = new Date(now);
          monday.setUTCHours(0, 0, 0, 0);
          monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) + i * 7);
          const key = monday.toISOString().slice(0, 10);
          const found = weeks.find((w) => w.week === key);
          return { week: key, amount: Math.round(found?.amount ?? 0), titles: found?.titles ?? 0 };
        }),
        received: received.map((r) => ({ month: r.month, amount: Math.round(r.amount) })),
        payers: payers.map((p) => ({ id: p.id, name: p.name, days: Math.round(p.days * 10) / 10, titles: p.titles, total: Math.round(p.total) })),
      },
      operations: {
        roasts: roastMonths.map((r) => ({ month: r.month, batches: r.batches, green: Math.round(r.green * 10) / 10, roasted: Math.round(r.roasted * 10) / 10, lossPercent: r.green > 0 ? Math.round((1 - r.roasted / r.green) * 1000) / 10 : null })),
        green: { ...coverage, lots: green[0]?.lots ?? 0, consumed30: Math.round((green30[0]?.green ?? 0) * 10) / 10 },
        leadTimeDays: lead[0]?.median != null ? Math.round(lead[0].median * 10) / 10 : null,
        delivered: lead[0]?.n ?? 0,
        onTime: { total: ot.total, onTime: ot.onTime, batchedShare: ot.total ? Math.round((ot.batched / ot.total) * 100) : 0 },
        open: statusOrder.map((status) => ({ status, orders: open.find((o) => o.status === status)?.orders ?? 0, late: open.find((o) => o.status === status)?.late ?? 0 })).filter((o) => o.orders > 0),
        finished: finished[0] ?? { units: 0, reserved: 0 },
      },
    };
  }

  /** Status de uma ação do plano (a fazer, fazendo, feita, descartada). */
  @Put("actions")
  async setAction(@Req() req: Request, @Body() body: { actionKey?: unknown; status?: unknown; title?: unknown }) {
    const actor = await this.actor(req);
    const actionKey = String(body?.actionKey ?? "").trim();
    const status = String(body?.status ?? "").toUpperCase();
    if (!/^[A-Z_]+(:[A-Za-z0-9_-]+)?$/.test(actionKey) || actionKey.length > 120) throw new BadRequestException("Ação inválida.");
    if (!(ACTION_STATUSES as readonly string[]).includes(status)) throw new BadRequestException("Status inválido.");
    const title = typeof body?.title === "string" ? body.title.slice(0, 200) : null;
    await this.database.$executeRawUnsafe(
      `INSERT INTO "BiActionStatus" ("companyId",month,"actionKey",status,title,"updatedById","updatedByName","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
       ON CONFLICT ("companyId",month,"actionKey") DO UPDATE
         SET status=EXCLUDED.status,title=COALESCE(EXCLUDED.title,"BiActionStatus".title),
             "updatedById"=EXCLUDED."updatedById","updatedByName"=EXCLUDED."updatedByName","updatedAt"=NOW()`,
      actor.companyId, monthKey(new Date()), actionKey, status, title, actor.id, actor.name,
    );
    return { ok: true, actionKey, status };
  }
}
