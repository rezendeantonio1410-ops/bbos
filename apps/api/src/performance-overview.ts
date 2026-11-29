/** Regras das visões gerais de Torra e de Vendas online (puras, testáveis). */

export type ShipQueueItem = {
  id: string; channel: "Mercado Livre" | "Loja online"; number: string; at: string;
  hours: number; item: string; amount: number; city: string | null; level: "today" | "late" | "check"; href: string;
};

/** Horas desde a venda (arredondado para baixo). */
export const hoursSince = (iso: string, now: Date) => Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 3_600_000));

/**
 * Fila de envio da venda online. Mercado Livre: pago e ainda sem entrega; a
 * API do pedido não diz se já foi postado, então até 48 h = despachar e depois
 * disso = conferir (pode estar em trânsito). Loja online: pedido que ainda não
 * saiu (sem nota, despacho ou entrega); mais de 48 h = atrasado.
 */
export function shipQueue(
  ml: Array<{ id: string; number: string; at: string; tags: unknown; status: string | null; title: string | null; quantity: number; gross: number; city: string | null }>,
  web: Array<{ id: string; number: string; at: string; status: string; item: string | null; amount: number; city: string | null }>,
  now: Date,
): ShipQueueItem[] {
    const out: ShipQueueItem[] = [];
  for (const o of ml) {
    const tags = Array.isArray(o.tags) ? o.tags.map(String) : [];
    if (tags.includes("delivered") || ["cancelled", "canceled", "cancelado"].includes(String(o.status ?? "").toLowerCase())) continue;
    const h = hoursSince(o.at, now);
    out.push({ id: o.id, channel: "Mercado Livre", number: o.number, at: o.at, hours: h, item: shortItem(o.title, o.quantity), amount: o.gross, city: o.city, level: h > 48 ? "check" : "today", href: `https://www.mercadolivre.com.br/vendas/${encodeURIComponent(o.number)}/detalhe` });
  }
  for (const o of web) {
    if (["SHIPPED", "INVOICED", "DELIVERED", "CANCELLED", "DRAFT"].includes(o.status)) continue;
    const h = hoursSince(o.at, now);
    out.push({ id: o.id, channel: "Loja online", number: o.number, at: o.at, hours: h, item: o.item ?? "Pedido da loja", amount: o.amount, city: o.city, level: h > 48 ? "late" : "today", href: `/pedidos?pedido=${encodeURIComponent(o.id)}` });
  }
  const rank = { late: 0, today: 1, check: 2 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level] || b.hours - a.hours);
}

/** "2× Caramelo Chocolate" a partir do título do anúncio. */
export function shortItem(title: string | null, quantity: number) {
  const name = String(title ?? "Item")
    .replace(/caf[ée]\s+(em\s+gr[ãa]os|mo[íi]do)?\s*(especial|gourmet)?\s*/i, "")
    .replace(/^bispo\s+(coffees\s*-\s*)?/i, "")
    .replace(/\s*\d+\s*(g|kg)\b.*$/i, "")
    .trim() || "Item";
  return `${Math.max(1, Math.round(quantity || 1))}× ${name}`;
}

/** Perda de torra ponderada pelo peso: 1 − torrado ÷ verde, em %. */
export function weightedLoss(rows: Array<{ green: number; roasted: number }>) {
  const green = rows.reduce((s, r) => s + (r.green || 0), 0);
  const roasted = rows.reduce((s, r) => s + (r.roasted || 0), 0);
  return green > 0 ? Math.round((1 - roasted / green) * 1000) / 10 : null;
}

/** Custo do café verde por kg torrado: R$/kg verde ÷ (1 − perda). */
export function roastedCostPerKg(greenCostPerKg: number | null, lossPercent: number | null) {
  if (!greenCostPerKg || greenCostPerKg <= 0) return null;
  const loss = lossPercent !== null && lossPercent >= 0 && lossPercent < 60 ? lossPercent : 15;
  return Math.round((greenCostPerKg / (1 - loss / 100)) * 100) / 100;
}

/** Série diária contínua (dias sem movimento = 0) de `from` até `to` (AAAA-MM-DD). */
export function dailySeries<T extends { day: string }>(rows: T[], from: string, to: string, pick: (r: T) => number) {
  const map = new Map<string, number>();
  for (const r of rows) map.set(r.day, (map.get(r.day) ?? 0) + pick(r));
  const out: Array<{ day: string; value: number }> = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    out.push({ day, value: Math.round((map.get(day) ?? 0) * 100) / 100 });
  }
  return out;
}

export type ChannelKey = "mercadoLivre" | "amazon" | "loja" | "equipe" | "signa";
export const CHANNELS: Array<{ key: ChannelKey; label: string }> = [
  { key: "mercadoLivre", label: "Mercado Livre" },
  { key: "amazon", label: "Amazon" },
  { key: "loja", label: "Loja Bispo (site)" },
  { key: "equipe", label: "Equipe de vendas" },
  { key: "signa", label: "Signa (parceira B2B)" },
];

/** Canal de um pedido do BBOS: marketplace pela plataforma, loja pelo WEB-, Signa pelo parceiro; o resto é equipe. */
export function orderChannel(o: { platform: string | null; web: boolean; partner: boolean }): ChannelKey {
  if (o.platform === "MERCADO_LIVRE") return "mercadoLivre";
  if (o.platform === "AMAZON") return "amazon";
  if (o.web) return "loja";
  if (o.partner) return "signa";
  return "equipe";
}

type Sale = { channel: ChannelKey; day: string; amount: number; seller: string | null };

/**
 * Painel de vendas por canal: total e cada canal com mês até hoje, mesmo
 * período do mês anterior, 14 dias e (equipe) vendas por vendedor.
 */
export function channelPanel(sales: Sale[], o: { today: string; monthKey: string; prevKey: string; prevUntil: string }) {
  const from14 = new Date(Date.parse(`${o.today}T12:00:00Z`) - 13 * 86_400_000).toISOString().slice(0, 10);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const sum = (list: Sale[]) => {
    const month = list.filter((s) => s.day.startsWith(o.monthKey) && s.day <= o.today);
    const prev = list.filter((s) => s.day.startsWith(o.prevKey) && s.day <= o.prevUntil);
    return {
      gross: r2(month.reduce((t, s) => t + s.amount, 0)), orders: month.length,
      previousGross: r2(prev.reduce((t, s) => t + s.amount, 0)), previousOrders: prev.length,
      days: dailySeries(list.filter((s) => s.day >= from14), from14, o.today, (s) => s.amount),
    };
  };
  const channels = CHANNELS.map((c) => {
    const list = sales.filter((s) => s.channel === c.key);
    const base = { key: c.key, label: c.label, ...sum(list) };
    if (c.key !== "equipe") return base;
    const month = list.filter((s) => s.day.startsWith(o.monthKey) && s.day <= o.today);
    const sellers = [...month.reduce((m, s) => {
      const k = s.seller ?? "Direto (diretoria)";
      const cur = m.get(k) ?? { gross: 0, orders: 0 };
      return m.set(k, { gross: cur.gross + s.amount, orders: cur.orders + 1 });
    }, new Map<string, { gross: number; orders: number }>())].map(([name, v]) => ({ name, gross: r2(v.gross), orders: v.orders })).sort((a, b) => b.gross - a.gross);
    return { ...base, sellers };
  });
  return { total: sum(sales), channels };
}

export const LINE_ORDER = [
  { key: "SUPERIOR", label: "Superior" },
  { key: "GOURMET", label: "Gourmet" },
  { key: "CLASSICOS", label: "Clássicos" },
  { key: "EPICOS", label: "Épicos" },
  { key: "RAROS", label: "Raros" },
] as const;

/**
 * Custo da matéria-prima por linha de uso. Cada lote entra em todas as
 * linhas marcadas nele (`shared` conta quantos servem a mais de uma).
 * R$/kg verde = custo do lote ÷ peso inicial, ponderado pelo kg livre;
 * R$/kg torrado = verde ÷ (1 − perda).
 */
export function lineCosts(
  lots: Array<{ status: string; current: number; reserved: number; initial: number; cost: number; lines: string[] | null }>,
  lossPercent: number | null,
) {
  const usable = lots.filter((l) => l.status === "APPROVED" && l.current - l.reserved > 0);
  const lines = LINE_ORDER.map(({ key, label }) => {
    const mine = usable.filter((l) => (l.lines ?? []).includes(key));
    const kg = mine.reduce((s, l) => s + (l.current - l.reserved), 0);
    const priced = mine.filter((l) => l.cost > 0 && l.initial > 0);
    const pkg = priced.reduce((s, l) => s + (l.current - l.reserved), 0);
    const green = pkg > 0 ? priced.reduce((s, l) => s + (l.cost / l.initial) * (l.current - l.reserved), 0) / pkg : null;
    return {
      key, label, lots: mine.length, kg: Math.round(kg * 10) / 10,
      greenCostPerKg: green === null ? null : Math.round(green * 100) / 100,
      roastedCostPerKg: roastedCostPerKg(green, lossPercent),
      shared: mine.filter((l) => (l.lines ?? []).length > 1).length,
    };
  });
  const unclassified = usable.filter((l) => !(l.lines ?? []).length);
  return { lines, unclassified: { lots: unclassified.length, kg: Math.round(unclassified.reduce((s, l) => s + (l.current - l.reserved), 0) * 10) / 10 } };
}

export type LineMismatch = { lotCode: string; lotLines: string[]; productLine: string; lotCostPerKg: number | null; lineCostPerKg: number | null; impact: "PROFIT" | "QUALITY" | "UNKNOWN"; message: string };
const LABEL: Record<string, string> = { SUPERIOR: "Superior", GOURMET: "Gourmet", CLASSICOS: "Clássicos", EPICOS: "Épicos", RAROS: "Raros" };
const brl2 = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Lotes classificados em outra linha que vão para um produto da linha X.
 * Lote sem linha não é bloqueado. O impacto compara o R$/kg do lote com o
 * R$/kg médio dos lotes da linha do produto: mais caro = prejuízo na margem;
 * mais barato = risco de qualidade abaixo do que a linha promete.
 */
export function lineMismatches(
  productLine: string,
  lots: Array<{ code: string; lines: string[] | null; costPerKg: number | null }>,
  lineCostPerKg: number | null,
): LineMismatch[] {
  const target = LABEL[productLine] ?? productLine;
  return lots
    .filter((l) => (l.lines ?? []).length > 0 && !(l.lines ?? []).includes(productLine))
    .map((l) => {
      const from = (l.lines ?? []).map((x) => LABEL[x] ?? x).join(", ");
      const cost = l.costPerKg && l.costPerKg > 0 ? l.costPerKg : null;
      const diff = cost !== null && lineCostPerKg ? cost - lineCostPerKg : null;
      const impact: LineMismatch["impact"] = diff === null ? "UNKNOWN" : diff > 0.005 ? "PROFIT" : "QUALITY";
      const message = impact === "PROFIT"
        ? `O lote ${l.code} é da linha ${from} e custa ${brl2(cost!)}/kg, ${brl2(diff!)}/kg acima do café verde da linha ${target}. Usar aqui gera prejuízo: a margem do ${target} cai, porque o preço de venda não muda.`
        : impact === "QUALITY"
          ? `O lote ${l.code} é da linha ${from}, abaixo do padrão da linha ${target} (custa ${brl2(cost!)}/kg contra ${brl2(lineCostPerKg!)}/kg). Usar aqui pode baixar a qualidade que o cliente do ${target} espera.`
          : `O lote ${l.code} é da linha ${from} e este produto é da linha ${target}. Sem custo de referência para comparar, confira o impacto na margem e na qualidade antes de seguir.`;
      return { lotCode: l.code, lotLines: l.lines ?? [], productLine, lotCostPerKg: cost, lineCostPerKg, impact, message };
    });
}
