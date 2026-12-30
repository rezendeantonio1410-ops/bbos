/**
 * Avisos com solução da Central: cada problema operacional vem com o que fazer.
 *
 * - Vigia fiscal: traduz o erro do Bling / da Sefaz numa solução prática.
 * - Envios do Mercado Livre: o que vence hoje, o que já venceu, etiquetas a
 *   imprimir e a lista de separação somada por produto.
 *
 * Funções puras: o controller busca os dados e estas regras decidem o aviso.
 */

export type AlertTone = "critical" | "warning" | "info";

export type OperationAlert = {
  id: string;
  tone: AlertTone;
  title: string;
  why: string;
  solution: string;
  /** Passos para resolver fora do BBOS (ex.: tela do Bling). */
  steps?: string[];
  action?: { label: string; href: string };
};

/** Alíquota interestadual de ICMS saindo do Paraná, por UF de destino. */
export function interstateIcmsFromPr(uf: string | null | undefined): 7 | 12 | null {
  const state = String(uf ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(state) || state === "PR") return null;
  // Sul e Sudeste (menos ES) pagam 12%; Norte, Nordeste, Centro-Oeste e ES, 7%.
  return ["SP", "RJ", "MG", "SC", "RS"].includes(state) ? 12 : 7;
}

export type FiscalProblem = {
  key: string;
  orderId: string;
  orderCode: string;
  customer: string | null;
  customerState?: string | null;
  message: string;
  sefazCode?: string | number | null;
  /** Maior número de NF-e já usado na série 1 (quando conhecido). */
  lastNumber?: number | null;
};

const orderHref = (orderId: string) => `/pedidos?pedido=${encodeURIComponent(orderId)}`;

/** Lê o código de rejeição da Sefaz no texto, quando não veio separado. */
function rejectionCode(problem: FiscalProblem) {
  const explicit = Number(problem.sefazCode);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const match = problem.message.match(/\b(?:rejei[çc][ãa]o|c[óo]digo|cStat)\D{0,6}(\d{3})\b/i) ?? problem.message.match(/^\s*(\d{3})\s*[-:]/);
  return match ? Number(match[1]) : null;
}

/** Erro do Bling/Sefaz → aviso com solução. */
export function fiscalAlert(problem: FiscalProblem): OperationAlert {
  const text = problem.message.toLowerCase();
  const code = rejectionCode(problem);
  const who = problem.customer ? ` (${problem.customer})` : "";
  const base = {
    id: `fiscal-${problem.key}`,
    action: { label: "Abrir o pedido", href: orderHref(problem.orderId) },
  };
  const next = problem.lastNumber && problem.lastNumber > 0 ? problem.lastNumber + 1 : null;

  if (/pr[óo]ximo n[úu]mero de nota|numera[çc][ãa]o/.test(text) || code === 539 || /duplicidade/.test(text)) {
    return {
      ...base,
      tone: "critical",
      title: "Notas fiscais travadas: número em conflito no Bling",
      why: `O pedido ${problem.orderCode}${who} não gerou a NF-e porque o número que o Bling tentou usar já existe. Enquanto isso não for corrigido, nenhuma nota nova sai (BBOS e Mercado Livre).`,
      solution: next
        ? `Mudar o “próximo número” da série 1 para ${next} no Bling e faturar o pedido de novo.`
        : "Mudar o “próximo número” da série 1 para o número seguinte à última nota emitida no Bling e faturar o pedido de novo.",
      steps: [
        "No Bling: seu nome › Todas as configurações › Nota fiscal eletrônica.",
        "Configurações de controle de numeração › série 001.",
        next ? `Trocar o próximo número para ${next} e salvar.` : "Trocar o próximo número para a última nota + 1 e salvar.",
        "No BBOS, abrir o pedido e clicar em “Tentar faturar novamente”.",
      ],
      action: { label: "Faturar de novo", href: orderHref(problem.orderId) },
    };
  }

  if (code === 693 || /al[íi]quota.*(icms|interestadual)|icms.*superior/.test(text)) {
    const rate = interstateIcmsFromPr(problem.customerState);
    const uf = problem.customerState ? String(problem.customerState).toUpperCase() : "do cliente";
    return {
      ...base,
      tone: "critical",
      title: `Nota rejeitada: alíquota de ICMS para ${uf}`,
      why: `A Sefaz recusou a nota do pedido ${problem.orderCode}${who}: a alíquota de ICMS ficou acima da interestadual.`,
      solution: rate
        ? `Para ${uf}, a alíquota interestadual saindo do PR é ${rate}%. Colocar ${uf} na regra de ${rate}% da natureza de operação usada e reenviar.`
        : "Conferir a regra de ICMS do estado de destino na natureza de operação e reenviar.",
      steps: [
        "No Bling: Configurações › Naturezas de operação › abrir a natureza usada na nota.",
        rate ? `Na aba ICMS, mover ${uf} para a regra de ${rate}% e salvar.` : "Na aba ICMS, ajustar a regra do estado de destino e salvar.",
        "No BBOS, abrir o pedido e clicar em “Tentar faturar novamente”.",
      ],
    };
  }

  if (code === 228 || /data de emiss[ãa]o.*(atrasad|anterior)|dhemi/.test(text)) {
    return {
      ...base,
      tone: "warning",
      title: "Nota rejeitada: data de emissão antiga",
      why: `A nota do pedido ${problem.orderCode}${who} está com data de emissão de mais de 10 dias, e a Sefaz não aceita.`,
      solution: "Trocar a data de emissão da nota para hoje no Bling e reenviar.",
      steps: ["No Bling: Notas fiscais › abrir a nota › Data de emissão = hoje › Salvar.", "Clicar em Enviar."],
    };
  }

  if (/certificado/.test(text) && /(vencid|expirad|inv[áa]lid)/.test(text)) {
    return {
      ...base,
      tone: "critical",
      title: "Certificado digital vencido ou inválido",
      why: "Sem certificado válido, o Bling não consegue assinar nenhuma nota.",
      solution: "Renovar o certificado A1 com a certificadora e enviar o novo arquivo no Bling (Configurações › Certificado digital).",
    };
  }

  if (/(cpf|cnpj|inscri[çc][ãa]o estadual|\bie\b|cep|munic[íi]pio|endere[çc]o|destinat[áa]rio)/.test(text)) {
    return {
      ...base,
      tone: "warning",
      title: "Nota rejeitada: cadastro do cliente incompleto",
      why: `A nota do pedido ${problem.orderCode}${who} foi recusada por um dado do cliente: ${problem.message.slice(0, 160)}`,
      solution: "Corrigir o cadastro do cliente (documento, inscrição estadual, CEP ou cidade) e faturar de novo.",
    };
  }

  if (/(ncm|cfop|cest|gtin|ean)/.test(text)) {
    return {
      ...base,
      tone: "warning",
      title: "Nota rejeitada: dado fiscal do produto",
      why: `A nota do pedido ${problem.orderCode}${who} foi recusada por um dado do produto: ${problem.message.slice(0, 160)}`,
      solution: "Corrigir o NCM, o CFOP ou o código de barras do produto no Bling e faturar de novo.",
    };
  }

  return {
    ...base,
    tone: "warning",
    title: `Falha ao emitir a NF-e do pedido ${problem.orderCode}`,
    why: problem.message.slice(0, 220),
    solution: "Abrir o pedido e clicar em “Tentar faturar novamente”. Se repetir, me mande o erro para eu ver a causa.",
  };
}

/** Tira o JSON técnico do Bling e deixa só as mensagens legíveis. */
export function readableBlingError(raw: string | null | undefined) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  const messages = [...text.matchAll(/"(?:msg|description|message)"\s*:\s*"([^"]+)"/g)].map((m) => m[1] ?? "");
  const useful = messages.filter((m) => !/n[ãa]o foi poss[íi]vel gerar|erros de valida[çc][ãa]o/i.test(m));
  const picked = (useful.length ? useful : messages).filter((m, i, all) => all.indexOf(m) === i);
  return (picked.length ? picked.join(" · ") : text).slice(0, 400);
}

// ---------------------------------------------------------------- Mercado Livre

export type MlShipment = {
  shipmentId: string;
  orderId: string;
  status: string;
  substatus: string | null;
  /** Limite para despachar (ISO). */
  handlingLimit: string | null;
  buyer: string | null;
  city: string | null;
  state: string | null;
  logistic: string | null;
  items: Array<{ sku: string | null; title: string; quantity: number }>;
};

const SAO_PAULO_OFFSET_MS = 3 * 3_600_000;

/** Data (AAAA-MM-DD) em São Paulo. */
export function saoPauloDay(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Date(date.getTime() - SAO_PAULO_OFFSET_MS).toISOString().slice(0, 10);
}

/** Envio do ML (formato da API) → registro enxuto. Retorna null se não é envio a despachar. */
export function normalizeMlShipment(shipment: any, order: any, leadTime?: any): MlShipment | null {
  const status = String(shipment?.status ?? "").toLowerCase();
  if (!["ready_to_ship", "handling", "pending"].includes(status)) return null;
  const limit =
    leadTime?.estimated_handling_limit?.date ??
    shipment?.shipping_option?.estimated_handling_limit?.date ??
    shipment?.lead_time?.estimated_handling_limit?.date ??
    null;
  const address = shipment?.receiver_address ?? shipment?.destination?.shipping_address ?? {};
  const items = (Array.isArray(order?.order_items) ? order.order_items : []).map((row: any) => ({
    sku: row?.item?.seller_sku ?? row?.item?.seller_custom_field ?? null,
    title: String(row?.item?.title ?? "Item"),
    quantity: Number(row?.quantity) || 1,
  }));
  return {
    shipmentId: String(shipment?.id ?? ""),
    orderId: String(order?.id ?? shipment?.order_id ?? ""),
    status,
    substatus: shipment?.substatus ? String(shipment.substatus) : null,
    handlingLimit: limit ? new Date(limit).toISOString() : null,
    buyer: address?.receiver_name ?? order?.buyer?.nickname ?? null,
    city: address?.city?.name ?? null,
    state: (address?.state?.id ?? "").replace(/^BR-/, "") || address?.state?.name || null,
    logistic: shipment?.logistic_type ?? shipment?.logistic?.type ?? null,
    items,
  };
}

/** Nome curto: tira "Café em grãos especial Bispo". */
export function shortProduct(title: string) {
  return title.replace(/caf[ií]?[ée]\s+(em\s+gr[ãa]os|mo[íi]do)?\s*(especial)?\s*/i, "").replace(/^bispo\s+/i, "").trim() || title;
}

/** Plano do dia: o que vence, o que venceu, etiquetas e a lista de separação. */
export function shippingPlan(shipments: MlShipment[], now = new Date()) {
  const today = saoPauloDay(now);
  const rows = shipments
    .map((s) => {
      const day = s.handlingLimit ? saoPauloDay(s.handlingLimit) : null;
      const when: "OVERDUE" | "TODAY" | "LATER" | "UNKNOWN" = !day ? "UNKNOWN" : day < today ? "OVERDUE" : day === today ? "TODAY" : "LATER";
      const toPrint = s.substatus === "ready_to_print" || s.substatus === "buffered";
      return { ...s, day, when, toPrint };
    })
    .sort((a, b) => String(a.handlingLimit ?? "9").localeCompare(String(b.handlingLimit ?? "9")));
  const due = rows.filter((r) => r.when === "TODAY" || r.when === "OVERDUE");
  const picking = new Map<string, { sku: string | null; title: string; quantity: number }>();
  for (const row of due) {
    for (const item of row.items) {
      const key = item.sku || item.title;
      const entry = picking.get(key) ?? { sku: item.sku, title: shortProduct(item.title), quantity: 0 };
      entry.quantity += item.quantity;
      picking.set(key, entry);
    }
  }
  return {
    today,
    rows,
    counts: {
      due: due.length,
      overdue: rows.filter((r) => r.when === "OVERDUE").length,
      today: rows.filter((r) => r.when === "TODAY").length,
      later: rows.filter((r) => r.when === "LATER").length,
      toPrint: due.filter((r) => r.toPrint).length,
    },
    picking: [...picking.values()].sort((a, b) => b.quantity - a.quantity || a.title.localeCompare(b.title)),
  };
}

/** Avisos de envio a partir do plano do dia. */
export function shippingAlerts(plan: ReturnType<typeof shippingPlan>): OperationAlert[] {
  const alerts: OperationAlert[] = [];
  const href = "/commerce/marketplaces/envios-de-hoje";
  const label = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (plan.counts.overdue > 0) {
    alerts.push({
      id: "ml-overdue",
      tone: "critical",
      title: `${label(plan.counts.overdue, "pacote do Mercado Livre passou", "pacotes do Mercado Livre passaram")} do prazo de despacho`,
      why: "Cada dia a mais conta contra os envios no prazo (meta de 97%) e pode tirar o destaque “Chegará amanhã”.",
      solution: "Despachar hoje, o quanto antes. Se o atraso teve motivo real (agência fechada, sistema fora), pedir a justificativa no Mercado Livre logo depois.",
      action: { label: "Ver envios", href },
    });
  }
  if (plan.counts.today > 0) {
    const items = plan.picking.map((p) => `${p.quantity}× ${p.title}`).join(", ");
    alerts.push({
      id: "ml-today",
      tone: "critical",
      title: `${label(plan.counts.today, "pacote vence", "pacotes vencem")} hoje no Mercado Livre`,
      why: `Separar: ${items}.${plan.counts.toPrint ? ` ${label(plan.counts.toPrint, "etiqueta ainda não foi impressa", "etiquetas ainda não foram impressas")}.` : ""}`,
      solution: "Imprimir as etiquetas e levar à agência antes do horário de fechamento (confira o horário no painel do Mercado Livre; em véspera de feriado costuma fechar mais cedo).",
      action: { label: plan.counts.toPrint ? "Imprimir etiquetas" : "Ver envios", href },
    });
  }
  return alerts;
}

export type MlListingStock = { id: string; title: string; sku: string | null; quantity: number; status: string; subStatus: string[] };

/** Lê a resposta do /items?ids= do Mercado Livre (só leitura). */
export function normalizeListings(payload: any): MlListingStock[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((entry) => (entry?.code === 200 ? entry.body : entry?.body ?? null))
    .filter((item) => item?.id)
    .map((item) => ({
      id: String(item.id),
      title: String(item.title ?? item.id),
      sku: item.seller_custom_field ? String(item.seller_custom_field) : null,
      quantity: Number(item.available_quantity ?? 0),
      status: String(item.status ?? ""),
      subStatus: Array.isArray(item.sub_status) ? item.sub_status.map(String) : [],
    }));
}

const listingName = (l: MlListingStock) => `${shortProduct(l.title)}${l.sku ? ` (${l.sku})` : ""}`;
const mlListingsUrl = (ids: string[]) => `https://www.mercadolivre.com.br/anuncios/lista?search=${encodeURIComponent(ids.join(" "))}`;

/**
 * Estoque dos anúncios do ML: cada venda desconta 1; em 0 o ML pausa o anúncio.
 * Avisa antes (3 ou menos) e quando já pausou por falta de estoque.
 */
export function listingStockAlerts(listings: MlListingStock[], threshold = 3): OperationAlert[] {
  const out = listings.filter((l) => l.status === "paused" && (l.quantity <= 0 || l.subStatus.includes("out_of_stock")));
  const low = listings.filter((l) => l.status === "active" && l.quantity > 0 && l.quantity <= threshold);
  const steps = [
    "Abra o anúncio no Mercado Livre (botão ao lado).",
    "Toque em ⋮ › Modificar › Estoque.",
    "Coloque uma quantidade alta, por exemplo 50. A Bispo torra sob encomenda; se precisar de mais tempo, use o prazo de fabricação.",
    "Salve. O anúncio volta a vender na hora.",
  ];
  const alerts: OperationAlert[] = [];
  if (out.length) {
    alerts.push({
      id: "ml-stock-out",
      tone: "critical",
      title: out.length === 1 ? `Anúncio pausado no Mercado Livre: ${listingName(out[0]!)}` : `${out.length} anúncios pausados no Mercado Livre por falta de estoque`,
      why: `O estoque chegou a 0 com as vendas e o Mercado Livre pausou${out.length > 1 ? `: ${out.map(listingName).join(", ")}` : ""}. Enquanto estiver pausado, não vende.`,
      solution: "Repor o estoque no anúncio (ex.: 50 unidades). Leva 1 minuto e o anúncio volta na hora.",
      steps,
      action: { label: "Abrir no Mercado Livre", href: mlListingsUrl(out.map((l) => l.id)) },
    });
  }
  if (low.length) {
    alerts.push({
      id: "ml-stock-low",
      tone: "warning",
      title: low.length === 1 ? `${listingName(low[0]!)}: restam ${low[0]!.quantity} no Mercado Livre` : `${low.length} anúncios do Mercado Livre quase sem estoque`,
      why: `${low.map((l) => `${listingName(l)}: ${l.quantity}`).join(" · ")}. Quando chegar a 0, o Mercado Livre pausa o anúncio.`,
      solution: "Aumentar o estoque agora, antes de pausar (ex.: 50 unidades).",
      steps,
      action: { label: "Abrir no Mercado Livre", href: mlListingsUrl(low.map((l) => l.id)) },
    });
  }
  return alerts;
}

export type ListingCheck = { listings: MlListingStock[]; expected: number; failure: string | null; checkedAt: string };

/** Quando não deu para ler o estoque do ML, avisa em vez de dizer "tudo em dia". */
export function listingReadAlert(check: ListingCheck): OperationAlert[] {
  if (!check.failure) return [];
  return [{
    id: "ml-stock-unread",
    tone: "info",
    title: "Não consegui conferir o estoque dos anúncios do Mercado Livre agora",
    why: `A leitura falhou (${check.failure}). Por isso não dá para garantir que os anúncios têm estoque.`,
    solution: "Confira os anúncios direto no Mercado Livre. O BBOS tenta de novo sozinho a cada 5 minutos.",
    steps: [
      "Abra a lista de anúncios no Mercado Livre (botão ao lado).",
      "Veja se algum está \"Inativo · Não há mais unidades à venda\".",
      "Se estiver, toque em ⋮ › Modificar › Estoque e coloque, por exemplo, 50.",
      "Se este aviso continuar por mais de 1 hora, a conexão do ML pode ter caído: reconecte em Marketplaces.",
    ],
    action: { label: "Abrir no Mercado Livre", href: "https://www.mercadolivre.com.br/anuncios/lista" },
  }];
}

/** Ordena: crítico primeiro. */
export function sortAlerts(alerts: OperationAlert[]) {
  const weight: Record<AlertTone, number> = { critical: 0, warning: 1, info: 2 };
  return [...alerts].sort((a, b) => weight[a.tone] - weight[b.tone]);
}
