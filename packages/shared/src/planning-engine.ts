/**
 * Motor do Assistente de planejamento. Recalcula tudo na hora (estilo
 * Anaplan): receita por canal e por linha com sazonalidade, margem de
 * contribuição, pessoas (pró-labore + funcionários com encargos e mês de
 * início), despesas fixas, marketing e resultado mês a mês (DRE projetada).
 * Puro: o mesmo cálculo roda na tela e no servidor ao aplicar ao plano.
 */

export type PlanningPerson = { id: string; name: string; role: string; monthlySalary: number; chargesPercent: number; startMonth: number; endMonth?: number | null };
export type PlanningExpense = { id: string; label: string; monthly: number; startMonth?: number };
export type PlanningLine = { key: string; label: string; sharePercent: number; pricePerKg: number | null; marginPercent: number | null };
export type PlanningChannel = { key: string; label: string; sharePercent: number; weights?: number[] | null };

export type PlanningAssumptions = {
  /** "profit": receita calculada para entregar o resultado desejado; "revenue": receita anual digitada. */
  revenueMode: "profit" | "revenue";
  annualRevenue: number;
  desiredMonthlyProfit: number;
  /** Margem de contribuição média (depois de café, torra, embalagem, frete, comissão e impostos), em %. */
  contributionMarginPercent: number;
  proLaboreMonthly: number;
  /** Explicit yearly confirmation; absence of people alone does not prove zero payroll. */
  payrollConfirmedZero?: boolean;
  people: PlanningPerson[];
  expenses: PlanningExpense[];
  marketingMonthly: number;
  marketingPercentOfRevenue: number;
  /** Peso de cada mês (100 = mês médio). 12 valores. */
  seasonality: number[];
  lines: PlanningLine[];
  channels: PlanningChannel[];
  /** Cenário: multiplica a receita e soma pontos à margem (ex.: otimista +10% e +1 p.p.). */
  scenarioRevenueFactor: number;
  scenarioMarginDelta: number;
};

export type PlanningMonth = {
  month: number;
  revenue: number;
  byChannel: Record<string, number>;
  byLine: Record<string, number>;
  kg: number;
  contribution: number;
  people: number;
  proLabore: number;
  expenses: number;
  marketing: number;
  result: number;
};

export type PlanningResult = {
  months: PlanningMonth[];
  totals: { revenue: number; contribution: number; people: number; proLabore: number; expenses: number; marketing: number; result: number; kg: number };
  marginPercent: number;
  breakEvenMonthly: number;
  headcount: number;
  warnings: string[];
};

const round = (value: number) => Math.round(value * 100) / 100;
const clampMonth = (m: number | undefined | null, fallback: number) => (Number.isInteger(m) && (m as number) >= 1 && (m as number) <= 12 ? (m as number) : fallback);

/** Normaliza 12 pesos para somarem 12 (média 1). Pesos ausentes ou inválidos viram 1. */
export function normalizeWeights(weights: number[] | null | undefined): number[] {
  const w = Array.from({ length: 12 }, (_, i) => {
    const v = Number(weights?.[i]);
    return Number.isFinite(v) && v > 0 ? v : 1;
  });
  const sum = w.reduce((t, v) => t + v, 0);
  return w.map((v) => (v * 12) / sum);
}

/** Custo mensal de uma pessoa no mês (1–12), com encargos, respeitando início e fim. */
export function personCost(person: PlanningPerson, month: number): number {
  const start = clampMonth(person.startMonth, 1);
  const end = clampMonth(person.endMonth ?? 12, 12);
  if (month < start || month > end) return 0;
  return Math.max(0, person.monthlySalary) * (1 + Math.max(0, person.chargesPercent) / 100);
}

function fixedCostsYear(a: PlanningAssumptions) {
  let total = 0;
  for (let m = 1; m <= 12; m += 1) {
    total += a.proLaboreMonthly;
    total += a.people.reduce((t, p) => t + personCost(p, m), 0);
    total += a.expenses.reduce((t, e) => t + (m >= clampMonth(e.startMonth, 1) ? Math.max(0, e.monthly) : 0), 0);
    total += Math.max(0, a.marketingMonthly);
  }
  return total;
}

export function computePlan(a: PlanningAssumptions): PlanningResult {
  const warnings: string[] = [];
  const margin = Math.max(0, Math.min(95, a.contributionMarginPercent + (a.scenarioMarginDelta || 0)));
  const marketingPct = Math.max(0, a.marketingPercentOfRevenue || 0);
  const effectiveMargin = margin - marketingPct;
  const fixedYear = fixedCostsYear(a);
  let baseRevenue: number;
  if (a.revenueMode === "profit") {
    if (effectiveMargin <= 0) {
      warnings.push("A margem de contribuição menos o marketing variável está zerada: não há receita que pague os custos.");
      baseRevenue = 0;
    } else {
      baseRevenue = (fixedYear + Math.max(0, a.desiredMonthlyProfit) * 12) / (effectiveMargin / 100);
    }
  } else {
    baseRevenue = Math.max(0, a.annualRevenue);
  }
  const revenueYear = baseRevenue * (a.scenarioRevenueFactor > 0 ? a.scenarioRevenueFactor : 1);

  const globalWeights = normalizeWeights(a.seasonality);
  const channelShareSum = a.channels.reduce((t, c) => t + Math.max(0, c.sharePercent), 0);
  if (a.channels.length && Math.abs(channelShareSum - 100) > 0.5) warnings.push(`Os canais somam ${round(channelShareSum)}% (o certo é 100%).`);
  const lineShareSum = a.lines.reduce((t, l) => t + Math.max(0, l.sharePercent), 0);
  if (a.lines.length && Math.abs(lineShareSum - 100) > 0.5) warnings.push(`As linhas somam ${round(lineShareSum)}% (o certo é 100%).`);
  const channels = a.channels.length ? a.channels : [{ key: "TOTAL", label: "Total", sharePercent: 100, weights: null }];
  const chShare = (c: PlanningChannel) => (channelShareSum > 0 && a.channels.length ? Math.max(0, c.sharePercent) / channelShareSum : 1);
  const lnShare = (l: PlanningLine) => (lineShareSum > 0 ? Math.max(0, l.sharePercent) / lineShareSum : 0);

  const months: PlanningMonth[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const byChannel: Record<string, number> = {};
    let revenue = 0;
    for (const c of channels) {
      const w = c.weights && c.weights.length === 12 ? normalizeWeights(c.weights) : globalWeights;
      const value = (revenueYear * chShare(c) * w[m - 1]!) / 12;
      byChannel[c.key] = round(value);
      revenue += value;
    }
    const byLine: Record<string, number> = {};
    let kg = 0;
    for (const l of a.lines) {
      const value = revenue * lnShare(l);
      byLine[l.key] = round(value);
      if (l.pricePerKg && l.pricePerKg > 0) kg += value / l.pricePerKg;
    }
    const contribution = revenue * (margin / 100);
    const people = a.people.reduce((t, p) => t + personCost(p, m), 0);
    const expenses = a.expenses.reduce((t, e) => t + (m >= clampMonth(e.startMonth, 1) ? Math.max(0, e.monthly) : 0), 0);
    const marketing = Math.max(0, a.marketingMonthly) + revenue * (marketingPct / 100);
    const result = contribution - people - a.proLaboreMonthly - expenses - marketing;
    months.push({ month: m, revenue: round(revenue), byChannel, byLine, kg: Math.round(kg * 10) / 10, contribution: round(contribution), people: round(people), proLabore: round(a.proLaboreMonthly), expenses: round(expenses), marketing: round(marketing), result: round(result) });
  }
  const sum = (k: keyof Omit<PlanningMonth, "month" | "byChannel" | "byLine">) => round(months.reduce((t, x) => t + x[k], 0));
  const totals = { revenue: sum("revenue"), contribution: sum("contribution"), people: sum("people"), proLabore: sum("proLabore"), expenses: sum("expenses"), marketing: sum("marketing"), result: sum("result"), kg: Math.round(months.reduce((t, x) => t + x.kg, 0) * 10) / 10 };
  const breakEvenMonthly = effectiveMargin > 0 ? round(fixedYear / 12 / (effectiveMargin / 100)) : 0;
  const losing = months.filter((x) => x.result < 0).map((x) => x.month);
  if (losing.length && losing.length < 12) warnings.push(`Resultado negativo em ${losing.length} mês(es): ${losing.join(", ")}.`);
  return { months, totals, marginPercent: margin, breakEvenMonthly, headcount: a.people.length, warnings };
}

/** Pesos de sazonalidade (100 = mês médio) a partir da receita de 12 meses. Meses sem dado ficam em 100. */
export function seasonalityFromHistory(monthlyRevenue: Array<number | null | undefined>): number[] {
  const values = Array.from({ length: 12 }, (_, i) => Number(monthlyRevenue[i] ?? 0));
  const known = values.filter((v) => v > 0);
  if (known.length < 3) return Array.from({ length: 12 }, () => 100);
  const avg = known.reduce((t, v) => t + v, 0) / known.length;
  return values.map((v) => (v > 0 ? Math.round((v / avg) * 100) : 100));
}

const num = (v: unknown, min: number, max: number, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const text = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Valida e limpa premissas vindas da tela (o servidor guarda só isto). */
export function sanitizeAssumptions(raw: unknown): PlanningAssumptions {
  const r = (raw ?? {}) as Record<string, unknown>;
  const arr = (v: unknown, limit: number) => (Array.isArray(v) ? v.slice(0, limit) : []);
  const weights = (v: unknown) => (Array.isArray(v) && v.length === 12 ? v.map((x) => num(x, 0, 1000, 100)) : null);
  return {
    revenueMode: r.revenueMode === "profit" ? "profit" : "revenue",
    annualRevenue: num(r.annualRevenue, 0, 1e9),
    desiredMonthlyProfit: num(r.desiredMonthlyProfit, 0, 1e8),
    contributionMarginPercent: num(r.contributionMarginPercent, 0, 95, 40),
    proLaboreMonthly: num(r.proLaboreMonthly, 0, 1e7),
    payrollConfirmedZero: r.payrollConfirmedZero === true,
    people: arr(r.people, 200).map((p, i) => {
      const x = (p ?? {}) as Record<string, unknown>;
      return { id: text(x.id, 40) || `p${i}`, name: text(x.name), role: text(x.role), monthlySalary: num(x.monthlySalary, 0, 1e6), chargesPercent: num(x.chargesPercent, 0, 200, 70), startMonth: Math.round(num(x.startMonth, 1, 12, 1)), endMonth: x.endMonth == null || x.endMonth === "" ? null : Math.round(num(x.endMonth, 1, 12, 12)) };
    }),
    expenses: arr(r.expenses, 200).map((e, i) => {
      const x = (e ?? {}) as Record<string, unknown>;
      return { id: text(x.id, 40) || `e${i}`, label: text(x.label), monthly: num(x.monthly, 0, 1e8), startMonth: Math.round(num(x.startMonth, 1, 12, 1)) };
    }),
    marketingMonthly: num(r.marketingMonthly, 0, 1e8),
    marketingPercentOfRevenue: num(r.marketingPercentOfRevenue, 0, 50),
    seasonality: weights(r.seasonality) ?? Array.from({ length: 12 }, () => 100),
    lines: arr(r.lines, 30).map((l, i) => {
      const x = (l ?? {}) as Record<string, unknown>;
      return { key: text(x.key, 40) || `L${i}`, label: text(x.label) || `Linha ${i + 1}`, sharePercent: num(x.sharePercent, 0, 100), pricePerKg: x.pricePerKg == null || x.pricePerKg === "" ? null : num(x.pricePerKg, 0, 1e5), marginPercent: x.marginPercent == null || x.marginPercent === "" ? null : num(x.marginPercent, -100, 100) };
    }),
    channels: arr(r.channels, 30).map((c, i) => {
      const x = (c ?? {}) as Record<string, unknown>;
      return { key: text(x.key, 40) || `C${i}`, label: text(x.label) || `Canal ${i + 1}`, sharePercent: num(x.sharePercent, 0, 100), weights: weights(x.weights) };
    }),
    scenarioRevenueFactor: num(r.scenarioRevenueFactor, 0.1, 5, 1),
    scenarioMarginDelta: num(r.scenarioMarginDelta, -50, 50, 0),
  };
}

/** Situação de cada mês na DRE: realizado (mês fechado), em andamento, projetado ou sem dados (antes do sistema). */
export type PlanningMonthStatus = "actual" | "current" | "plan" | "nodata";
export type PlanningActualMonth = { month: number; revenue: number | null; expenses: number | null; marketing: number | null };
export type PlanningActuals = {
  /** Primeiro mês com vendas no sistema (1–12) neste ano; 0 = desde antes do ano; 13 = nenhum ainda. */
  firstDataMonth: number;
  /** Mês corrente (1–12) quando o ano é o atual; 0 = ano futuro; 13 = ano passado. */
  currentMonth: number;
  months: PlanningActualMonth[];
  /**
   * Previsão do que falta vender no mês corrente (pedidos normais no ritmo do
   * mês, pedidos grandes uma vez só — a mesma conta da Central). Quando vem,
   * o mês corrente vale o realizado + esta previsão.
   */
  currentRemaining?: number | null;
};

/**
 * Junta o realizado com a projeção: meses fechados usam a receita real; o mês
 * corrente usa o maior entre o já vendido e o projetado; meses antes do sistema
 * ficam sem dados (fora da conta). Despesas: o maior entre o lançado e o previsto.
 */
export function applyActuals(plan: PlanningResult, actuals: PlanningActuals | null | undefined): PlanningResult & { statuses: PlanningMonthStatus[]; realizedRevenue: number; forecastRevenue: number } {
  if (!actuals || actuals.currentMonth === 0) return { ...plan, statuses: plan.months.map(() => "plan"), realizedRevenue: 0, forecastRevenue: plan.totals.revenue };
  let realizedRevenue = 0;
  const marginRate = plan.marginPercent / 100;
  const months = plan.months.map((m): PlanningMonth => {
    const status = statusOf(m.month, actuals);
    if (status === "plan") return m;
    if (status === "nodata") return { ...m, revenue: 0, byChannel: Object.fromEntries(Object.keys(m.byChannel).map((k) => [k, 0])), byLine: Object.fromEntries(Object.keys(m.byLine).map((k) => [k, 0])), kg: 0, contribution: 0, people: 0, proLabore: 0, expenses: 0, marketing: 0, result: 0 };
    const real = actuals.months.find((x) => x.month === m.month);
    const actualRevenue = Math.max(0, Number(real?.revenue ?? 0));
    const remaining = actuals.currentRemaining;
    const revenue = status === "actual" ? actualRevenue
      : remaining !== undefined && remaining !== null ? actualRevenue + Math.max(0, remaining)
      : Math.max(actualRevenue, m.revenue);
    realizedRevenue += actualRevenue;
    const scale = m.revenue > 0 ? revenue / m.revenue : 0;
    const scaleMap = (map: Record<string, number>) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, round(v * scale)]));
    const contribution = revenue * marginRate;
    const expenses = Math.max(m.expenses, Number(real?.expenses ?? 0));
    const marketing = Math.max(m.marketing, Number(real?.marketing ?? 0));
    const result = contribution - m.people - m.proLabore - expenses - marketing;
    return { ...m, revenue: round(revenue), byChannel: scaleMap(m.byChannel), byLine: scaleMap(m.byLine), kg: Math.round(m.kg * scale * 10) / 10, contribution: round(contribution), expenses: round(expenses), marketing: round(marketing), result: round(result) };
  });
  const statuses = months.map((m) => statusOf(m.month, actuals));
  const sum = (k: keyof Omit<PlanningMonth, "month" | "byChannel" | "byLine">) => round(months.reduce((t, x) => t + x[k], 0));
  const totals = { revenue: sum("revenue"), contribution: sum("contribution"), people: sum("people"), proLabore: sum("proLabore"), expenses: sum("expenses"), marketing: sum("marketing"), result: sum("result"), kg: Math.round(months.reduce((t, x) => t + x.kg, 0) * 10) / 10 };
  const warnings = plan.warnings.filter((w) => !w.startsWith("Resultado negativo"));
  const losing = months.filter((x, i) => statuses[i] !== "nodata" && x.result < 0).map((x) => x.month);
  if (losing.length) warnings.push(`Resultado negativo em ${losing.length} mês(es): ${losing.join(", ")}.`);
  return { ...plan, months, totals, warnings, statuses, realizedRevenue: round(realizedRevenue), forecastRevenue: round(totals.revenue - realizedRevenue) };
}

function statusOf(month: number, a: PlanningActuals): PlanningMonthStatus {
  if (month < a.currentMonth) return month < a.firstDataMonth ? "nodata" : "actual";
  if (month === a.currentMonth) return "current";
  return "plan";
}

/**
 * O que falta vender no mês corrente pela mesma conta da Central: os pedidos
 * normais seguem o ritmo do mês até hoje e os pedidos grandes não se repetem.
 */
export function currentMonthRemaining(monthToDate: number, largeOrders: number, dayOfMonth: number, daysInMonth: number) {
  if (dayOfMonth <= 0 || daysInMonth <= dayOfMonth) return 0;
  const normal = Math.max(0, monthToDate - Math.max(0, largeOrders));
  return round((normal / dayOfMonth) * (daysInMonth - dayOfMonth));
}
