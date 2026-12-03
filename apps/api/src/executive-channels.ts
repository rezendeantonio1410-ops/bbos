import type { Period } from "@bbos/shared";
import { groupSales, salesGroup, type SalesGroup } from "./sales-group";

/**
 * Vendas de todos os canais (pedidos do BBOS + Mercado Livre) para o Painel
 * executivo, com a MESMA conta da Central: dias de São Paulo, e o período
 * anterior comparado até o mesmo ponto (mês passado do dia 1 até o dia de hoje).
 */
export type ChannelRow = { day: string; partnerB2B: boolean; webStore: boolean; marketplace: boolean; segment: string | null; revenue: number; orders: number };

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;
const addDays = (day: string, n: number) => iso(new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY));
const lastDayOf = (year: number, month0: number) => new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();

/** Data de hoje em São Paulo (AAAA-MM-DD). */
export const saoPauloToday = (now = new Date()) => iso(new Date(now.getTime() - 3 * 3_600_000));

/** Primeiro e último dia (inclusive) do período atual e do anterior, em dias de São Paulo. */
export function channelWindows(period: Period, today: string) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const d = Number(today.slice(8, 10));
  if (period === "day") return { from: today, to: today, prevFrom: addDays(today, -1), prevTo: addDays(today, -1) };
  if (period === "week") return { from: addDays(today, -6), to: today, prevFrom: addDays(today, -13), prevTo: addDays(today, -7) };
  if (period === "year") {
    const prevDay = Math.min(d, lastDayOf(y - 1, m));
    return { from: `${y}-01-01`, to: today, prevFrom: `${y - 1}-01-01`, prevTo: iso(new Date(Date.UTC(y - 1, m, prevDay))) };
  }
  const pm = new Date(Date.UTC(y, m - 1, 1));
  const prevDay = Math.min(d, lastDayOf(pm.getUTCFullYear(), pm.getUTCMonth()));
  return { from: today.slice(0, 8) + "01", to: today, prevFrom: iso(pm), prevTo: iso(new Date(Date.UTC(pm.getUTCFullYear(), pm.getUTCMonth(), prevDay))) };
}

export function buildChannels(rows: ChannelRow[], period: Period, today: string) {
  const w = channelWindows(period, today);
  const cur = rows.filter((r) => r.day >= w.from && r.day <= w.to);
  const prev = rows.filter((r) => r.day >= w.prevFrom && r.day <= w.prevTo);
  const groups = groupSales(cur);
  const prevByGroup = new Map<SalesGroup, number>();
  for (const r of prev) prevByGroup.set(salesGroup(r), (prevByGroup.get(salesGroup(r)) ?? 0) + Number(r.revenue || 0));
  const revenue = cur.reduce((s, r) => s + Number(r.revenue || 0), 0);
  const previousRevenue = prev.reduce((s, r) => s + Number(r.revenue || 0), 0);
  const orders = cur.reduce((s, r) => s + Number(r.orders || 0), 0);

  // Curva acumulada: um ponto por dia do período (no ano, um por mês).
  const byYearMonth = period === "year";
  const span = byYearMonth ? Number(today.slice(5, 7)) : Math.round((Date.parse(w.to) - Date.parse(w.from)) / DAY) + 1;
  const index = (day: string, from: string) => (byYearMonth ? Number(day.slice(5, 7)) - 1 : Math.round((Date.parse(day) - Date.parse(from)) / DAY));
  const curve = (list: ChannelRow[], from: string) => {
    const per = new Array<number>(span).fill(0);
    for (const r of list) {
      const i = index(r.day, from);
      if (i >= 0 && i < span) per[i] = (per[i] ?? 0) + Number(r.revenue || 0);
    }
    let run = 0;
    return per.map((v) => (run += v));
  };
  const now = curve(cur, w.from);
  const before = curve(prev, w.prevFrom);
  return {
    unit: byYearMonth ? "mês" : "dia",
    revenue: round2(revenue),
    previousRevenue: round2(previousRevenue),
    growthPercent: previousRevenue > 0 ? round2(((revenue - previousRevenue) / previousRevenue) * 100) : null,
    orders,
    averageTicket: orders ? round2(revenue / orders) : 0,
    groups: groups.map((g) => ({ name: g.name, revenue: round2(g.revenue), orders: g.orders, previousRevenue: round2(prevByGroup.get(g.name) ?? 0) })),
    cumulative: now.map((v, i) => ({ day: byYearMonth ? i + 1 : Number(addDays(w.from, i).slice(8, 10)), current: round2(v), previous: round2(before[i] ?? 0) })),
  };
}
export type ExecutiveChannels = ReturnType<typeof buildChannels>;
