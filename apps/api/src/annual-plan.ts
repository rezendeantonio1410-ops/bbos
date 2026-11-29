/**
 * Plano anual (metas mês a mês, planejado × executado) e teste de estresse
 * do pró-labore. Funções puras; os dados vêm do controller.
 */

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Meses AAAA-MM de um ano civil. */
export function yearMonths(year: number) {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

/**
 * Distribui uma meta anual em 12 meses crescendo `growthPercent` ao mês
 * (progressão geométrica). Com 0% fica igual todo mês. Soma = meta anual.
 */
export function distributeAnnual(total: number, growthPercent: number) {
  if (!Number.isFinite(total) || total <= 0) throw new Error("Informe a meta do ano em reais.");
  if (!Number.isFinite(growthPercent) || growthPercent < -20 || growthPercent > 50) throw new Error("O crescimento ao mês deve ficar entre -20% e 50%.");
  const g = growthPercent / 100;
  const weights = Array.from({ length: 12 }, (_, i) => (1 + g) ** i);
  const sum = weights.reduce((s, w) => s + w, 0);
  const months = weights.map((w) => Math.round((total * w) / sum));
  months[11]! += Math.round(total) - months.reduce((s, m) => s + m, 0);
  return months;
}

export type PlanMonth = { month: string; target: number | null; executed: number | null };

/**
 * Planejado × executado: acumulado até o último mês fechado (ou o atual),
 * previsão do ano no ritmo de execução e quanto vender a mais por mês nos
 * meses que faltam para chegar à meta.
 */
export function planProgress(months: PlanMonth[], currentMonth: string) {
  const done = months.filter((m) => m.month <= currentMonth && m.executed !== null);
  const planYtd = done.reduce((s, m) => s + (m.target ?? 0), 0);
  const execYtd = done.reduce((s, m) => s + (m.executed ?? 0), 0);
  const ratio = planYtd > 0 ? execYtd / planYtd : null;
  const yearPlan = months.reduce((s, m) => s + (m.target ?? 0), 0);
  const future = months.filter((m) => m.month > currentMonth);
  const forecast = months.map((m) =>
    m.month > currentMonth ? (m.target === null ? null : r2(m.target * (ratio ?? 1))) : m.executed,
  );
  const forecastYear = forecast.reduce<number>((s, v) => s + (v ?? 0), 0);
  const remaining = Math.max(0, yearPlan - execYtd - future.reduce((s, m) => s + (m.target ?? 0), 0));
  return {
    yearPlan: r2(yearPlan),
    planYtd: r2(planYtd),
    execYtd: r2(execYtd),
    executionPercent: ratio === null ? null : Math.round(ratio * 1000) / 10,
    forecast,
    forecastYear: r2(forecastYear),
    recoverPerMonth: future.length && remaining > 0 ? r2(remaining / future.length) : 0,
  };
}

/**
 * Teste de estresse: faturamento para cobrir pró-labore + despesas fixas com
 * a margem de contribuição. Devolve também kg, pedidos e por dia útil.
 */
export function stressTest(input: { proLabore: number; fixedCosts: number; marginPercent: number; pricePerKg: number | null; ticket: number | null; workdays?: number }) {
  const margin = input.marginPercent / 100;
  if (!(margin > 0)) return { revenue: null, kg: null, orders: null, perWorkday: null, perWorkdayKg: null };
  const revenue = (Math.max(0, input.proLabore) + Math.max(0, input.fixedCosts)) / margin;
  const kg = input.pricePerKg && input.pricePerKg > 0 ? revenue / input.pricePerKg : null;
  const workdays = input.workdays ?? 22;
  return {
    revenue: Math.round(revenue),
    kg: kg === null ? null : Math.round(kg),
    orders: input.ticket && input.ticket > 0 ? Math.round(revenue / input.ticket) : null,
    perWorkday: Math.round(revenue / workdays),
    perWorkdayKg: kg === null ? null : Math.round(kg / workdays),
  };
}

/** Valida uma linha do plano (meta R$, meta kg e estratégia). */
export function validatePlanMonth(input: { month?: unknown; salesTarget?: unknown; volumeTargetKg?: unknown; strategy?: unknown }) {
  const month = String(input.month ?? "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Mês inválido (use AAAA-MM).");
  const num = (value: unknown, max: number, message: string) => {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;
    const n = Number(typeof value === "string" ? value.replace(/\./g, "").replace(",", ".") : value);
    if (!Number.isFinite(n) || n < 0 || n > max) throw new Error(message);
    return n > 0 ? r2(n) : null;
  };
  const strategy = input.strategy === undefined ? undefined : String(input.strategy ?? "").trim().slice(0, 300) || null;
  return {
    month,
    salesTarget: num(input.salesTarget, 100_000_000, "Meta em reais inválida."),
    volumeTargetKg: num(input.volumeTargetKg, 1_000_000, "Meta em kg inválida."),
    strategy,
  };
}
