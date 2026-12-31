/** Regras da Central limpa: cada número aparece uma vez e todos batem entre si. */

export type ShipState = "TO_SHIP" | "SHIPPED" | "DELIVERED";

/** Foto frontal da embalagem pelo nome do produto (fotos da loja); sem foto quando não reconhece. */
const PHOTOS = ["caramelo", "singular", "essencial", "intenso", "sublime"] as const;
export function productPhoto(item: string | null | undefined): string | null {
  const text = (item ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const hit = PHOTOS.find((name) => text.includes(name));
  return hit ? `/brand/products/frontal/${hit}.jpg` : null;
}

export const SHIP_LABEL: Record<ShipState, { text: string; tone: "amber" | "gray" | "green" }> = {
  TO_SHIP: { text: "a despachar", tone: "amber" },
  SHIPPED: { text: "despachado", tone: "gray" },
  DELIVERED: { text: "entregue", tone: "green" },
};

export type StationTone = "ok" | "warn" | "bad";
export type Station = { key: "green" | "roast" | "ship" | "client"; label: string; status: string; tone: StationTone; href: string };

/**
 * A jornada do café em quatro paradas. Só diz o estado; o número de cada
 * decisão fica no cartão da fila (não se repete aqui).
 */
export function journeyStations(input: { greenDays: number | null | undefined; roastBehindKg: number; toShip: number; late: number; online?: number; onlineLate?: number }): Station[] {
  const g = input.greenDays;
  const green: Station = g === null || g === undefined
    ? { key: "green", label: "Café verde", status: "sem leitura", tone: "ok", href: "/estoque" }
    // Vermelho só quando trava a torra (acaba em até 3 dias), a mesma regra da lista "Próximos 14 dias".
    : g <= 3
      ? { key: "green", label: "Café verde", status: "acabando", tone: "bad", href: "/cafe-verde/visao-geral" }
      : g < 45
        ? { key: "green", label: "Café verde", status: "comprar logo", tone: "warn", href: "/cafe-verde/visao-geral" }
        : { key: "green", label: "Café verde", status: "em dia", tone: "ok", href: "/cafe-verde/visao-geral" };
  const roast: Station = input.roastBehindKg >= 10
    ? { key: "roast", label: "Torra", status: "atrasada", tone: "warn", href: "/producao" }
    : { key: "roast", label: "Torra", status: "em dia", tone: "ok", href: "/producao" };
  // Expedição soma os pedidos do BBOS (tela Pedidos) e a fila de vendas online
  // (Mercado Livre e loja, tela Vendas online). O clique leva para onde está o pedido.
  const online = input.online ?? 0;
  const total = input.toShip + online;
  const shipHref = input.toShip > 0 ? "/pedidos" : online > 0 ? "/vendas/online" : "/pedidos";
  const ship: Station = total > 0
    ? { key: "ship", label: "Expedição", status: `${total} ${total === 1 ? "pedido para sair" : "pedidos para sair"}`, tone: input.late > 0 || (input.onlineLate ?? 0) > 0 ? "bad" : "warn", href: shipHref }
    : { key: "ship", label: "Expedição", status: "nada parado", tone: "ok", href: "/pedidos" };
  const client: Station = input.late > 0
    ? { key: "client", label: "Cliente", status: `${input.late} ${input.late === 1 ? "entrega atrasada" : "entregas atrasadas"}`, tone: "bad", href: "/pedidos" }
    : { key: "client", label: "Cliente", status: "entregas em dia", tone: "ok", href: "/pedidos" };
  return [green, roast, ship, client];
}

/** Onde o café parou: a primeira parada vermelha; senão a primeira amarela. */
export function stuckStation(stations: Station[]) {
  return stations.findIndex((s) => s.tone === "bad") >= 0 ? stations.findIndex((s) => s.tone === "bad") : stations.findIndex((s) => s.tone === "warn");
}

/** Meta do mês: % feito, onde deveria estar hoje e quanto falta. */
export function goalProgress(revenue: number, goal: number | null, dayOfMonth: number, daysInMonth: number) {
  if (!goal || goal <= 0) return null;
  const percent = Math.round((revenue / goal) * 100);
  const expected = Math.round((dayOfMonth / daysInMonth) * 100);
  return { percent, expected, onTrack: percent >= expected, missing: Math.max(0, Math.round(goal - revenue)), daysLeft: Math.max(0, daysInMonth - dayOfMonth) };
}

export const GROUP_ORDER = ["Signa · parceira B2B", "White Label (Bispo)", "Distribuidores", "Pontos de consumo", "Mercado Livre", "Loja online", "Outros / sem segmento"] as const;
/** Cores validadas (daltonismo e visão normal) na ordem em que se empilham. */
export const GROUP_COLOR: Record<string, string> = {
  "Signa · parceira B2B": "#1f8a5c",
  "White Label (Bispo)": "#7a5bd0",
  Distribuidores: "#b7793f",
  "Pontos de consumo": "#3b6fb6",
  "Mercado Livre": "#d9a91a",
  "Loja online": "#e0567a",
  "Outros / sem segmento": "#9aa09d",
};
export const GROUP_SHORT: Record<string, string> = {
  "Signa · parceira B2B": "Signa (parceira B2B)",
  "White Label (Bispo)": "White Label",
  "Outros / sem segmento": "Outros",
};

export type DayGroups = { day: string; groups: Record<string, number> };
export type Bar = { label: string; title: string; values: Record<string, number>; total: number; days: number; partial: boolean };

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** 8 semanas (segunda a domingo, a partir de `since`) ou os últimos 14 dias até `today`. */
export function groupBars(days: DayGroups[], mode: "weeks" | "days", since: string, today: string): Bar[] {
  const byDay = new Map(days.map((d) => [d.day, d.groups]));
  const sum = (isoDays: string[]) => {
    const values: Record<string, number> = {};
    for (const d of isoDays) for (const [g, v] of Object.entries(byDay.get(d) ?? {})) values[g] = (values[g] ?? 0) + v;
    return { values, total: Object.values(values).reduce((a, b) => a + b, 0) };
  };
  if (mode === "weeks") {
    return Array.from({ length: 8 }, (_, w) => {
      const start = addDays(since, w * 7);
      const counted = Array.from({ length: 7 }, (_, k) => addDays(start, k)).filter((d) => d <= today);
      const { values, total } = sum(counted);
      const partial = counted.length < 7;
      return { label: ddmm(start), title: `semana de ${ddmm(start)}${partial ? ` (parcial · ${counted.length} de 7 dias)` : ""}`, values, total, days: counted.length, partial };
    });
  }
  return Array.from({ length: 14 }, (_, k) => {
    const d = addDays(today, k - 13);
    const { values, total } = sum([d]);
    return { label: ddmm(d), title: d === today ? `${ddmm(d)} (hoje, até agora)` : ddmm(d), values, total, days: 1, partial: d === today };
  });
}

/** Uma frase sobre o mês por grupo: quem sustenta e quanto vem dos pontos de consumo. */
export function monthReading(groups: Array<{ name: string; revenue: number }>) {
  const total = groups.reduce((s, g) => s + g.revenue, 0);
  if (total <= 0) return null;
  const sorted = [...groups].sort((a, b) => b.revenue - a.revenue);
  const [a, b] = sorted;
  const top = b ? `${short(a!.name)} e ${short(b.name)} somam ${Math.round(((a!.revenue + b.revenue) / total) * 100)}% do mês.` : `${short(a!.name)} é ${Math.round((a!.revenue / total) * 100)}% do mês.`;
  const consumo = groups.find((g) => g.name === "Pontos de consumo");
  const tail = consumo && consumo.revenue > 0 ? ` Cafeterias, restaurantes e outros pontos de consumo já são ${compact(consumo.revenue)}.` : "";
  return top + tail;
}
const short = (name: string) => (GROUP_SHORT[name] ?? name).replace(" (parceira B2B)", "");

export function compact(value: number) {
  if (value >= 1000) return `R$ ${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${Math.round(value).toLocaleString("pt-BR")}`;
}

/** Foto de quem está logado e de quem divide o dia (José e Suzi). */
export function founderPhotos(firstName: string) {
  const name = firstName.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const jose = { name: "José", src: "/brand/founders/jose-rezende.jpg" };
  const suzi = { name: "Suzi", src: "/brand/founders/suzi-ninov.jpg" };
  if (name.startsWith("jose")) return { me: jose, partner: suzi };
  if (name.startsWith("suzi")) return { me: suzi, partner: jose };
  return { me: null, partner: null };
}

/** Reta de tendência (mínimos quadrados): inclinação por passo e o valor em cada posição. */
export function trendLine(values: number[]) {
  const n = values.length;
  if (!n) return { slope: 0, at: () => 0 };
  const xm = (n - 1) / 2;
  const ym = values.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  values.forEach((y, i) => { num += (i - xm) * (y - ym); den += (i - xm) ** 2; });
  const slope = den ? num / den : 0;
  return { slope, at: (i: number) => ym + slope * (i - xm) };
}

/**
 * Cenário de caixa: soma, a partir da 3ª semana, o que as vendas no ritmo do mês
 * deixam no caixa (venda média por semana × margem de contribuição).
 */
export function cashScenario(weekEnds: number[], weeklySales: number, marginPercent: number | null) {
  if (!marginPercent || weeklySales <= 0) return null;
  const perWeek = weeklySales * (marginPercent / 100);
  return { perWeek, values: weekEnds.map((bal, i) => bal + Math.max(0, i - 1) * perWeek) };
}

/** Projeção simples do mês: o ritmo diário até hoje vezes os dias do mês. */
export function monthProjection(value: number, dayOfMonth: number, daysInMonth: number) {
  return dayOfMonth > 0 ? (value / dayOfMonth) * daysInMonth : value;
}

/**
 * Previsão cautelosa do mês: os pedidos grandes entram uma vez só e o resto do
 * mês segue o ritmo dos pedidos normais (o que foi feito sem eles ÷ dias corridos).
 */
export function cautiousProjection(done: number, large: number, dayOfMonth: number, daysInMonth: number) {
  if (dayOfMonth <= 0) return done;
  const normal = Math.max(0, done - Math.max(0, large));
  return done + (normal / dayOfMonth) * Math.max(0, daysInMonth - dayOfMonth);
}

/** Selo de confiança do saldo de caixa: extrato com mais de 3 dias fica desatualizado. */
export function cashFreshness(asOf: string | null, todayIso: string) {
  if (!asOf) return { tone: "missing" as const, days: null };
  const days = Math.round((Date.parse(`${todayIso.slice(0, 10)}T12:00:00Z`) - Date.parse(`${asOf.slice(0, 10)}T12:00:00Z`)) / 86_400_000);
  return { tone: days > 3 ? ("stale" as const) : ("ok" as const), days: Math.max(0, days) };
}

/** Comparação de dois números do mesmo período: "2,5×" quando dobra ou mais, senão "▲ 12%" / "▼ 8%". */
export function periodChange(now: number, before: number) {
  if (before <= 0) return null;
  const ratio = now / before;
  if (ratio >= 1.95) return { up: true, text: `${ratio.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×` };
  return { up: ratio >= 1, text: `${ratio >= 1 ? "▲" : "▼"} ${Math.abs(Math.round((ratio - 1) * 100))}%` };
}

/**
 * Referência honesta do gráfico de vendas: a média dos últimos períodos FECHADOS
 * (4 semanas ou 13 dias). O período em andamento não entra, porque ainda não terminou.
 */
export function closedAverage(bars: Bar[], take: number) {
  const closed = bars.filter((b) => !b.partial).slice(-take);
  if (!closed.length) return null;
  return { average: closed.reduce((s, b) => s + b.total, 0) / closed.length, count: closed.length };
}

/**
 * Selo da margem: confiável quando quase todas as vendas têm custo de torra
 * (95% ou mais) e não falta nenhum custo; senão, estimada e diz o que falta.
 */
export function marginTrust(percent: number | null, coverage: number, missing: string[] = []) {
  if (percent === null) return { tone: "missing" as const, label: "Sem dado", text: "sem torra com custo para estas vendas" };
  if (missing.length) return { tone: "estimate" as const, label: "Estimada", text: `falta ${missing.join(", ").toLowerCase()}` };
  if (coverage >= 95) return { tone: "ok" as const, label: "Confiável", text: `${Math.round(coverage)}% das vendas com custo de torra` };
  return { tone: "estimate" as const, label: "Estimada", text: `${Math.round(coverage)}% das vendas com custo de torra; o resto usa custo médio` };
}

/** Variação em % entre dois valores do mesmo período ("+192%"); null sem base. */
export function pctChange(now: number, before: number) {
  if (!(before > 0)) return null;
  const p = Math.round((now / before - 1) * 100);
  return `${p >= 0 ? "+" : "−"}${Math.abs(p).toLocaleString("pt-BR")}%`;
}

const WEEKDAY_PLURAL = ["domingos", "segundas", "terças", "quartas", "quintas", "sextas", "sábados"];
const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/**
 * Referência para "Vendas de hoje" antes da primeira venda: quanto vendeu
 * ontem e a média do mesmo dia da semana nas últimas 4 semanas (só dias que
 * estão no histórico). Sem histórico, null.
 */
export function dayReference(days: DayGroups[], today: string) {
  const total = (iso: string) => Object.values(days.find((d) => d.day === iso)?.groups ?? {}).reduce((a, b) => a + b, 0);
  const first = days.map((d) => d.day).sort()[0];
  if (!first) return null;
  const yesterday = addDays(today, -1);
  const same = [7, 14, 21, 28].map((n) => addDays(today, -n)).filter((d) => d >= first);
  if (!same.length) return null;
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
  return {
    yesterday: total(yesterday),
    yesterdayLabel: WEEKDAY[new Date(`${yesterday}T12:00:00Z`).getUTCDay()]!,
    weekdayAverage: same.reduce((s, d) => s + total(d), 0) / same.length,
    weekdayName: WEEKDAY_PLURAL[wd]!,
    weeks: same.length,
  };
}
