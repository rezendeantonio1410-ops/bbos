/**
 * Performance (padrão Oracle/SAP): ponte da receita em volume, mix e preço, e
 * real × meta × previsão. Funções puras, testadas.
 */

export type GroupSales = { group: string; kg: number; revenue: number };

/**
 * Ponte preço-volume-mix (como no Oracle Fusion Analytics). Com P0 = preço médio
 * anterior e p0g = preço anterior de cada grupo:
 *  volume = (Q1 − Q0)·P0 · mix = Σ (q1g − Q1·w0g)·p0g · preço = Σ q1g·(p1g − p0g)
 *  outros = receita sem peso (itens sem kg) que mudou.
 * Grupo novo usa P0 como preço anterior. A soma dos degraus é exatamente R1 − R0.
 */
export function priceVolumeMix(prev: GroupSales[], cur: GroupSales[]) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const weighed = (list: GroupSales[]) => list.filter((g) => g.kg > 0);
  const Q0 = weighed(prev).reduce((s, g) => s + g.kg, 0);
  const Q1 = weighed(cur).reduce((s, g) => s + g.kg, 0);
  const RW0 = weighed(prev).reduce((s, g) => s + g.revenue, 0);
  const R0 = prev.reduce((s, g) => s + g.revenue, 0);
  const R1 = cur.reduce((s, g) => s + g.revenue, 0);
  const P0 = Q0 > 0 ? RW0 / Q0 : 0;
  const names = [...new Set([...prev, ...cur].map((g) => g.group))];
  let mix = 0, price = 0;
  const groups = names.map((name) => {
    const a = prev.find((g) => g.group === name && g.kg > 0);
    const b = cur.find((g) => g.group === name && g.kg > 0);
    const q0 = a?.kg ?? 0, q1 = b?.kg ?? 0;
    const p0 = a && a.kg > 0 ? a.revenue / a.kg : P0;
    const p1 = b && b.kg > 0 ? b.revenue / b.kg : null;
    const w0 = Q0 > 0 ? q0 / Q0 : 0;
    const m = (q1 - Q1 * w0) * p0;
    const p = p1 === null ? 0 : q1 * (p1 - p0);
    mix += m; price += p;
    return { group: name, kgBefore: r2(q0), kgNow: r2(q1), priceBefore: a ? r2(p0) : null, priceNow: p1 === null ? null : r2(p1), mix: Math.round(m), price: Math.round(p) };
  });
  const volume = (Q1 - Q0) * P0;
  const other = R1 - R0 - volume - mix - price;
  return {
    start: Math.round(R0), end: Math.round(R1),
    volume: Math.round(volume), mix: Math.round(mix), price: Math.round(price), other: Math.round(other),
    kgBefore: r2(Q0), kgNow: r2(Q1), priceBefore: r2(P0), priceNow: Q1 > 0 ? r2(weighed(cur).reduce((s, g) => s + g.revenue, 0) / Q1) : 0,
    groups: groups.filter((g) => g.kgBefore > 0 || g.kgNow > 0).sort((x, y) => Math.abs(y.mix + y.price) - Math.abs(x.mix + x.price)),
  };
}

/** Real × meta × previsão de um indicador do mês (previsão linear pelo ritmo). */
export function planActualForecast(actual: number, target: number | null, dayOfMonth: number, daysInMonth: number) {
  const forecast = dayOfMonth > 0 ? (actual / dayOfMonth) * daysInMonth : actual;
  const expectedToday = target ? (target * dayOfMonth) / daysInMonth : null;
  const status: "OK" | "ATTENTION" | "NO_TARGET" = !target ? "NO_TARGET" : forecast >= target ? "OK" : "ATTENTION";
  return {
    actual: Math.round(actual * 10) / 10,
    target,
    forecast: Math.round(forecast * 10) / 10,
    expectedToday: expectedToday === null ? null : Math.round(expectedToday * 10) / 10,
    gap: target ? Math.max(0, Math.round((target - forecast) * 10) / 10) : null,
    percent: target ? Math.round((actual / target) * 100) : null,
    status,
  };
}
