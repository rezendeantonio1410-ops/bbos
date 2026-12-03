/**
 * Análise do trabalho em campo a partir do que o BBOS Campo grava (GPS entre
 * Iniciar e Encerrar dia, paradas, visitas e pedidos). Tudo aqui é conta
 * sobre dados reais; nada é inventado. As ferramentas seguem métodos
 * conhecidos:
 * - Gráfico de controle (Shewhart): média ± 2 desvios para ver dias fora do normal.
 * - Pareto (80/20, Juran): poucas cidades/clientes concentram a venda.
 * - Estudo de tempos (Taylor/Gilbreth) e os desperdícios do Lean (muda, Toyota).
 * - Matriz SWOT (FOFA), montada a partir dos números.
 * - Plano 5W2H para cada melhoria sugerida.
 */
export type FieldDayStat = {
  date: string; // AAAA-MM-DD
  km: number;
  totalMinutes: number;
  customerMinutes: number;
  stoppedMinutes: number; // parado fora de cliente/prospect
  pauseMinutes: number; // almoço/pausa marcada
  drivingMinutes: number;
  stops: number; // paradas detectadas pelo GPS
  visits: number; // paradas em cliente ou prospect
  withOrder: number;
  revenue: number;
};
export type FieldCity = { city: string; customers: number; customersVisited: number; prospects: number; prospectsVisited: number; revenue: number; overdueCustomers: number };
export type FieldStop = { lat: number; lng: number; minutes: number; start: string; place: { id: string; name: string; kind: "CUSTOMER" | "PROSPECT" } | null; hadOrder: boolean };
export type FieldPlace = { id: string; name: string; lat: number; lng: number; city: string | null; visited: boolean; kind: "CUSTOMER" | "PROSPECT"; segment?: string | null; revenue?: number; daysSinceOrder?: number | null };
export type FieldAnalytics = {
  span: number;
  seller: { userId: string; name: string } | null;
  team: Array<{ userId: string; name: string }>;
  tracks: Array<{ date: string; path: Array<[number, number]> }>;
  stops: FieldStop[];
  places: FieldPlace[];
  days: FieldDayStat[];
  cities: FieldCity[];
};

const sum = (list: number[]) => list.reduce((s, v) => s + v, 0);
const round = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

/** Média, desvio e limites (±2σ) de uma série diária; marca os dias fora dos limites. */
export function controlChart(values: number[]) {
  if (!values.length) return { mean: 0, sd: 0, upper: 0, lower: 0, out: [] as number[] };
  const mean = sum(values) / values.length;
  const sd = values.length > 1 ? Math.sqrt(sum(values.map((v) => (v - mean) ** 2)) / (values.length - 1)) : 0;
  const upper = mean + 2 * sd;
  const lower = Math.max(0, mean - 2 * sd);
  return { mean: round(mean, 1), sd: round(sd, 1), upper: round(upper, 1), lower: round(lower, 1), out: values.map((v, i) => (sd > 0 && (v > upper || v < lower) ? i : -1)).filter((i) => i >= 0) };
}

/** Pareto: itens em ordem, % acumulado e quantos fazem 80% do total. */
export function pareto<T extends { value: number }>(items: T[]) {
  const sorted = [...items].filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = sum(sorted.map((i) => i.value));
  let run = 0;
  const rows = sorted.map((i) => ({ ...i, share: total ? (i.value / total) * 100 : 0, cumulative: total ? ((run += i.value) / total) * 100 : 0 }));
  const vital = rows.findIndex((r) => r.cumulative >= 80) + 1;
  return { rows, total, vital: vital || rows.length };
}

export function totals(days: FieldDayStat[]) {
  const t = {
    km: sum(days.map((d) => d.km)), totalMinutes: sum(days.map((d) => d.totalMinutes)), customerMinutes: sum(days.map((d) => d.customerMinutes)),
    stoppedMinutes: sum(days.map((d) => d.stoppedMinutes)), pauseMinutes: sum(days.map((d) => d.pauseMinutes)), drivingMinutes: sum(days.map((d) => d.drivingMinutes)),
    stops: sum(days.map((d) => d.stops)), visits: sum(days.map((d) => d.visits)), withOrder: sum(days.map((d) => d.withOrder)), revenue: sum(days.map((d) => d.revenue)),
  };
  const hours = t.totalMinutes / 60;
  return {
    ...t,
    days: days.length,
    revenuePerKm: t.km > 0 ? t.revenue / t.km : null,
    revenuePerHour: hours > 0 ? t.revenue / hours : null,
    visitsPerDay: days.length ? t.visits / days.length : 0,
    conversion: t.visits ? (t.withOrder / t.visits) * 100 : null,
    customerShare: t.totalMinutes ? (t.customerMinutes / t.totalMinutes) * 100 : null,
    kmPerVisit: t.visits ? t.km / t.visits : null,
  };
}

/** Os desperdícios do Lean aplicados ao campo, medidos em minutos ou casos. */
export function fieldWaste(days: FieldDayStat[], stops: FieldStop[]) {
  const t = totals(days);
  const repeatNoOrder = (() => {
    const by = new Map<string, number>();
    for (const s of stops) if (s.place && !s.hadOrder) by.set(s.place.id, (by.get(s.place.id) ?? 0) + 1);
    return [...by.values()].filter((n) => n >= 2).length;
  })();
  const shortStops = stops.filter((s) => s.place && s.minutes < 8).length;
  return [
    { key: "transporte", name: "Deslocamento", japanese: "運搬 unpan", value: t.drivingMinutes, unit: "min", hint: "tempo dirigindo; rotas por bairro reduzem", share: t.totalMinutes ? (t.drivingMinutes / t.totalMinutes) * 100 : 0 },
    { key: "espera", name: "Espera", japanese: "手待ち temachi", value: t.stoppedMinutes, unit: "min", hint: "parado fora de cliente; encaixe uma visita perto", share: t.totalMinutes ? (t.stoppedMinutes / t.totalMinutes) * 100 : 0 },
    { key: "retrabalho", name: "Retrabalho", japanese: "手直し tenaoshi", value: repeatNoOrder, unit: "clientes", hint: "visitados 2+ vezes sem pedido", share: null as number | null },
    { key: "movimento", name: "Movimento inútil", japanese: "動作 dōsa", value: shortStops, unit: "paradas", hint: "paradas de menos de 8 min em cliente (ninguém atendeu?)", share: null as number | null },
  ];
}

export type SwotItem = { text: string; evidence: string };
/** SWOT montado só com os números: cada frase vem com a prova. */
export function fieldSwot(days: FieldDayStat[], cities: FieldCity[], stops: FieldStop[]) {
  const t = totals(days);
  const s: SwotItem[] = [], w: SwotItem[] = [], o: SwotItem[] = [], th: SwotItem[] = [];
  if (t.customerShare !== null) (t.customerShare >= 40 ? s : w).push({ text: t.customerShare >= 40 ? "Boa parte do dia é com cliente" : "Pouco tempo com cliente", evidence: `${round(t.customerShare)}% do tempo em campo` });
  if (t.conversion !== null) (t.conversion >= 30 ? s : w).push({ text: t.conversion >= 30 ? "Visitas viram pedido" : "Poucas visitas viram pedido", evidence: `${t.withOrder} de ${t.visits} visitas com pedido (${round(t.conversion)}%)` });
  if (t.revenuePerKm !== null) (t.revenuePerKm >= 20 ? s : w).push({ text: t.revenuePerKm >= 20 ? "Cada km rende bem" : "Cada km rende pouco", evidence: `R$ ${round(t.revenuePerKm)} por km` });
  if (t.totalMinutes && t.stoppedMinutes / t.totalMinutes > 0.1) w.push({ text: "Tempo parado fora de cliente", evidence: `${round(t.stoppedMinutes / 60, 1)} h no período` });
  const open = [...cities].sort((a, b) => b.prospects - b.prospectsVisited - (a.prospects - a.prospectsVisited));
  for (const c of open.slice(0, 2)) if (c.prospects - c.prospectsVisited > 0) o.push({ text: `Prospects sem visita em ${c.city}`, evidence: `${c.prospects - c.prospectsVisited} de ${c.prospects}` });
  const late = cities.reduce((n, c) => n + c.overdueCustomers, 0);
  if (late) o.push({ text: "Clientes no ponto de recompra", evidence: `${late} sem pedido há mais de 45 dias` });
  const p = pareto(cities.map((c) => ({ name: c.city, value: c.revenue })));
  if (p.rows[0] && p.rows[0].share >= 60) th.push({ text: `Venda concentrada em ${p.rows[0].name}`, evidence: `${round(p.rows[0].share)}% do vendido no campo` });
  const notVisited = cities.reduce((n, c) => n + (c.customers - c.customersVisited), 0);
  if (notVisited > 0) th.push({ text: "Clientes sem visita no período", evidence: `${notVisited} clientes — risco de perder para a concorrência` });
  const control = controlChart(days.map((d) => (d.km ? d.revenue / d.km : 0)));
  if (control.sd > control.mean && days.length >= 3) th.push({ text: "Resultado muito irregular de um dia para outro", evidence: `R$/km varia ±${round(control.sd)} em torno de ${round(control.mean)}` });
  void stops;
  return { strengths: s, weaknesses: w, opportunities: o, threats: th };
}

export type Plan5w2h = { what: string; why: string; where: string; when: string; who: string; how: string; howMuch: string };
/** Plano de ação 5W2H a partir dos pontos fracos e oportunidades encontrados. */
export function fieldPlan(days: FieldDayStat[], cities: FieldCity[], stops: FieldStop[], seller: string): Plan5w2h[] {
  const t = totals(days);
  const plan: Plan5w2h[] = [];
  const open = [...cities].sort((a, b) => b.prospects - b.prospectsVisited - (a.prospects - a.prospectsVisited))[0];
  if (open && open.prospects - open.prospectsVisited > 0) {
    plan.push({ what: `Visitar prospects de ${open.city}`, why: `${open.prospects - open.prospectsVisited} prospects nunca visitados`, where: open.city, when: "próximas 2 semanas", who: seller, how: "agrupar por bairro em 1 dia de rota", howMuch: "só o combustível da rota" });
  }
  if (t.totalMinutes && t.stoppedMinutes / t.totalMinutes > 0.1) {
    plan.push({ what: "Encaixar visitas nas paradas", why: `${round(t.stoppedMinutes / 60, 1)} h paradas fora de cliente`, where: "perto das paradas do mapa", when: "a partir de amanhã", who: seller, how: "usar Por perto no celular durante a parada", howMuch: "sem custo" });
  }
  if (t.conversion !== null && t.conversion < 30) {
    plan.push({ what: "Levar oferta pronta em toda visita", why: `só ${round(t.conversion)}% das visitas viram pedido`, where: "clientes com recompra chegando", when: "esta semana", who: seller, how: "abrir a ficha do cliente antes de entrar e propor o pedido de sempre", howMuch: "sem custo" });
  }
  const late = cities.reduce((n, c) => n + c.overdueCustomers, 0);
  if (late) plan.push({ what: "Recuperar clientes parados", why: `${late} clientes sem pedido há mais de 45 dias`, where: "carteira", when: "esta semana", who: seller, how: "ligar antes e marcar a visita", howMuch: "sem custo" });
  void stops;
  return plan.slice(0, 4);
}
