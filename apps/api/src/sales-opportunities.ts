/**
 * Oportunidades de venda: cada "lente" é um método consagrado, aplicado a um tipo de dado.
 * Tudo aqui é função pura (testável). O controller só busca os dados.
 *
 * - Ciclo de recompra (RFM)  → clientes que passaram do próprio ritmo de compra
 * - Coorte / 2º pedido       → clientes que compraram uma vez e não voltaram
 * - Afinidade de produtos    → "quem compra X também compra Y" (cesta de compras)
 * - Ticket caindo            → cliente que continua comprando, mas menos (participação na compra dele)
 * - Lei de Pareto (80/20)    → os poucos clientes que fazem a maior parte da receita
 * - Território                → prospects a poucos minutos dos clientes que já compram
 * - Matriz BCG                → cafés estrela, vaca leiteira, interrogação e abacaxi
 * - Lei de Hick               → menos opções, decisão mais rápida: o trio de entrada
 */

export type OpportunityCustomer = {
  customerId: string;
  name: string;
  city: string | null;
  phone: string | null;
  ownerKey: string;
  orders: number;
  firstOrder: string; // AAAA-MM-DD
  lastOrder: string;
  revenue: number; // total histórico
  revenueYear: number; // últimos 365 dias
  lastTotals: number[]; // valor dos pedidos, do mais recente para o mais antigo (até 8)
  lat?: number | null;
  lng?: number | null;
};

export type ProspectPoint = { id: string; name: string; city: string | null; segment: string | null; stage: string; phone: string | null; lat: number; lng: number };
/** coffee = café base (mesmo nome da aba Margem), para achar a margem. */
export type ProductStat = { product: string; coffee?: string | null; revenue90: number; revenuePrev90: number; buyers: number; repeatBuyers: number };
/** Margem bruta (%) de cada café base, regra da aba Margem. */
export type Margins = Record<string, number>;
export type BcgQuadrant = "estrela" | "vaca" | "interrogacao" | "abacaxi";
export type ProductInsight = { name: string; quadrant?: BcgQuadrant; share: number; growth: number | null; repeat: number; buyers: number; margin: number | null; note: string };

/** offerable=false: white label ou café feito para um cliente (não se oferece a outros). */
export type CustomerProduct = { customerId: string; product: string; orders: number; revenue: number; lastOrder: string; offerable?: boolean; coffee?: string | null };

export type OpportunityKind = "overdue" | "second" | "cross" | "shrinking" | "pareto" | "territory" | "bcg" | "hick" | "margin";

export type OpportunityItem = {
  customerId: string;
  name: string;
  city: string | null;
  phone: string | null;
  ownerKey: string;
  detail: string;
  suggestion: string;
  value: number;
  href?: string;
};

export type Opportunity = {
  kind: OpportunityKind;
  title: string;
  why: string;
  method: { name: string; idea: string };
  chance: "alta" | "média" | "proteger";
  value: number;
  valueLabel: string;
  action: string;
  approach: string[];
  items: OpportunityItem[];
  products?: ProductInsight[];
};

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);
const avg = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0);
const brl = (value: number) => `R$ ${Math.round(value).toLocaleString("pt-BR")}`;
const round = (value: number) => Math.round(value * 100) / 100;

/** Roteiros curtos, inspirados em métodos de venda consultiva (SPIN, Challenger, venda por valor). */
const APPROACH: Record<OpportunityKind, string[]> = {
  overdue: [
    "Abra pelo cliente, não pelo produto: \"Como está o giro do café aí? Lembrei que vocês costumam repor nesta época.\"",
    "Pergunte antes de oferecer (SPIN): o que mudou no movimento, se sobrou estoque, se algo não agradou.",
    "Ofereça o pedido de sempre já montado, com data de entrega. Facilite o \"sim\".",
    "Se houve problema, resolva na hora e registre na visita. Cliente recuperado costuma ficar mais fiel.",
  ],
  second: [
    "O 2º pedido é o que transforma comprador em cliente. Ligue para saber como foi a experiência com o café.",
    "Pergunte como os clientes dele reagiram e qual perfil saiu mais.",
    "Proponha recorrência simples: mesmo pedido a cada 15 ou 30 dias, sem precisar pedir.",
    "Leve uma amostra do café vizinho ao que ele gostou para a próxima entrega.",
  ],
  cross: [
    "Use a prova social: \"Os clientes que levam este café quase sempre levam também aquele.\"",
    "Ofereça como complemento do pedido que ele já faz, não como venda nova.",
    "Sugira 1 pacote para teste na próxima entrega. Prova vende café melhor que argumento.",
    "Explique em uma frase a diferença de sabor (ex.: mais doce, mais encorpado) para ele repetir ao cliente final.",
  ],
  shrinking: [
    "O cliente continua comprando, mas menos: provavelmente divide a compra com outro fornecedor.",
    "Pergunte com franqueza (Challenger): \"Notei que os pedidos diminuíram. O que posso fazer para voltar ao volume de antes?\"",
    "Descubra o motivo: preço, prazo, embalagem, mix ou movimento da loja. Cada um tem uma resposta diferente.",
    "Proponha uma condição para o volume antigo (frete, prazo ou preço por kg na faixa maior).",
  ],
  territory: [
    "Encaixe o prospect na rota do cliente que você já visita: custo quase zero de deslocamento.",
    "Use o cliente vizinho como referência: \"Atendemos o X aqui perto há meses.\" (prova social local).",
    "Leve uma amostra pronta para degustação. Café se vende na xícara.",
    "Registre a visita no Prospecção para o próximo passo não se perder.",
  ],
  bcg: [
    "Estrela é o café que cresce e já vende bem: é o que mais fácil entra em cliente novo.",
    "Ofereça a Estrela para quem ainda não compra, como complemento do pedido de sempre.",
    "Vaca leiteira sustenta o caixa: não deixe faltar e mantenha o preço.",
    "Interrogação precisa de prova (degustação); abacaxi, de decisão: rever preço, embalagem ou tirar do catálogo.",
  ],
  margin: [
    "Não troque o café que o cliente ama: ofereça o de maior margem como alternativa ou como segundo café.",
    "Venda pelo sabor e pela história, não pelo preço: \"Este tem mais doçura e o seu cliente vai notar.\"",
    "Mande uma amostra junto do próximo pedido. Se agradar, ele mesmo pede a troca.",
    "Margem maior para a Bispo é o que paga a visita, a entrega e o crescimento.",
  ],
  hick: [
    "Lei de Hick: quanto mais opções, mais demora e mais indecisão. Para cliente novo, mostre 3 cafés, não o catálogo inteiro.",
    "Apresente o trio de entrada com uma frase de sabor cada (ex.: doce, frutado, intenso).",
    "Pergunte qual perfil os clientes dele pedem e indique 1 do trio. Decisão guiada fecha mais rápido.",
    "O resto do catálogo entra depois, quando ele já confia na Bispo.",
  ],
  pareto: [
    "Estes são os clientes que sustentam a empresa. Eles nunca podem se sentir \"mais um\".",
    "Visita presencial todo mês, prioridade na torra e um contato direto para resolver qualquer coisa.",
    "Pergunte o que mais eles compram de outros fornecedores e que a Bispo poderia oferecer.",
    "Ao mesmo tempo, desenvolva clientes médios: nenhum cliente deveria passar de 20% da receita.",
  ],
};

export type OpportunityInput = {
  customers: OpportunityCustomer[];
  products: CustomerProduct[];
  today: string;
  prospects?: ProspectPoint[];
  productStats?: ProductStat[];
  catalogSize?: number;
  margins?: Margins;
};

const marginOf = (margins: Margins, ...names: Array<string | null | undefined>) => {
  for (const name of names) if (name && Number.isFinite(margins[name])) return margins[name]!;
  return null;
};
const pct = (value: number | null) => (value === null ? "margem a calcular" : `margem ${Math.round(value)}%`);

/** Ciclo de recompra: passou de 1,5× o intervalo médio dele, mas ainda não está perdido (até 150 dias). */
export function overdueCustomers(customers: OpportunityCustomer[], products: CustomerProduct[], today: string): Opportunity | null {
  const favorite = favoriteProducts(products);
  const items = customers
    .filter((c) => c.orders >= 2)
    .map((c) => {
      const cycle = daysBetween(c.firstOrder, c.lastOrder) / (c.orders - 1);
      const idle = daysBetween(c.lastOrder, today);
      return { c, cycle: Math.max(cycle, 7), idle };
    })
    .filter(({ cycle, idle }) => idle > cycle * 1.5 && idle <= 150)
    .map(({ c, cycle, idle }) => {
      const ticket = avg(c.lastTotals.slice(0, 3));
      return {
        customerId: c.customerId,
        name: c.name,
        city: c.city,
        phone: c.phone,
        ownerKey: c.ownerKey,
        detail: `comprava a cada ${Math.round(cycle)} dias · último pedido há ${idle}`,
        suggestion: favorite.get(c.customerId) ? `Pedido de sempre: ${favorite.get(c.customerId)}` : "Pedido de sempre",
        value: round(ticket),
      };
    })
    .sort((a, b) => b.value - a.value);
  if (!items.length) return null;
  const value = items.reduce((s, i) => s + i.value, 0);
  return {
    kind: "overdue",
    title: `${items.length} cliente(s) atrasado(s) no próprio ritmo`,
    why: "Compravam com regularidade e passaram do intervalo normal deles. Ainda não são perdidos: é o melhor momento de ligar.",
    method: { name: "Ciclo de recompra · RFM", idea: "recência, frequência e valor: o método do varejo para prever quem vai parar de comprar" },
    chance: "alta",
    value,
    valueLabel: brl(value),
    action: "Ligar esta semana",
    approach: APPROACH.overdue,
    items,
  };
}

/** Coorte: 1 pedido há 20 a 150 dias. Valor esperado = 1/3 dos primeiros pedidos (taxa realista de retorno). */
export function secondOrder(customers: OpportunityCustomer[], products: CustomerProduct[], today: string): Opportunity | null {
  const favorite = favoriteProducts(products);
  const items = customers
    .filter((c) => c.orders === 1)
    .map((c) => ({ c, idle: daysBetween(c.lastOrder, today) }))
    .filter(({ idle }) => idle >= 20 && idle <= 150)
    .map(({ c, idle }) => ({
      customerId: c.customerId,
      name: c.name,
      city: c.city,
      phone: c.phone,
      ownerKey: c.ownerKey,
      detail: `1 pedido de ${brl(c.lastTotals[0] ?? c.revenue)} há ${idle} dias`,
      suggestion: favorite.get(c.customerId) ? `Repetir ${favorite.get(c.customerId)} com entrega a cada 15 ou 30 dias` : "Propor recorrência",
      value: round(c.lastTotals[0] ?? c.revenue),
    }))
    .sort((a, b) => b.value - a.value);
  if (!items.length) return null;
  const repeat = customers.length ? customers.filter((c) => c.orders >= 2).length / customers.length : 0;
  const value = items.reduce((s, i) => s + i.value, 0) / 3;
  return {
    kind: "second",
    title: `${items.length} cliente(s) compraram só uma vez`,
    why: `Hoje ${Math.round(repeat * 100)}% dos clientes compram de novo. Se 1 em cada 3 destes voltar, entra o valor ao lado.`,
    method: { name: "Coorte de clientes · 2º pedido", idea: "a recompra é a métrica nº 1 de crescimento em negócios de reposição" },
    chance: "média",
    value,
    valueLabel: brl(value),
    action: "Propor recorrência",
    approach: APPROACH.second,
    items,
  };
}

/** Afinidade: regra X → Y com confiança ≥ 50% e pelo menos 3 clientes comprando os dois. */
export function crossSell(customers: OpportunityCustomer[], allProducts: CustomerProduct[]): Opportunity | null {
  const products = allProducts.filter((p) => p.offerable !== false);
  const byCustomer = new Map<string, Map<string, CustomerProduct>>();
  for (const row of products) {
    if (!byCustomer.has(row.customerId)) byCustomer.set(row.customerId, new Map());
    byCustomer.get(row.customerId)!.set(row.product, row);
  }
  const buyers = new Map<string, number>();
  const both = new Map<string, number>();
  const lineValue = new Map<string, number[]>();
  for (const items of byCustomer.values()) {
    const names = [...items.keys()];
    for (const x of names) {
      buyers.set(x, (buyers.get(x) ?? 0) + 1);
      const row = items.get(x)!;
      if (row.orders > 0) lineValue.set(x, [...(lineValue.get(x) ?? []), row.revenue / row.orders]);
      for (const y of names) if (x !== y) both.set(`${x}\u0000${y}`, (both.get(`${x}\u0000${y}`) ?? 0) + 1);
    }
  }
  const rules: Array<{ x: string; y: string; confidence: number }> = [];
  for (const [key, count] of both) {
    const [x, y] = key.split("\u0000") as [string, string];
    const base = buyers.get(x) ?? 0;
    if (count >= 3 && base >= 4 && count / base >= 0.5) rules.push({ x, y, confidence: count / base });
  }
  rules.sort((a, b) => b.confidence - a.confidence);
  const info = new Map(customers.map((c) => [c.customerId, c]));
  const items: OpportunityItem[] = [];
  for (const [customerId, bought] of byCustomer) {
    const customer = info.get(customerId);
    if (!customer) continue;
    const offers = rules.filter((r) => bought.has(r.x) && !bought.has(r.y));
    const seen = new Set<string>();
    const unique = offers.filter((r) => (seen.has(r.y) ? false : (seen.add(r.y), true))).slice(0, 2);
    if (!unique.length) continue;
    const value = unique.reduce((s, r) => s + avg(lineValue.get(r.y) ?? []) * r.confidence, 0);
    items.push({
      customerId,
      name: customer.name,
      city: customer.city,
      phone: customer.phone,
      ownerKey: customer.ownerKey,
      detail: unique.map((r) => `leva ${r.x}: ${Math.round(r.confidence * 100)}% também levam ${r.y}`).join(" · "),
      suggestion: `Oferecer ${unique.map((r) => r.y).join(" e ")}`,
      value: round(value),
    });
  }
  items.sort((a, b) => b.value - a.value);
  if (!items.length) return null;
  const value = items.reduce((s, i) => s + i.value, 0);
  const best = rules[0]!;
  return {
    kind: "cross",
    title: `${items.length} oferta(s) certeira(s) de venda cruzada`,
    why: `Quem compra ${best.x} leva ${best.y} em ${Math.round(best.confidence * 100)}% dos casos. Estes clientes ainda não levaram o café que combina com o que já compram.`,
    method: { name: "Afinidade de produtos · cesta de compras", idea: "o \"quem comprou isto também comprou\" usado pelos maiores varejistas" },
    chance: "média",
    value,
    valueLabel: brl(value),
    action: "Oferecer no próximo pedido",
    approach: APPROACH.cross,
    items,
  };
}

/** Ticket caindo: 4+ pedidos, últimos 2 abaixo de 60% da média dos anteriores, e ainda ativo (até 90 dias). */
export function shrinkingCustomers(customers: OpportunityCustomer[], today: string): Opportunity | null {
  const items = customers
    .filter((c) => c.lastTotals.length >= 4 && daysBetween(c.lastOrder, today) <= 90)
    .map((c) => ({ c, recent: avg(c.lastTotals.slice(0, 2)), before: avg(c.lastTotals.slice(2)) }))
    .filter(({ recent, before }) => before > 0 && recent < before * 0.6)
    .map(({ c, recent, before }) => ({
      customerId: c.customerId,
      name: c.name,
      city: c.city,
      phone: c.phone,
      ownerKey: c.ownerKey,
      detail: `pedido médio caiu de ${brl(before)} para ${brl(recent)}`,
      suggestion: "Descobrir o motivo e propor condição para o volume antigo",
      value: round(before - recent),
    }))
    .sort((a, b) => b.value - a.value);
  if (!items.length) return null;
  const value = items.reduce((s, i) => s + i.value, 0);
  return {
    kind: "shrinking",
    title: `${items.length} cliente(s) comprando menos que antes`,
    why: "Continuam ativos, mas o pedido encolheu. Em geral é compra dividida com outro fornecedor: dá para recuperar.",
    method: { name: "Participação na compra do cliente", idea: "crescer dentro de quem já compra é mais barato que conquistar cliente novo" },
    chance: "média",
    value,
    valueLabel: `${brl(value)} por pedido`,
    action: "Conversar sobre o volume",
    approach: APPROACH.shrinking,
    items,
  };
}

/** Pareto: os clientes que fazem 80% da receita dos últimos 365 dias. */
export function paretoCustomers(customers: OpportunityCustomer[], today: string) {
  const active = customers.filter((c) => c.revenueYear > 0).sort((a, b) => b.revenueYear - a.revenueYear);
  const total = active.reduce((s, c) => s + c.revenueYear, 0);
  let sum = 0;
  const top: OpportunityCustomer[] = [];
  for (const c of active) {
    if (sum >= total * 0.8) break;
    top.push(c);
    sum += c.revenueYear;
  }
  const biggestShare = total > 0 && active[0] ? active[0].revenueYear / total : 0;
  const opportunity: Opportunity | null = top.length
    ? {
        kind: "pareto",
        title: `${top.length} de ${active.length} clientes fazem 80% da receita`,
        why:
          biggestShare >= 0.2
            ? `O maior cliente sozinho faz ${Math.round(biggestShare * 100)}% da receita do ano. Proteger estes clientes vale mais que qualquer venda nova; ao mesmo tempo, é preciso diluir o risco.`
            : "Estes são os clientes que sustentam a empresa. Proteja e cresça dentro deles.",
        method: { name: "Lei de Pareto · 80/20", idea: "poucos fazem a maior parte do resultado: energia primeiro onde está o dinheiro" },
        chance: "proteger",
        value: sum,
        valueLabel: `${brl(sum)}/ano a proteger`,
        action: "Visita mensal",
        approach: APPROACH.pareto,
        items: top.map((c) => ({
          customerId: c.customerId,
          name: c.name,
          city: c.city,
          phone: c.phone,
          ownerKey: c.ownerKey,
          detail: `${Math.round((c.revenueYear / total) * 100)}% da receita · último pedido há ${daysBetween(c.lastOrder, today)} dias`,
          suggestion: daysBetween(c.lastOrder, today) > 30 ? "Visitar já: mais de 30 dias sem pedido" : "Manter visita mensal",
          value: round(c.revenueYear),
        })),
      }
    : null;
  return { opportunity, total, topCount: top.length, activeCount: active.length, biggestShare };
}

const STAGE: Record<string, { chance: number; label: string; next: string }> = {
  DEGUSTACAO: { chance: 0.35, label: "já degustou", next: "Fechar o primeiro pedido" },
  VISITADO: { chance: 0.2, label: "já visitado", next: "Levar amostra e marcar degustação" },
  CONTATADO: { chance: 0.12, label: "já contatado", next: "Agendar visita com degustação" },
  NAO_CONTATADO: { chance: 0.06, label: "ainda sem contato", next: "Passar junto da visita ao cliente vizinho" },
};

/** Território: prospects a até `radiusKm` de um cliente ativo (mesma rota). Valor = 1º pedido médio × chance pela etapa. */
export function territory(customers: OpportunityCustomer[], prospects: ProspectPoint[], today: string, radiusKm = 2): Opportunity | null {
  const anchors = customers.filter((c) => c.lat != null && c.lng != null && daysBetween(c.lastOrder, today) <= 180);
  if (!anchors.length || !prospects.length) return null;
  const firsts = customers.map((c) => c.lastTotals[c.lastTotals.length - 1] ?? 0).filter((v) => v > 0);
  const firstTicket = firsts.length ? [...firsts].sort((a, b) => a - b)[Math.floor(firsts.length / 2)]! : 500;
  const items: Array<OpportunityItem & { rank: number }> = [];
  for (const p of prospects) {
    let best: { c: OpportunityCustomer; km: number } | null = null;
    for (const c of anchors) {
      const km = haversine(p.lat, p.lng, Number(c.lat), Number(c.lng));
      if (km <= radiusKm && (!best || km < best.km)) best = { c, km };
    }
    if (!best) continue;
    const stage = STAGE[p.stage] ?? STAGE.NAO_CONTATADO!;
    items.push({
      customerId: p.id,
      name: p.name,
      city: p.city,
      phone: p.phone,
      ownerKey: best.c.ownerKey,
      detail: `${p.segment ? `${p.segment} · ` : ""}${stage.label} · a ${best.km.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km de ${best.c.name}`,
      suggestion: stage.next,
      value: round(firstTicket * stage.chance),
      href: `/prospeccao?id=${encodeURIComponent(p.id)}`,
      rank: stage.chance * 10 - best.km,
    });
  }
  if (!items.length) return null;
  items.sort((a, b) => b.rank - a.rank);
  const top: OpportunityItem[] = items.slice(0, 30).map((entry) => {
    const item: OpportunityItem & { rank?: number } = { ...entry };
    delete item.rank;
    return item;
  });
  const value = top.reduce((s, i) => s + i.value, 0);
  const cities = new Map<string, number>();
  for (const p of prospects) if (p.city) cities.set(p.city, (cities.get(p.city) ?? 0) + 1);
  const covered = new Set(customers.map((c) => c.city).filter(Boolean));
  const blank = [...cities].filter(([city, n]) => n >= 10 && !covered.has(city)).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return {
    kind: "territory",
    title: `${items.length} prospect(s) a menos de ${radiusKm} km de quem já compra`,
    why: `Dá para visitar junto da rota que já existe, sem custo extra de deslocamento.${blank.length ? ` Espaço em branco: ${blank.map(([city, n]) => `${city} (${n} prospects, nenhum cliente)`).join(", ")}.` : ""}`,
    method: { name: "Território · raio de visita", idea: "vender perto de onde já se vende: rota mais curta, prova social do vizinho" },
    chance: "média",
    value,
    valueLabel: brl(value),
    action: "Encaixar na rota",
    approach: APPROACH.territory,
    items: top,
  };
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Matriz BCG dos cafés: participação (últimos 90 dias) × crescimento (vs. 90 dias anteriores). */
export function bcgMatrix(stats: ProductStat[], margins: Margins = {}): ProductInsight[] {
  const live = stats.filter((s) => s.revenue90 > 0);
  const total = live.reduce((s, p) => s + p.revenue90, 0);
  if (!total) return [];
  const shares = live.map((p) => p.revenue90 / total).sort((a, b) => a - b);
  const median = shares[Math.floor(shares.length / 2)] ?? 0;
  return live
    .map((p) => {
      const share = p.revenue90 / total;
      const growth = p.revenuePrev90 > 0 ? p.revenue90 / p.revenuePrev90 - 1 : null; // null = café novo
      const growing = growth === null || growth >= 0.1;
      const big = share >= median;
      const quadrant: BcgQuadrant = big ? (growing ? "estrela" : "vaca") : growing ? "interrogacao" : "abacaxi";
      const repeat = p.buyers ? p.repeatBuyers / p.buyers : 0;
      const margin = marginOf(margins, p.product, p.coffee);
      const note = `${Math.round(share * 100)}% da venda · ${growth === null ? "novo" : `${growth >= 0 ? "+" : ""}${Math.round(growth * 100)}%`} · ${pct(margin)} · ${p.buyers} cliente(s)`;
      return { name: p.product, quadrant, share, growth, repeat, buyers: p.buyers, margin, note };
    })
    .sort((a, b) => b.share - a.share);
}

/** BCG → venda: oferecer as Estrelas para os clientes ativos que ainda não compram nenhuma. */
export function bcgOpportunity(customers: OpportunityCustomer[], products: CustomerProduct[], stats: ProductStat[], today: string, margins: Margins = {}): Opportunity | null {
  const matrix = bcgMatrix(stats, margins);
  // Só indica Estrela que já provou com vários clientes (3 ou mais).
  const stars = matrix.filter((p) => p.quadrant === "estrela" && p.buyers >= 3).slice(0, 2);
  if (!matrix.length || !stars.length) return null;
  const starNames = new Set(stars.map((s) => s.name));
  const bought = new Map<string, Set<string>>();
  for (const row of products) {
    if (!bought.has(row.customerId)) bought.set(row.customerId, new Set());
    bought.get(row.customerId)!.add(row.product);
  }
  const lineValue = (name: string) => {
    const rows = products.filter((p) => p.product === name && p.orders > 0);
    return rows.length ? avg(rows.map((r) => r.revenue / r.orders)) : 0;
  };
  const starValue = avg(stars.map((s) => lineValue(s.name)));
  const items = customers
    .filter((c) => daysBetween(c.lastOrder, today) <= 120)
    .filter((c) => ![...(bought.get(c.customerId) ?? [])].some((p) => starNames.has(p)))
    .map((c) => ({
      customerId: c.customerId,
      name: c.name,
      city: c.city,
      phone: c.phone,
      ownerKey: c.ownerKey,
      detail: `compra ativo, ainda não leva ${stars.map((s) => s.name).join(" nem ")}`,
      suggestion: `Oferecer ${stars[0]!.name} como complemento`,
      value: round(starValue * 0.3),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const value = items.reduce((s, i) => s + i.value, 0);
  return {
    kind: "bcg",
    title: items.length ? `Leve as Estrelas para ${items.length} cliente(s) que ainda não compram` : "Matriz BCG dos cafés",
    why: `Estrelas agora: ${stars.map((s) => s.name).join(" e ")} (vendem bem e crescem). São os cafés que entram mais fácil em cliente novo.`,
    method: { name: "Matriz BCG", idea: "participação × crescimento: onde investir esforço de venda em cada café" },
    chance: "média",
    value,
    valueLabel: items.length ? brl(value) : "mapa dos cafés",
    action: "Oferecer a Estrela",
    approach: APPROACH.bcg,
    items,
    products: matrix.slice(0, 16),
  };
}

/** Lei de Hick: o trio de entrada (cafés com mais recompra) para clientes novos (até 2 pedidos, ativos). */
export function hickOpportunity(customers: OpportunityCustomer[], stats: ProductStat[], today: string, catalogSize: number, margins: Margins = {}): Opportunity | null {
  // Trio de entrada: cafés que já provaram recompra (3+ clientes e ao menos 1 em cada 4 volta),
  // ordenados pela MARGEM para a Bispo; sem margem calculada, pela recompra.
  const proven = stats
    .filter((p) => p.buyers >= 3)
    .map((p) => ({ p, repeat: p.repeatBuyers / p.buyers, margin: marginOf(margins, p.product, p.coffee) }))
    .filter((r) => r.repeat >= 0.25);
  const ranked = proven
    .sort((a, b) => (b.margin ?? -1) - (a.margin ?? -1) || b.repeat - a.repeat || b.p.revenue90 - a.p.revenue90)
    .slice(0, 3);
  if (ranked.length < 2) return null;
  const byMargin = ranked.some((r) => r.margin !== null);
  const trio: ProductInsight[] = ranked.map(({ p, repeat, margin }) => ({
    name: p.product, share: 0, growth: null, repeat, buyers: p.buyers, margin,
    note: `${pct(margin)} · ${Math.round(repeat * 100)}% de quem prova volta a comprar · ${p.buyers} cliente(s)`,
  }));
  const names = trio.map((t) => t.name).join(", ");
  const items = customers
    .filter((c) => c.orders <= 2 && daysBetween(c.lastOrder, today) <= 120)
    .map((c) => ({
      customerId: c.customerId,
      name: c.name,
      city: c.city,
      phone: c.phone,
      ownerKey: c.ownerKey,
      detail: `${c.orders} pedido(s) · cliente em formação`,
      suggestion: `Apresentar só o trio: ${names}`,
      value: 0,
    }));
  return {
    kind: "hick",
    title: `Ofereça ${trio.length} cafés, não ${catalogSize}`,
    why: byMargin
      ? `Trio de entrada: ${names}. São os cafés de maior margem para a Bispo entre os que os clientes já compram de novo. Menos opções, decisão mais rápida, mais lucro por pedido.`
      : `Trio de entrada: ${names}, os cafés com mais recompra. Menos opções, decisão mais rápida e cliente que volta.`,
    method: { name: "Lei de Hick + margem", idea: "o tempo de decisão cresce com o número de opções: escolha guiada, puxando os cafés que mais rendem" },
    chance: "média",
    value: 0,
    valueLabel: "trio de entrada",
    action: "Usar com clientes novos",
    approach: APPROACH.hick,
    items,
    products: trio,
  };
}

/**
 * Troca por mais margem: cliente ativo que compra um café com margem bem abaixo dos cafés do trio.
 * Valor = lucro a mais por pedido se a mesma venda fosse no café de maior margem.
 */
export function marginMix(customers: OpportunityCustomer[], products: CustomerProduct[], stats: ProductStat[], today: string, margins: Margins): Opportunity | null {
  const trio = hickOpportunity(customers, stats, today, 0, margins)?.products?.filter((t) => t.margin !== null) ?? [];
  if (!trio.length) return null;
  const best = trio[0]!;
  const info = new Map(customers.map((c) => [c.customerId, c]));
  const items: OpportunityItem[] = [];
  for (const row of products) {
    if (row.offerable === false || row.orders <= 0) continue;
    const customer = info.get(row.customerId);
    if (!customer || daysBetween(customer.lastOrder, today) > 120) continue;
    const margin = marginOf(margins, row.product, row.coffee);
    if (margin === null) continue;
    const target = trio.find((t) => t.name !== row.product && (t.margin ?? 0) >= margin + 8);
    if (!target) continue;
    const perOrder = row.revenue / row.orders;
    const gain = (perOrder * ((target.margin ?? 0) - margin)) / 100;
    if (gain < 15) continue;
    const existing = items.find((i) => i.customerId === row.customerId);
    if (existing && existing.value >= gain) continue;
    if (existing) items.splice(items.indexOf(existing), 1);
    items.push({
      customerId: row.customerId,
      name: customer.name,
      city: customer.city,
      phone: customer.phone,
      ownerKey: customer.ownerKey,
      detail: `compra ${row.product} (margem ${Math.round(margin)}%) · ${brl(perOrder)} por pedido`,
      suggestion: `Apresentar ${target.name} (margem ${Math.round(target.margin ?? 0)}%) como alternativa ou 2º café`,
      value: round(gain),
    });
  }
  if (!items.length) return null;
  items.sort((a, b) => b.value - a.value);
  const value = items.reduce((s, i) => s + i.value, 0);
  return {
    kind: "margin",
    title: `${items.length} cliente(s) podem comprar cafés de maior margem`,
    why: `Hoje eles compram cafés com margem bem menor que a do trio (${best.name}: ${Math.round(best.margin ?? 0)}%). Mesmo pedido, mais lucro para a Bispo.`,
    method: { name: "Mix de margem", idea: "vender o mesmo valor com mais lucro: o jeito mais barato de crescer" },
    chance: "média",
    value,
    valueLabel: `${brl(value)} de lucro a mais por rodada`,
    action: "Apresentar a alternativa",
    approach: APPROACH.margin,
    items,
  };
}

/** Produto mais comprado de cada cliente (para o "pedido de sempre"). */
export function favoriteProducts(products: CustomerProduct[]) {
  const best = new Map<string, CustomerProduct>();
  for (const row of products) {
    const current = best.get(row.customerId);
    if (!current || row.orders > current.orders || (row.orders === current.orders && row.revenue > current.revenue)) best.set(row.customerId, row);
  }
  return new Map([...best].map(([id, row]) => [id, row.product]));
}

/** Junta todas as lentes. `ownerKey` filtra a carteira de um vendedor (ou "direct"). */
export function findOpportunities({ customers, products, today, prospects = [], productStats = [], catalogSize = 0, margins = {} }: OpportunityInput, ownerKey?: string | null) {
  const mine = ownerKey ? customers.filter((c) => c.ownerKey === ownerKey) : customers;
  const ids = new Set(mine.map((c) => c.customerId));
  const myProducts = products.filter((p) => ids.has(p.customerId));
  // A afinidade aprende com TODOS os clientes (mais dados = regra melhor) e oferece só para a carteira.
  const cross = crossSell(customers, products);
  const crossMine = cross ? { ...cross, items: cross.items.filter((i) => ids.has(i.customerId)) } : null;
  if (crossMine) {
    crossMine.value = crossMine.items.reduce((s, i) => s + i.value, 0);
    crossMine.valueLabel = brl(crossMine.value);
    crossMine.title = `${crossMine.items.length} oferta(s) certeira(s) de venda cruzada`;
  }
  const pareto = paretoCustomers(mine, today);
  const list = [
    overdueCustomers(mine, myProducts, today),
    secondOrder(mine, myProducts, today),
    crossMine && crossMine.items.length ? crossMine : null,
    shrinkingCustomers(mine, today),
    territory(mine, prospects, today),
    bcgOpportunity(mine, myProducts, productStats, today, margins),
    marginMix(mine, myProducts, productStats, today, margins),
  ].filter((o): o is Opportunity => Boolean(o));
  list.sort((a, b) => b.value - a.value);
  const hick = hickOpportunity(mine, productStats, today, catalogSize || productStats.length, margins);
  if (hick) list.push(hick);
  if (pareto.opportunity) list.push(pareto.opportunity);
  const sales = list.filter((o) => o.kind !== "pareto" && o.kind !== "hick" && o.kind !== "margin");
  const callIds = new Set(sales.filter((o) => o.kind === "overdue" || o.kind === "second").flatMap((o) => o.items.map((i) => i.customerId)));
  return {
    opportunities: list,
    totals: {
      value: sales.reduce((s, o) => s + o.value, 0),
      protect: pareto.opportunity?.value ?? 0,
      customersToCall: callIds.size,
      crossOffers: crossMine?.items.length ?? 0,
      marginGain: list.find((o) => o.kind === "margin")?.value ?? 0,
      prospectsNearby: list.find((o) => o.kind === "territory")?.items.length ?? 0,
      repeatRate: mine.length ? mine.filter((c) => c.orders >= 2).length / mine.length : 0,
      customers: mine.length,
      biggestShare: pareto.biggestShare,
    },
  };
}
