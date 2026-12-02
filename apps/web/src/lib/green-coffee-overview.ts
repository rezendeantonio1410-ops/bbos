/** Dados da tela Café verde (GET /command-center/green-overview) e a sugestão da BISU. */
export type GreenOverview = {
  freeKg: number;
  coverageDays: number | null;
  used30: number;
  usedPrev30: number;
  avgPricePerKg: number | null;
  lossPercent?: number | null;
  lots: Array<{ id: string; code: string | null; origin: string | null; variety: string | null; status: string; current: number; reserved: number; cost: number; score: number | null; lines?: string[] | null; initial?: number }>;
  purchases: Array<{ approval: string; operational: string; acceptance: string; n: number; kg: number; value: number }>;
  installments: Array<{ due: string | null; amount: number; payable: boolean }>;
  monthly: Array<{ key: string; green: number; roasted: number }>;
  lineCosts?: { lines: Array<{ key: string; label: string; lots: number; kg: number; greenCostPerKg: number | null; roastedCostPerKg: number | null; shared: number }>; unclassified: { lots: number; kg: number } };
  openPurchases?: Array<{ id: string; number: string; supplier: string; kg: number; received: number; value: number; expected: string | null; status: string }>;
  payables?: Array<{ due: string | null; amount: number; number: string | null; payable: boolean }>;
  receivedMonthly?: Array<{ key: string; kg: number }>;
  waitingLots?: Array<{ id: string; code: string | null; status: string; since: string | null }>;
};

export type GreenInsight = { text: string; action: string; href: string };

const kg = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} kg`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Próxima melhor ação do café verde, por regra (sem IA): o que mais
 * ameaça a torra primeiro (cobertura), depois o que trava o estoque
 * (lote bloqueado ou esperando análise), depois dinheiro (parcela vencida).
 */
export function greenCoffeeInsight(data: GreenOverview, today: string): GreenInsight | null {
  const perDay = data.used30 / 30;
  const cov = data.coverageDays;
  const open = data.openPurchases ?? [];
  const incoming = open.reduce((s, p) => s + Math.max(0, p.kg - p.received), 0);
  const waiting = (data.waitingLots ?? []).filter((l) => l.status !== "BLOCKED");
  const blocked = (data.waitingLots ?? []).filter((l) => l.status === "BLOCKED");
  const overdue = (data.payables ?? []).filter((p) => p.due && p.due < today);

  if (cov !== null && cov < 45) {
    const next = open.find((p) => p.expected);
    if (incoming > 0 && perDay > 0) {
      const after = Math.round((data.freeKg + incoming) / perDay);
      return {
        text: `a cobertura está em ${cov} dias (meta 45). Ao receber ${kg(incoming)} em trânsito${next?.expected ? ` (previsão ${ddmm(next.expected)})` : ""}${waiting.length ? " e liberar os lotes em análise" : ""}, ela vai para cerca de ${after} dias.`,
        action: "Registrar recebimento",
        href: "/recebimento",
      };
    }
    const need = perDay > 0 ? Math.max(0, Math.round(45 * perDay - data.freeKg)) : 0;
    return {
      text: `a cobertura está em ${cov} dias e não há compra a caminho.${need ? ` Para chegar a 45 dias faltam cerca de ${kg(need)} de café verde.` : ""}`,
      action: "Nova compra",
      href: "/compras-cafe-verde-v2",
    };
  }
  if (blocked.length) return { text: `${blocked.length} lote(s) bloqueado(s) ocupam estoque sem poder ir para a torra. Decida: reanalisar, devolver ou rebaixar.`, action: "Revisar lotes", href: "/laboratorio" };
  if (waiting.length) return { text: `${waiting.length} lote(s) recebido(s) ainda sem análise. Liberar aumenta o estoque livre para a torra.`, action: "Analisar", href: "/laboratorio" };
  if (overdue.length) return { text: `${overdue.length} parcela(s) a fornecedor vencida(s). Pagar ou dar baixa mantém o caixa certo.`, action: "Abrir contas a pagar", href: "/financeiro/pagar" };
  return null;
}
