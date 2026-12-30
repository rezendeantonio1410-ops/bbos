/**
 * Relatório de vendas por vendedor e canal. Funções puras: recebem os pedidos
 * já lidos do banco e devolvem as linhas do relatório, sem acessar o banco.
 */

export type ReportPeriod = "week" | "month" | "quarter" | "year";

export type ReportOrder = {
  orderId: string;
  /** Dono da venda: id do vendedor/parceiro ou um canal fixo (ver OWNER_*). */
  ownerKey: string;
  customerId: string | null;
  customerName: string | null;
  city: string | null;
  day: string; // AAAA-MM-DD (São Paulo)
  revenue: number;
  kg: number;
};

export const OWNER_DIRECT = "direct";
export const OWNER_MARKETPLACE = "marketplace";
export const OWNER_WEB = "web";

export type ReportOwner = { key: string; name: string; kind: "seller" | "distributor" | "direct" | "marketplace" | "web"; portfolioSize?: number };

export type PeriodRange = { from: string; to: string; label: string; days: number; elapsed: number; months: string[] };

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function monthsBetween(from: string, to: string) {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endKey = to.slice(0, 7);
  for (;;) {
    const key = `${y}-${pad(m)}`;
    out.push(key);
    if (key >= endKey) break;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/** Período que contém `ref` (AAAA-MM-DD) e quantos dias dele já passaram até `today`. */
export function periodRange(period: ReportPeriod, ref: string, today: string): PeriodRange {
  const y = Number(ref.slice(0, 4));
  const m = Number(ref.slice(5, 7)) - 1;
  const d = Number(ref.slice(8, 10));
  let start: Date;
  let end: Date;
  let label: string;
  if (period === "week") {
    const base = utc(y, m, d);
    const dow = (base.getUTCDay() + 6) % 7;
    start = utc(y, m, d - dow);
    end = utc(y, m, d - dow + 6);
    label = `semana de ${pad(start.getUTCDate())}/${pad(start.getUTCMonth() + 1)}`;
  } else if (period === "quarter") {
    const q = Math.floor(m / 3);
    start = utc(y, q * 3, 1);
    end = utc(y, q * 3 + 3, 0);
    label = `${q + 1}º trimestre de ${y}`;
  } else if (period === "year") {
    start = utc(y, 0, 1);
    end = utc(y, 11, 31);
    label = String(y);
  } else {
    start = utc(y, m, 1);
    end = utc(y, m + 1, 0);
    label = `${MONTHS[m]} de ${y}`;
  }
  const from = iso(start);
  const to = iso(end);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const elapsed = today < from ? 0 : today > to ? days : Math.round((utc(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10))).getTime() - start.getTime()) / 86_400_000) + 1;
  return { from, to, label, days, elapsed, months: monthsBetween(from, to) };
}

/** Período anterior equivalente; se o atual está em andamento, só os mesmos dias já passados. */
export function previousRange(period: ReportPeriod, current: PeriodRange): { from: string; to: string; label: string } {
  const y = Number(current.from.slice(0, 4));
  const m = Number(current.from.slice(5, 7)) - 1;
  const d = Number(current.from.slice(8, 10));
  const start =
    period === "week" ? utc(y, m, d - 7) : period === "quarter" ? utc(y, m - 3, 1) : period === "year" ? utc(y - 1, 0, 1) : utc(y, m - 1, 1);
  const fullEnd =
    period === "week" ? utc(y, m, d - 1) : period === "quarter" ? utc(y, m, 0) : period === "year" ? utc(y - 1, 11, 31) : utc(y, m, 0);
  const sameDays = current.elapsed > 0 && current.elapsed < current.days;
  const end = sameDays ? new Date(Math.min(fullEnd.getTime(), start.getTime() + (current.elapsed - 1) * 86_400_000)) : fullEnd;
  const label =
    period === "week" ? "semana anterior" : period === "quarter" ? "trimestre anterior" : period === "year" ? String(y - 1) : MONTHS[start.getUTCMonth()]!;
  return { from: iso(start), to: iso(end), label: sameDays ? `${label} (mesmos dias)` : label };
}

export type ReportRow = {
  key: string;
  name: string;
  kind: ReportOwner["kind"];
  portfolioSize: number | null;
  revenue: number;
  previousRevenue: number;
  orders: number;
  customers: number;
  kg: number;
  ticket: number;
  goal: number | null;
  goalPercent: number | null;
  forecast: number | null;
  change: number | null;
};

export type CustomerLine = { customerId: string; name: string; city: string | null; orders: number; revenue: number; lastOrder: string };

const round = (n: number) => Math.round(n * 100) / 100;

/** Linhas por vendedor/canal, com meta, previsão e comparação. */
export function buildReport(input: {
  owners: ReportOwner[];
  orders: ReportOrder[];
  previous: ReportOrder[];
  goals: Record<string, number>;
  companyGoal: number | null;
  range: PeriodRange;
}) {
  const { range } = input;
  const running = range.elapsed > 0 && range.elapsed < range.days;
  const forecastOf = (value: number) => (running ? round((value / range.elapsed) * range.days) : null);
  const ownersByKey = new Map(input.owners.map((o) => [o.key, o]));
  const keys = new Set<string>([...input.orders.map((o) => o.ownerKey), ...input.previous.map((o) => o.ownerKey)]);
  for (const owner of input.owners) if (owner.kind === "seller" || input.goals[owner.key]) keys.add(owner.key);
  const rows: ReportRow[] = [];
  for (const key of keys) {
    const owner = ownersByKey.get(key) ?? { key, name: key, kind: "direct" as const };
    const mine = input.orders.filter((o) => o.ownerKey === key);
    const revenue = round(mine.reduce((s, o) => s + o.revenue, 0));
    const previousRevenue = round(input.previous.filter((o) => o.ownerKey === key).reduce((s, o) => s + o.revenue, 0));
    const customers = new Set(mine.map((o) => o.customerId ?? o.orderId)).size;
    const goal = input.goals[key] ?? null;
    rows.push({
      key,
      name: owner.name,
      kind: owner.kind,
      portfolioSize: owner.portfolioSize ?? null,
      revenue,
      previousRevenue,
      orders: mine.length,
      customers,
      kg: Math.round(mine.reduce((s, o) => s + o.kg, 0) * 10) / 10,
      ticket: mine.length ? round(revenue / mine.length) : 0,
      goal,
      goalPercent: goal ? Math.round((revenue / goal) * 1000) / 10 : null,
      forecast: forecastOf(revenue),
      change: previousRevenue > 0 ? Math.round(((revenue - previousRevenue) / previousRevenue) * 1000) / 10 : null,
    });
  }
  const order: Record<ReportOwner["kind"], number> = { seller: 0, distributor: 1, direct: 2, marketplace: 3, web: 4 };
  rows.sort((a, b) => order[a.kind] - order[b.kind] || b.revenue - a.revenue);
  const revenue = round(input.orders.reduce((s, o) => s + o.revenue, 0));
  const previousRevenue = round(input.previous.reduce((s, o) => s + o.revenue, 0));
  const totals = {
    revenue,
    previousRevenue,
    orders: input.orders.length,
    customers: new Set(input.orders.map((o) => o.customerId ?? o.orderId)).size,
    kg: Math.round(input.orders.reduce((s, o) => s + o.kg, 0) * 10) / 10,
    ticket: input.orders.length ? round(revenue / input.orders.length) : 0,
    goal: input.companyGoal,
    goalPercent: input.companyGoal ? Math.round((revenue / input.companyGoal) * 1000) / 10 : null,
    forecast: forecastOf(revenue),
    change: previousRevenue > 0 ? Math.round(((revenue - previousRevenue) / previousRevenue) * 1000) / 10 : null,
    expectedPercent: Math.round((range.elapsed / range.days) * 1000) / 10,
  };
  return { rows, totals };
}

/** Clientes de cada dono no período, do maior para o menor. */
export function customersByOwner(orders: ReportOrder[]): Record<string, CustomerLine[]> {
  const out: Record<string, Map<string, CustomerLine>> = {};
  for (const o of orders) {
    if (!o.customerId) continue;
    const map = (out[o.ownerKey] ??= new Map());
    const line = map.get(o.customerId) ?? { customerId: o.customerId, name: o.customerName ?? "Cliente", city: o.city, orders: 0, revenue: 0, lastOrder: o.day };
    line.orders += 1;
    line.revenue = round(line.revenue + o.revenue);
    if (o.day > line.lastOrder) line.lastOrder = o.day;
    map.set(o.customerId, line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, m]) => [k, [...m.values()].sort((a, b) => b.revenue - a.revenue)]));
}

export type HistoryRow = { customerId: string; name: string; city: string | null; ownerKey: string; orders: number; firstOrder: string; lastOrder: string; revenue: number };

export type AttentionItem = { customerId: string; name: string; ownerKey: string; reason: "stale" | "slowing" | "single"; detail: string; action: string };

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/**
 * Clientes que pedem atenção, com a ação sugerida:
 * - parado: comprava e está há 45 a 180 dias sem comprar → agendar visita;
 * - ritmo caiu: o intervalo atual passou de 1,5× o intervalo médio dele → ligar;
 * - pedido único grande no período → propor recorrência.
 */
export function attentionList(history: HistoryRow[], period: ReportOrder[], today: string, limit = 12): AttentionItem[] {
  const items: AttentionItem[] = [];
  const inPeriod = new Map<string, number>();
  for (const o of period) if (o.customerId) inPeriod.set(o.customerId, (inPeriod.get(o.customerId) ?? 0) + 1);
  for (const h of history) {
    const idle = daysBetween(h.lastOrder, today);
    if (idle >= 45 && idle <= 180) {
      items.push({ customerId: h.customerId, name: h.name, ownerKey: h.ownerKey, reason: "stale", detail: `${idle} dias sem comprar`, action: "Agendar visita" });
      continue;
    }
    if (h.orders >= 3) {
      const interval = daysBetween(h.firstOrder, h.lastOrder) / (h.orders - 1);
      if (interval >= 7 && idle > interval * 1.5 && idle < 45) {
        items.push({ customerId: h.customerId, name: h.name, ownerKey: h.ownerKey, reason: "slowing", detail: `comprava a cada ${Math.round(interval)} dias · último há ${idle}`, action: "Ligar esta semana" });
        continue;
      }
    }
    if (h.orders === 1 && inPeriod.get(h.customerId) === 1 && h.revenue >= 1000) {
      items.push({ customerId: h.customerId, name: h.name, ownerKey: h.ownerKey, reason: "single", detail: "primeiro pedido, ainda sem recorrência", action: "Propor recorrência" });
    }
  }
  const weight = { stale: 0, slowing: 1, single: 2 };
  const value = new Map(history.map((h) => [h.customerId, h.revenue]));
  return items.sort((a, b) => weight[a.reason] - weight[b.reason] || (value.get(b.customerId) ?? 0) - (value.get(a.customerId) ?? 0)).slice(0, limit);
}
