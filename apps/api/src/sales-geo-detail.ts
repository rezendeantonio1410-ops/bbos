import { brazilStateCode } from "./sales-map";
import { cityKey } from "./sales-summary";

/**
 * Detalhe de um lugar do mapa de vendas (estado ou cidade): de quais canais,
 * linhas, produtos e tipos de cliente vem a venda, contra o período anterior,
 * e a tendência dos últimos 6 meses. Puro: recebe os itens já lidos.
 */
export type GeoFact = {
  orderId: string;
  customerId: string;
  at: Date;
  revenue: number;
  kg: number;
  state: string | null;
  city: string | null;
  line: string;
  product: string;
  channel: string;
  segment: string;
  /** Primeira compra do cliente (qualquer data), para saber se é novo. */
  firstOrderAt: Date | null;
};

type Slice = { label: string; revenue: number; share: number };
const round2 = (v: number) => Math.round(v * 100) / 100;

function slices(facts: GeoFact[], key: (f: GeoFact) => string, limit: number): Slice[] {
  const total = facts.reduce((t, f) => t + f.revenue, 0);
  const map = new Map<string, number>();
  for (const f of facts) map.set(key(f), (map.get(key(f)) ?? 0) + f.revenue);
  const rows = [...map.entries()].map(([label, revenue]) => ({ label, revenue: round2(revenue), share: total > 0 ? Math.round((revenue / total) * 1000) / 10 : 0 })).sort((a, b) => b.revenue - a.revenue);
  if (rows.length <= limit) return rows;
  const rest = rows.slice(limit - 1);
  const other = rest.reduce((t, r) => t + r.revenue, 0);
  return [...rows.slice(0, limit - 1), { label: "Outros", revenue: round2(other), share: total > 0 ? Math.round((other / total) * 1000) / 10 : 0 }];
}

function totals(facts: GeoFact[]) {
  const revenue = facts.reduce((t, f) => t + f.revenue, 0);
  const orders = new Set(facts.map((f) => f.orderId)).size;
  return { revenue: round2(revenue), orders, customers: new Set(facts.map((f) => f.customerId)).size, volumeKg: Math.round(facts.reduce((t, f) => t + f.kg, 0) * 10) / 10, ticket: orders ? round2(revenue / orders) : 0 };
}

export function buildGeoDetail(all: GeoFact[], where: { state: string; city?: string | null }, window: { start: Date; previousStart: Date; now: Date }) {
  const state = brazilStateCode(where.state);
  const city = where.city ? cityKey(where.city) : null;
  const here = all.filter((f) => brazilStateCode(f.state) === state && (!city || (f.city ? cityKey(f.city) === city : false)));
  const current = here.filter((f) => f.at >= window.start && f.at <= window.now);
  const previous = here.filter((f) => f.at >= window.previousStart && f.at < window.start);
  const cur = totals(current);
  const prev = totals(previous);
  const change = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);
  const customers = new Set(current.map((f) => f.customerId));
  const newCustomers = new Set(current.filter((f) => f.firstOrderAt && f.firstOrderAt >= window.start).map((f) => f.customerId));
  const months: Array<{ key: string; revenue: number }> = [];
  const local = new Date(window.now.getTime() - 3 * 3_600_000);
  for (let i = 5; i >= 0; i -= 1) {
    const key = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - i, 1)).toISOString().slice(0, 7);
    months.push({ key, revenue: round2(here.filter((f) => new Date(f.at.getTime() - 3 * 3_600_000).toISOString().slice(0, 7) === key).reduce((t, f) => t + f.revenue, 0)) });
  }
  return {
    state,
    city: where.city ?? null,
    totals: cur,
    previous: prev,
    change: { revenue: change(cur.revenue, prev.revenue), orders: change(cur.orders, prev.orders), customers: change(cur.customers, prev.customers), ticket: change(cur.ticket, prev.ticket) },
    byChannel: slices(current, (f) => f.channel, 6),
    byLine: slices(current, (f) => f.line, 7),
    byProduct: slices(current, (f) => f.product, 8),
    bySegment: slices(current, (f) => f.segment, 6),
    customers: { total: customers.size, new: newCustomers.size, returning: customers.size - newCustomers.size },
    trend: months,
  };
}
