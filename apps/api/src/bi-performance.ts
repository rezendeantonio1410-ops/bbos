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

export type UnitEconomics = { kg: number; pricePerKg: number; costPerKg: number; marginPerKg: number; profit: number; lossPercent: number | null; greenCostPerKg: number };

/** Números por kg (padrão Tesla): quanto cada kg vende, custa e deixa. */
export function unitEconomics(u: UnitEconomics) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const loss = u.lossPercent !== null && u.lossPercent > 0 && u.lossPercent < 60 ? u.lossPercent : 15;
  const material = u.greenCostPerKg > 0 ? u.greenCostPerKg / (1 - loss / 100) : 0;
  const other = Math.max(0, u.costPerKg - material);
  return { kg: u.kg, pricePerKg: r2(u.pricePerKg), materialPerKg: r2(material), otherPerKg: r2(other), marginPerKg: r2(u.pricePerKg - material - other), greenCostPerKg: r2(u.greenCostPerKg), lossPercent: loss, profit: Math.round(u.profit) };
}

export type Bottleneck = { key: string; title: string; impact: number; text: string; action: string; href: string };

/**
 * Gargalo do mês (padrão Tesla): entre os fatores que limitam o lucro, o de
 * maior impacto em R$. Volume abaixo da meta vale a margem por kg que falta;
 * preço/mix vale o que a ponte tirou; perda acima da referência vale o café
 * perdido; café verde curto é risco de parar a torra.
 */
export function monthBottleneck(input: {
  priceEffect: number; mixEffect: number; volumeGapKg: number | null; marginPerKg: number;
  lossPercent: number | null; lossReference: number; kg: number; greenCostPerKg: number; greenDays: number | null;
}): Bottleneck | null {
  const list: Bottleneck[] = [];
  const priceMix = input.priceEffect + input.mixEffect;
  if (priceMix < 0) list.push({ key: "PRICE", title: "Preço por kg", impact: -priceMix, text: `Preço e mix dos clientes tiraram ${Math.round(-priceMix).toLocaleString("pt-BR")} reais da receita em 30 dias, com o mesmo volume.`, action: "Rever preço por grupo", href: "/bi?aba=vendas" });
  if (input.volumeGapKg && input.volumeGapKg > 0 && input.marginPerKg > 0) list.push({ key: "VOLUME", title: "Volume abaixo da meta", impact: input.volumeGapKg * input.marginPerKg, text: `Faltam ${Math.round(input.volumeGapKg)} kg para a meta do mês; cada kg deixa R$ ${input.marginPerKg.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}.`, action: "Ver clientes para recompra", href: "/bi?aba=clientes" });
  if (input.lossPercent !== null && input.lossPercent > input.lossReference && input.greenCostPerKg > 0) {
    const impact = ((input.lossPercent - input.lossReference) / 100) * input.kg * input.greenCostPerKg;
    list.push({ key: "LOSS", title: "Perda de torra alta", impact, text: `A perda está em ${input.lossPercent}%, acima de ${input.lossReference}%. O café perdido a mais custa cerca de R$ ${Math.round(impact).toLocaleString("pt-BR")} em 30 dias.`, action: "Rever curvas de torra", href: "/producao/visao-geral" });
  }
  if (input.greenDays !== null && input.greenDays < 15) list.push({ key: "GREEN", title: "Café verde acabando", impact: Number.MAX_SAFE_INTEGER, text: `O café verde dura cerca de ${input.greenDays} dias. Sem compra, a torra para.`, action: "Registrar nova compra", href: "/cafe-verde/visao-geral" });
  return list.sort((a, b) => b.impact - a.impact)[0] ?? null;
}

export type SaleFact = { at: Date; group: string; city: string | null; product: string | null; kg: number; revenue: number; orderId?: string; customer?: string | null };
export type Filters = { group?: string | null; city?: string | null; product?: string | null };
const DIMENSIONS = ["group", "city", "product"] as const;
type Dim = (typeof DIMENSIONS)[number];

/** Aplica os filtros (todos ou todos menos um). */
export function applyFilters(rows: SaleFact[], f: Filters, except?: Dim) {
  return rows.filter((r) => DIMENSIONS.every((d) => d === except || !f[d] || (r[d] ?? "") === f[d]));
}

/**
 * Listas de filtro associativas (padrão Qlik): para cada dimensão, os valores
 * com a receita que teriam somando os OUTROS filtros; quem fica com zero aparece
 * apagado (available=false), mas continua na lista.
 */
export function facets(rows: SaleFact[], f: Filters, limit = 40) {
  const out = {} as Record<Dim, Array<{ value: string; revenue: number; kg: number; available: boolean; selected: boolean }>>;
  for (const d of DIMENSIONS) {
    const all = new Map<string, number>();
    for (const r of rows) { const v = r[d]; if (v) all.set(v, (all.get(v) ?? 0) + r.revenue); }
    const scoped = new Map<string, { revenue: number; kg: number }>();
    for (const r of applyFilters(rows, f, d)) {
      const v = r[d]; if (!v) continue;
      const cur = scoped.get(v) ?? { revenue: 0, kg: 0 };
      scoped.set(v, { revenue: cur.revenue + r.revenue, kg: cur.kg + r.kg });
    }
    out[d] = [...all.keys()]
      .map((value) => ({ value, revenue: Math.round(scoped.get(value)?.revenue ?? 0), kg: Math.round((scoped.get(value)?.kg ?? 0) * 10) / 10, available: (scoped.get(value)?.revenue ?? 0) > 0 || (scoped.get(value)?.kg ?? 0) > 0, selected: f[d] === value }))
      .sort((a, b) => Number(b.selected) - Number(a.selected) || Number(b.available) - Number(a.available) || b.revenue - a.revenue)
      .slice(0, limit);
  }
  return out;
}
