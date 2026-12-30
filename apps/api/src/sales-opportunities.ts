/**
 * Oportunidades de venda: cada "lente" é um método consagrado, aplicado a um tipo de dado.
 * Tudo aqui é função pura (testável). O controller só busca os dados.
 *
 * - Ciclo de recompra (RFM)  → clientes que passaram do próprio ritmo de compra
 * - Coorte / 2º pedido       → clientes que compraram uma vez e não voltaram
 * - Afinidade de produtos    → "quem compra X também compra Y" (cesta de compras)
 * - Ticket caindo            → cliente que continua comprando, mas menos (participação na compra dele)
 * - Lei de Pareto (80/20)    → os poucos clientes que fazem a maior parte da receita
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
};

export type CustomerProduct = { customerId: string; product: string; orders: number; revenue: number; lastOrder: string };

export type OpportunityKind = "overdue" | "second" | "cross" | "shrinking" | "pareto";

export type OpportunityItem = {
  customerId: string;
  name: string;
  city: string | null;
  phone: string | null;
  ownerKey: string;
  detail: string;
  suggestion: string;
  value: number;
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
};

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
export function crossSell(customers: OpportunityCustomer[], products: CustomerProduct[]): Opportunity | null {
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
export function findOpportunities({ customers, products, today }: OpportunityInput, ownerKey?: string | null) {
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
  ].filter((o): o is Opportunity => Boolean(o));
  list.sort((a, b) => b.value - a.value);
  if (pareto.opportunity) list.push(pareto.opportunity);
  const sales = list.filter((o) => o.kind !== "pareto");
  const callIds = new Set(sales.filter((o) => o.kind === "overdue" || o.kind === "second").flatMap((o) => o.items.map((i) => i.customerId)));
  return {
    opportunities: list,
    totals: {
      value: sales.reduce((s, o) => s + o.value, 0),
      protect: pareto.opportunity?.value ?? 0,
      customersToCall: callIds.size,
      crossOffers: crossMine?.items.length ?? 0,
      repeatRate: mine.length ? mine.filter((c) => c.orders >= 2).length / mine.length : 0,
      customers: mine.length,
      biggestShare: pareto.biggestShare,
    },
  };
}
