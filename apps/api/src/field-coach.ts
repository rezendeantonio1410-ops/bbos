/**
 * BISU do campo: almoço, lembretes da próxima ação, leitura do fim do dia
 * (PDCA/Kaizen) e ficha do cliente (SWOT, 5W2H, SPIN, Kanban).
 * Só regras com números reais, sem IA. Funções puras; o controlador lê e grava.
 */

const DAY = 86_400_000;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const brl = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;

/** Início do dia em São Paulo (UTC−3), em UTC. */
export function spDayStart(date: Date) {
  const local = new Date(date.getTime() - 3 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 3, 0, 0));
}

// ───────────────────────── Almoço ─────────────────────────

export const LUNCH_AFTER_MINUTES = 240;

/**
 * Sugestão de almoço: depois de 4 h de GPS ligado (sem contar pausas), se o
 * vendedor ainda não parou para almoçar hoje. `dueAt` é quando o aviso vence
 * (o app agenda a notificação do Android para essa hora).
 */
export function lunchNudge(input: { status: string; startedAt: Date; pausedMinutes: number; lunchAt: Date | null; now: Date }) {
  const activeMinutes = Math.max(0, Math.round((input.now.getTime() - input.startedAt.getTime()) / 60_000 - input.pausedMinutes));
  const taken = Boolean(input.lunchAt);
  const dueAt = taken ? null : new Date(input.startedAt.getTime() + (LUNCH_AFTER_MINUTES + input.pausedMinutes) * 60_000);
  return { activeMinutes, taken, due: input.status === "ACTIVE" && !taken && activeMinutes >= LUNCH_AFTER_MINUTES, dueAt: dueAt?.toISOString() ?? null };
}

// ───────────────────────── Lembretes ─────────────────────────

export type ReminderRow = { kind: "CUSTOMER" | "PROSPECT"; id: string; name: string; nextAction: string; nextActionAt: Date; district: string | null };
export type Reminder = { kind: "CUSTOMER" | "PROSPECT"; id: string; name: string; nextAction: string; date: string; status: "OVERDUE" | "TODAY" | "SOON"; daysLate: number; district: string | null };

/**
 * Próximas ações combinadas que pedem lembrete: atrasadas, de hoje e dos
 * próximos 3 dias. Atrasada primeiro, depois a data mais perto.
 */
export function pickReminders(rows: ReminderRow[], now: Date, aheadDays = 3): Reminder[] {
  const today = spDayStart(now).getTime();
  const out: Reminder[] = [];
  for (const r of rows) {
    const at = r.nextActionAt.getTime();
    if (Number.isNaN(at) || at >= today + (aheadDays + 1) * DAY) continue;
    const day = spDayStart(r.nextActionAt).getTime();
    const daysLate = Math.max(0, Math.round((today - day) / DAY));
    const status = day < today ? "OVERDUE" : day === today ? "TODAY" : "SOON";
    if (status === "OVERDUE" && daysLate > 60) continue; // muito antigo: some da lista, fica no histórico
    out.push({ kind: r.kind, id: r.id, name: r.name, nextAction: r.nextAction, date: r.nextActionAt.toISOString(), status, daysLate, district: r.district });
  }
  const rank = { OVERDUE: 0, TODAY: 1, SOON: 2 } as const;
  return out.sort((a, b) => rank[a.status] - rank[b.status] || a.date.localeCompare(b.date)).slice(0, 20);
}

// ───────────────────────── Fim do dia ─────────────────────────

export type ReviewStop = { place: { id: string; name: string; kind: string } | null; minutes: number; sold: number; start: string };
export type ReviewInput = {
  summary: { km: number; visits: number; visitsWithOrder: number; revenue: number; kmPerVisit: number | null; stoppedMinutes: number; customerMinutes: number; totalMinutes: number; stops: ReviewStop[] };
  districtOf: Record<string, string | null>;
  /** Aproveitamento médio (pedidos ÷ visitas) dos últimos 30 dias, sem hoje. */
  averageConversion: number | null;
  averageKmPerVisit: number | null;
  /** Clientes da carteira que já passaram do ritmo de compra. */
  overdue: Array<{ id: string; name: string; district: string | null; daysSince: number | null; rhythm: number }>;
};

/**
 * Leitura do fim do dia no ciclo PDCA: o que deu certo (parabéns), o que
 * melhorar (Kaizen) e o plano de amanhã por bairro.
 */
export function dayReview(input: ReviewInput) {
  const s = input.summary;
  const byDistrict = new Map<string, { district: string; visits: number; sold: number; minutes: number; first: number }>();
  const sequence: string[] = [];
  s.stops.forEach((stop, i) => {
    if (!stop.place) return;
    const district = input.districtOf[stop.place.id] || "Sem bairro";
    const row = byDistrict.get(district) ?? { district, visits: 0, sold: 0, minutes: 0, first: i };
    row.visits += 1;
    row.sold += stop.sold;
    row.minutes += stop.minutes;
    byDistrict.set(district, row);
    if (sequence.at(-1) !== district) sequence.push(district);
  });
  const districts = [...byDistrict.values()].sort((a, b) => b.sold - a.sold || b.visits - a.visits).map((d) => ({ district: d.district, visits: d.visits, sold: d.sold, minutes: d.minutes }));

  const congrats: string[] = [];
  const kaizen: string[] = [];
  const conversion = s.visits ? s.visitsWithOrder / s.visits : null;
  if (conversion !== null && s.visitsWithOrder > 0) {
    const avg = input.averageConversion;
    if (avg === null || conversion >= avg + 0.05)
      congrats.push(`${s.visitsWithOrder} ${s.visitsWithOrder === 1 ? "pedido" : "pedidos"} em ${s.visits} ${s.visits === 1 ? "visita" : "visitas"} (${pct(conversion)})${avg !== null ? `, acima da sua média de ${pct(avg)}` : ""}. Parabéns!`);
    else congrats.push(`${s.visitsWithOrder} de ${s.visits} visitas viraram pedido. Bom trabalho.`);
  }
  const top = districts[0];
  if (top && s.revenue > 0 && top.sold / s.revenue >= 0.5 && districts.length > 1)
    congrats.push(`${top.district} rendeu ${pct(top.sold / s.revenue)} do dia: visitar clientes vizinhos em sequência funcionou.`);
  if (s.totalMinutes >= 120 && s.customerMinutes / s.totalMinutes >= 0.4)
    congrats.push(`${pct(s.customerMinutes / s.totalMinutes)} do tempo foi com cliente. Ótimo uso do dia.`);

  const repeated = sequence.filter((d, i) => sequence.indexOf(d) !== i && d !== "Sem bairro");
  if (repeated.length) kaizen.push(`Você voltou a ${[...new Set(repeated)].join(", ")} depois de sair de lá. Agrupar as visitas do mesmo bairro evita ida e volta.`);
  if (s.kmPerVisit !== null && input.averageKmPerVisit !== null && s.kmPerVisit > input.averageKmPerVisit * 1.3)
    kaizen.push(`${s.kmPerVisit.toLocaleString("pt-BR")} km por visita hoje, contra ${input.averageKmPerVisit.toLocaleString("pt-BR")} na sua média. Comece pelos clientes mais perto uns dos outros.`);
  else if (s.kmPerVisit !== null && s.kmPerVisit >= 15)
    kaizen.push(`${s.kmPerVisit.toLocaleString("pt-BR")} km por visita. Agrupar clientes da mesma região no mesmo dia reduz a estrada.`);
  if (s.stoppedMinutes >= 45)
    kaizen.push(`${Math.floor(s.stoppedMinutes / 60)}h${String(s.stoppedMinutes % 60).padStart(2, "0")} parado fora de cliente. Dá para encaixar uma prospecção perto dessas paradas.`);
  if (s.visits > 0 && s.visitsWithOrder === 0)
    kaizen.push("Nenhuma visita virou pedido hoje. Amanhã, leve a sugestão de reposição de cada cliente e pergunte o volume da semana.");

  const groups = new Map<string, typeof input.overdue>();
  for (const c of input.overdue) {
    const key = c.district || "Sem bairro";
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const best = [...groups.entries()].filter(([k]) => k !== "Sem bairro").sort((a, b) => b[1].length - a[1].length)[0] ?? [...groups.entries()][0];
  const tomorrow = best
    ? {
        district: best[0],
        customers: best[1].slice(0, 5).map((c) => ({ id: c.id, name: c.name, daysSince: c.daysSince })),
        text: `Amanhã, comece por ${best[0] === "Sem bairro" ? "estes clientes" : best[0]}: ${best[1].length} ${best[1].length === 1 ? "cliente passou" : "clientes passaram"} do ritmo de compra (${best[1].slice(0, 3).map((c) => c.name).join(", ")}${best[1].length > 3 ? "…" : ""}).`,
      }
    : null;
  return { districts, districtOf: input.districtOf, congrats, kaizen, tomorrow };
}

// ───────────────────────── Ficha do cliente ─────────────────────────

export type BriefInput = {
  sellerName: string;
  hasAddress: boolean;
  orders: Array<{ date: Date; total: number; products: Array<{ name: string; amount: number; kg: number }> }>;
  receivables: Array<{ dueDate: Date; paymentDate: Date | null; status: string; openAmount: number }>;
  visits: Array<{ visitAt: Date; outcome: string; facts: string; nextAction: string | null; nextActionAt: Date | null; contactName: string | null }>;
  now: Date;
};

const COMPETITOR = /concorr|mais barat|outro fornecedor|outra marca|pre[çc]o alto|achou caro|t[aá] caro/i;
const INTEREST = /quer |interess|cota[çc][aã]o|proposta|teste|degust|gostou/i;

/** Ritmo de compra: mediana dos intervalos entre pedidos (dias). */
export function purchaseRhythm(dates: Date[]) {
  const sorted = [...dates].map((d) => d.getTime()).sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((t, i) => (t - sorted[i]!) / DAY).filter((g) => g >= 1);
  if (!gaps.length) return null;
  gaps.sort((a, b) => a - b);
  return Math.round(gaps[Math.floor(gaps.length / 2)]!);
}

const firstSentence = (text: string) => text.split(/(?<=[.!?])\s/)[0]!.trim().slice(0, 90);

/**
 * Ficha do cliente para a visita: SWOT, etapa no Kanban, plano 5W2H da
 * próxima ação e as perguntas SPIN — tudo a partir de pedidos, pagamentos e
 * relatos de visita.
 */
export function customerBrief(input: BriefInput) {
  const now = input.now.getTime();
  const orders = [...input.orders].sort((a, b) => a.date.getTime() - b.date.getTime());
  const last = orders.at(-1);
  const daysSince = last ? Math.floor((now - last.date.getTime()) / DAY) : null;
  const rhythm = purchaseRhythm(orders.map((o) => o.date));
  const ticket = orders.length ? orders.reduce((t, o) => t + o.total, 0) / orders.length : null;

  const byProduct = new Map<string, { amount: number; kg: number; months: Set<string> }>();
  for (const o of orders) for (const p of o.products) {
    const row = byProduct.get(p.name) ?? { amount: 0, kg: 0, months: new Set<string>() };
    row.amount += p.amount;
    row.kg += p.kg;
    row.months.add(o.date.toISOString().slice(0, 7));
    byProduct.set(p.name, row);
  }
  const products = [...byProduct.entries()].sort((a, b) => b[1].amount - a[1].amount);
  const topProduct = products[0]?.[0] ?? null;

  const paid = input.receivables.filter((r) => r.paymentDate);
  const late = paid.filter((r) => r.paymentDate!.getTime() - r.dueDate.getTime() > DAY);
  const overdueOpen = input.receivables.filter((r) => r.openAmount > 0 && r.dueDate.getTime() < spDayStart(input.now).getTime());
  const overdueAmount = overdueOpen.reduce((t, r) => t + r.openAmount, 0);
  const visits = [...input.visits].sort((a, b) => b.visitAt.getTime() - a.visitAt.getTime());
  const lastVisit = visits[0] ?? null;
  const competitorVisit = visits.slice(0, 5).find((v) => COMPETITOR.test(v.facts));
  const interestVisit = visits.slice(0, 3).find((v) => INTEREST.test(v.facts) || ["INTERESSADO", "COTACAO"].includes(v.outcome));

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const opportunities: string[] = [];
  const threats: string[] = [];

  if (topProduct && byProduct.get(topProduct)!.months.size >= 2) strengths.push(`Compra ${topProduct} em ${byProduct.get(topProduct)!.months.size} meses`);
  else if (topProduct) strengths.push(`Já compra ${topProduct}`);
  if (paid.length >= 2 && late.length === 0) strengths.push("Paga em dia");
  if (rhythm && daysSince !== null && daysSince <= rhythm) strengths.push(`Compra a cada ~${rhythm} dias e está no ritmo`);
  if (!orders.length) strengths.push(lastVisit ? "Já conhece a Bispo pela visita" : "Cliente novo na carteira");

  if (paid.length >= 2 && late.length) weaknesses.push(`Atrasou ${late.length} de ${paid.length} pagamentos`);
  if (products.length === 1 && orders.length >= 2) weaknesses.push("Compra só uma linha de café");
  if (orders.length >= 6) {
    const recent = orders.slice(-3).reduce((t, o) => t + o.total, 0) / 3;
    const before = orders.slice(-6, -3).reduce((t, o) => t + o.total, 0) / 3;
    if (before > 0 && recent < before * 0.8) weaknesses.push(`Pedidos menores: ${brl(recent)} contra ${brl(before)} antes`);
  }

  if (interestVisit) opportunities.push(`Mostrou interesse: "${firstSentence(interestVisit.facts)}"`);
  if (products.length >= 1 && products.length < 3 && orders.length >= 2) opportunities.push("Apresentar outra linha (degustação)");
  if (rhythm && ticket) opportunities.push(`Pedido recorrente a cada ${rhythm} dias (~${brl(ticket)})`);

  if (rhythm && daysSince !== null && daysSince > rhythm * 1.3) threats.push(`Sem compra há ${daysSince} dias (ritmo de ${rhythm})`);
  else if (!rhythm && daysSince !== null && daysSince > 45) threats.push(`Sem compra há ${daysSince} dias`);
  if (competitorVisit) threats.push(`Citou concorrente ou preço: "${firstSentence(competitorVisit.facts)}"`);
  if (overdueAmount > 0) threats.push(`${brl(overdueAmount)} vencido em aberto`);

  // Kanban do relacionamento.
  const stage = !orders.length
    ? interestVisit ? "Negociando" : lastVisit ? "Primeiro contato" : "Novo"
    : overdueAmount > 0 ? "Cobrança"
    : rhythm && daysSince !== null && daysSince > rhythm * 2 ? "Inativo"
    : rhythm && daysSince !== null && daysSince > rhythm * 1.3 ? "Em risco"
    : interestVisit ? "Negociando" : "Cliente ativo";

  // 5W2H: a próxima ação combinada, ou a que os números pedem.
  const pending = lastVisit?.nextAction ? lastVisit : null;
  const what = pending?.nextAction
    ?? (overdueAmount > 0 ? `Combinar o pagamento de ${brl(overdueAmount)}`
      : stage === "Em risco" || stage === "Inativo" ? `Oferecer reposição${topProduct ? ` de ${topProduct}` : ""}`
      : !orders.length ? "Apresentar os cafés e deixar degustação"
      : `Reposição${topProduct ? ` de ${topProduct}` : ""} e apresentar outra linha`);
  const why = overdueAmount > 0 ? "Manter o crédito do cliente em dia"
    : stage === "Em risco" || stage === "Inativo" ? "Recuperar o ritmo de compra"
    : !orders.length ? "Transformar o contato em primeiro pedido"
    : pending ? "Cumprir o que foi combinado na última visita" : "Aumentar o pedido médio";
  const whenDate = pending?.nextActionAt ?? new Date(spDayStart(input.now).getTime() + DAY + 12 * 3_600_000);
  const plan = {
    what,
    why,
    who: input.sellerName || "Vendedor",
    when: whenDate.toISOString(),
    where: input.hasAddress ? "Visita presencial" : "WhatsApp ou ligação",
    how: overdueAmount > 0 ? "Mensagem gentil + PDF de cobrança" : topProduct ? `Levar ${topProduct} e a tabela de preços` : "Levar amostras das linhas",
    howMuch: ticket ? `~${brl(ticket)} (pedido médio)` : "Primeiro pedido",
  };

  const product = topProduct ?? "café";
  const spin = {
    situation: `Quanto ${product} vocês usam por semana, e quem decide a compra?`,
    problem: daysSince !== null && rhythm && daysSince > rhythm ? "Faltou café ou vocês compraram de outro fornecedor nas últimas semanas?" : "O que mais incomoda hoje no café que vocês servem ou vendem?",
    implication: "Quando falta café ou a qualidade cai, quanto isso custa em vendas e em clientes?",
    need: rhythm ? `Se eu deixar a entrega programada a cada ${rhythm} dias, resolve para você?` : "Se eu garantir a entrega no dia certo, com o mesmo padrão, faz sentido começar com um pedido teste?",
  };

  return {
    stage,
    daysSince,
    rhythm,
    ticket: ticket !== null ? Math.round(ticket) : null,
    topProduct,
    swot: { strengths: strengths.slice(0, 3), weaknesses: weaknesses.slice(0, 3), opportunities: opportunities.slice(0, 3), threats: threats.slice(0, 3) },
    plan,
    spin,
  };
}
