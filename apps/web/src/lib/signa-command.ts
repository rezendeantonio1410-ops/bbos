/**
 * Números da Central do parceiro (Signa): o que está em andamento, o que há a
 * pagar, compras do mês comparadas com o MESMO período do mês anterior, a
 * etapa com a maior espera e a frase da BISU. Tudo a partir dos pedidos que o
 * portal já carrega.
 */
export type CommandOrder = {
  id: string; code: string; status: string; totalAmount: number | string; orderedAt: string;
  customerName: string; billingRecipientName?: string | null; endCustomerName?: string | null; volumeKg?: number | string | null;
  receivableStatus?: string | null; openAmount?: number | string | null; dueDate?: string | null; invoiceStatus?: string | null;
  expectedDeliveryDate?: string | null; invoiceNumber?: string | null;
};
export type CommandStage = { label: string; match: (status: string) => boolean };

const DAY = 86_400_000;
const SENT = new Set(["SHIPPED", "DELIVERED", "CANCELLED"]);
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = (v: unknown) => Number(v || 0);
/** Data de São Paulo (AAAA-MM-DD) de um instante. */
const spDate = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const MONTH = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function signaCommand(orders: CommandOrder[], stages: readonly CommandStage[], now = new Date()) {
  const live = orders.filter((o) => o.status !== "CANCELLED");
  const today = spDate(now);
  const day = Number(today.slice(8, 10));
  const monthKey = today.slice(0, 7);
  const prevDate = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1));
  const prevKey = prevDate.toISOString().slice(0, 7);

  // Compras do mês até hoje x mesmo período do mês anterior (dias 1..hoje).
  const sum = (list: CommandOrder[]) => ({ value: list.reduce((s, o) => s + num(o.totalAmount), 0), kg: list.reduce((s, o) => s + num(o.volumeKg), 0), n: list.length });
  const month = sum(live.filter((o) => spDate(new Date(o.orderedAt)).startsWith(monthKey)));
  const prevSame = sum(live.filter((o) => { const d = spDate(new Date(o.orderedAt)); return d.startsWith(prevKey) && Number(d.slice(8, 10)) <= day; }));
  const delta = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);

  // Etapas da jornada (as 8 primeiras do funil; "Cancelado" fica fora).
  const journey = stages.slice(0, 8).map((stage, i) => {
    const list = live.filter((o) => stage.match(o.status));
    const oldest = list.reduce<string | null>((m, o) => (!m || o.orderedAt < m ? o.orderedAt : m), null);
    return { step: i + 1, label: stage.label, count: list.length, value: list.reduce((s, o) => s + num(o.totalAmount), 0), oldestDays: oldest ? Math.max(0, Math.floor((now.getTime() - new Date(oldest).getTime()) / DAY)) : null };
  });
  const inProgress = journey.filter((s) => s.step < 8);
  const progressCount = inProgress.reduce((s, x) => s + x.count, 0);
  // Maior espera: a etapa (antes de "Enviado") com o pedido mais antigo, a partir de 3 dias.
  const waiting = journey.filter((s) => s.step <= 6 && s.count > 0 && (s.oldestDays ?? 0) >= 3).sort((a, b) => (b.oldestDays ?? 0) - (a.oldestDays ?? 0))[0] ?? null;

  // Pagamentos.
  const open = live.filter((o) => ["OPEN", "PARTIALLY_PAID", "OVERDUE"].includes(o.receivableStatus ?? ""));
  const overdue = open.filter((o) => o.receivableStatus === "OVERDUE" || (o.dueDate && String(o.dueDate).slice(0, 10) < today));
  const soon = open.filter((o) => !overdue.includes(o) && o.dueDate && (new Date(String(o.dueDate).slice(0, 10)).getTime() - new Date(today).getTime()) / DAY <= 7)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const nextDue = open.filter((o) => o.dueDate).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0] ?? null;
  const pay = {
    open: open.reduce((s, o) => s + num(o.openAmount), 0), openCount: open.length,
    overdue: overdue.reduce((s, o) => s + num(o.openAmount), 0), overdueCount: overdue.length,
    soon, nextDue: nextDue?.dueDate ? ddmm(String(nextDue.dueDate)) : null,
  };
  const readyToShip = live.filter((o) => o.status === "INVOICED" && o.invoiceStatus === "AUTHORIZED");
  const awaiting = journey[0]?.count ?? 0;
  const late = live.filter((o) => o.expectedDeliveryDate && !SENT.has(o.status) && String(o.expectedDeliveryDate).slice(0, 10) < today).sort((a, b) => String(a.expectedDeliveryDate).localeCompare(String(b.expectedDeliveryDate)));

  // Quem mais compra (cliente atendido) e notas fiscais.
  const clients = [...live.reduce((m, o) => {
    const k = o.endCustomerName || o.billingRecipientName || o.customerName;
    const c = m.get(k) ?? { value: 0, n: 0 };
    return m.set(k, { value: c.value + num(o.totalAmount), n: c.n + 1 });
  }, new Map<string, { value: number; n: number }>())].sort((a, b) => b[1].value - a[1].value);
  const total = live.reduce((s, o) => s + num(o.totalAmount), 0);
  const nf = live.filter((o) => o.invoiceStatus === "AUTHORIZED").reduce((s, o) => s + num(o.totalAmount), 0);

  // Frase da BISU: o mais importante primeiro, no máximo 3 partes.
  const parts: string[] = [];
  if (pay.overdueCount) parts.push(`${plural(pay.overdueCount, "boleto vencido", "boletos vencidos")} (${brl.format(pay.overdue)}) — pague pelo Pix e a baixa é na hora`);
  else if (soon[0]) parts.push(`${plural(soon.length, "boleto vence", "boletos vencem")} nos próximos 7 dias, o primeiro em ${ddmm(String(soon[0].dueDate))} (${brl.format(num(soon[0].openAmount))})`);
  if (late.length) parts.push(`${plural(late.length, "pedido passou", "pedidos passaram")} da previsão de entrega`);
  if (readyToShip.length) parts.push(`${plural(readyToShip.length, "pedido faturado aguarda", "pedidos faturados aguardam")} a expedição`);
  if (waiting) parts.push(`a maior espera está em “${waiting.label}”: o pedido mais antigo está lá há ${waiting.oldestDays} dias`);
  const dv = delta(month.value, prevSame.value);
  if (parts.length < 3) parts.push(month.value || prevSame.value
    ? `${MONTH[Number(monthKey.slice(5, 7)) - 1]}: ${brl.format(month.value)} até hoje${prevSame.value ? `, ${dv! >= 0 ? "acima" : "abaixo"} dos ${brl.format(prevSame.value)} do mesmo período de ${MONTH[Number(prevKey.slice(5, 7)) - 1]}` : ""}`
    : "nenhum pedido neste mês ainda");
  const bisu = parts.slice(0, 3).join(" · ");

  return {
    today, day, monthName: MONTH[Number(monthKey.slice(5, 7)) - 1]!, prevMonthName: MONTH[Number(prevKey.slice(5, 7)) - 1]!,
    month, prevSame, deltaValue: dv, deltaKg: delta(month.kg, prevSame.kg),
    journey, progressCount, progressValue: inProgress.reduce((s, x) => s + x.value, 0), waiting,
    pay, readyToShip, awaiting, late,
    clients: clients.slice(0, 5), clientCount: clients.length, nfShare: total ? Math.round((nf / total) * 100) : null,
    bisu,
  };
}
