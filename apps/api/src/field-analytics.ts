import type { daySummary } from "./field-day";

/**
 * Dados do painel de análise da Equipe em campo: trajetos, paradas, clientes e
 * prospects no mapa, cada dia em números e a cobertura por cidade. Função pura;
 * o controlador só lê o banco.
 */
type Summary = ReturnType<typeof daySummary>;
export type AnalyticsDayInput = { startedAt: Date; summary: Summary };
export type AnalyticsCustomer = { id: string; name: string; lat: number; lng: number; city: string | null; segment: string | null; lastOrderAt: Date | null };
export type AnalyticsProspect = { id: string; name: string; lat: number; lng: number; city: string | null; segment: string | null };

const DAY = 86_400_000;
const OVERDUE_DAYS = 45;
const MAX_TRACK_POINTS = 300;
const MAX_CITIES = 12;

const spDate = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
const cityName = (c: string | null) => {
  const t = (c ?? "").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Sem cidade";
};
const cityKey = (c: string | null) => cityName(c).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Afina o trajeto para o mapa: no máximo N pontos, sempre com o primeiro e o último. */
export function thinTrack(path: Array<[number, number]>, max = MAX_TRACK_POINTS) {
  if (path.length <= max) return path;
  const step = (path.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => path[Math.round(i * step)]!);
}

export function buildFieldAnalytics(input: {
  span: number;
  seller: { userId: string; name: string } | null;
  team: Array<{ userId: string; name: string }>;
  days: AnalyticsDayInput[];
  customers: AnalyticsCustomer[];
  prospects: AnalyticsProspect[];
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const visited = new Set<string>();
  const soldByPlace = new Map<string, number>();
  const stops: Array<{ lat: number; lng: number; minutes: number; start: string; place: { id: string; name: string; kind: "CUSTOMER" | "PROSPECT" } | null; hadOrder: boolean }> = [];
  const tracks: Array<{ date: string; path: Array<[number, number]> }> = [];
  const days = input.days.map(({ startedAt, summary: s }) => {
    const date = spDate(startedAt);
    const daySold = new Map<string, number>();
    for (const stop of s.stops) {
      if (stop.place) {
        visited.add(stop.place.id);
        if (stop.sold > 0) daySold.set(stop.place.id, stop.sold);
      }
      stops.push({ lat: stop.lat, lng: stop.lng, minutes: stop.minutes, start: stop.start, place: stop.place, hadOrder: stop.sold > 0 });
    }
    for (const [id, v] of daySold) soldByPlace.set(id, (soldByPlace.get(id) ?? 0) + v);
    if (s.track.length > 1) tracks.push({ date, path: thinTrack(s.track) });
    return {
      date,
      km: s.km,
      totalMinutes: s.totalMinutes,
      customerMinutes: s.customerMinutes,
      stoppedMinutes: s.stoppedMinutes,
      pauseMinutes: s.pauseMinutes,
      drivingMinutes: s.drivingMinutes,
      stops: s.stops.length,
      visits: s.visits,
      withOrder: s.visitsWithOrder,
      revenue: s.revenue,
    };
  });

  const places = [
    ...input.customers.map((c) => ({
      id: c.id, name: c.name, lat: c.lat, lng: c.lng, city: c.city, segment: c.segment, kind: "CUSTOMER" as const,
      visited: visited.has(c.id), revenue: Math.round(soldByPlace.get(c.id) ?? 0),
      daysSinceOrder: c.lastOrderAt ? Math.max(0, Math.floor((now.getTime() - c.lastOrderAt.getTime()) / DAY)) : null,
    })),
    ...input.prospects.map((p) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, city: p.city, segment: p.segment, kind: "PROSPECT" as const, visited: visited.has(p.id), revenue: 0, daysSinceOrder: null })),
  ];

  const byCity = new Map<string, { city: string; customers: number; customersVisited: number; prospects: number; prospectsVisited: number; revenue: number; overdueCustomers: number }>();
  for (const p of places) {
    const key = cityKey(p.city);
    const row = byCity.get(key) ?? { city: cityName(p.city), customers: 0, customersVisited: 0, prospects: 0, prospectsVisited: 0, revenue: 0, overdueCustomers: 0 };
    if (p.kind === "CUSTOMER") {
      row.customers++;
      if (p.visited) row.customersVisited++;
      if (p.daysSinceOrder !== null && p.daysSinceOrder > OVERDUE_DAYS) row.overdueCustomers++;
      row.revenue += p.revenue;
    } else {
      row.prospects++;
      if (p.visited) row.prospectsVisited++;
    }
    byCity.set(key, row);
  }
  const cities = [...byCity.values()]
    .sort((a, b) => b.revenue - a.revenue || b.customersVisited + b.prospectsVisited - (a.customersVisited + a.prospectsVisited) || b.customers + b.prospects - (a.customers + a.prospects))
    .slice(0, MAX_CITIES);

  return { span: input.span, seller: input.seller, team: input.team, tracks, stops, places, days, cities };
}
export type FieldAnalyticsData = ReturnType<typeof buildFieldAnalytics>;
