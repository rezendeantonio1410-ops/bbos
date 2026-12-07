/**
 * Leituras do portal Signa (padrão SAP): cálculos puros sobre os pedidos e
 * títulos do próprio parceiro. Nada aqui inventa dado: quando falta base,
 * a função devolve null e a tela simplesmente não mostra a leitura.
 */

export const SIGNA_PAGES = [
  { id: "inicio", label: "Início", question: "o que fazer hoje" },
  { id: "pedidos-signa", label: "Pedidos", question: "onde cada pedido está agora" },
  { id: "pagamentos-signa", label: "Pagamentos", question: "o que falta pagar e como você paga" },
  { id: "clientes-signa", label: "Clientes", question: "para quem o seu café vai" },
  { id: "relatorios-signa", label: "Relatórios", question: "o que você compra e como isso muda" },
  { id: "mapa-signa", label: "Mapa", question: "onde o seu café é entregue" },
  { id: "catalogo-signa", label: "Catálogo", question: "o que pedir a seguir" },
] as const;
export type SignaPageId = (typeof SIGNA_PAGES)[number]["id"];

const ALIASES: Record<string, SignaPageId> = {
  "pedidos-em-andamento": "pedidos-signa",
  "historico-pedidos": "pedidos-signa",
};

/** Página do portal a partir do endereço (#pagamentos-signa etc.). */
export function signaPageFromHash(hash: string): SignaPageId {
  const id = hash.replace(/^#/, "");
  if (SIGNA_PAGES.some((page) => page.id === id)) return id as SignaPageId;
  return ALIASES[id] ?? "inicio";
}

export function nextSignaPage(id: SignaPageId) {
  const index = SIGNA_PAGES.findIndex((page) => page.id === id);
  return index >= 0 && index < SIGNA_PAGES.length - 1 ? SIGNA_PAGES[index + 1]! : null;
}

/* ---------------- datas (sempre no horário de Brasília) ---------------- */

/** "YYYY-MM-DD" de um instante, no fuso de Brasília. */
export function brDay(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}
/** "YYYY-MM-DD" de uma data só (vencimento, previsão), sem mudar o dia. */
export function plainDay(value: string): string {
  return value.slice(0, 10);
}
const dayMs = 86_400_000;
const toUtc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / dayMs);
export const addDays = (day: string, days: number) => fromUtc(toUtc(day) + days * dayMs);
/** Segunda-feira da semana do dia. */
export function weekOf(day: string): string {
  const weekday = new Date(toUtc(day)).getUTCDay(); // 0 = domingo
  return addDays(day, -((weekday + 6) % 7));
}
const isWeekend = (day: string) => [0, 6].includes(new Date(toUtc(day)).getUTCDay());
export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/* ---------------- ritmo de compra ---------------- */

export type VolumePoint = { day: string; kg: number };

/** Quilos por semana, de semana em semana, da primeira compra até hoje (semanas sem compra = 0). */
export function weeklyVolume(points: VolumePoint[], today: string): Array<{ week: string; kg: number }> {
  const valid = points.filter((point) => point.kg > 0 && point.day <= today);
  if (!valid.length) return [];
  const totals = new Map<string, number>();
  for (const point of valid) totals.set(weekOf(point.day), (totals.get(weekOf(point.day)) ?? 0) + point.kg);
  const first = [...totals.keys()].sort()[0]!;
  const weeks: Array<{ week: string; kg: number }> = [];
  for (let week = first; week <= weekOf(today); week = addDays(week, 7)) weeks.push({ week, kg: totals.get(week) ?? 0 });
  return weeks;
}

/**
 * Ritmo recente (média das últimas 3 semanas, incluindo a atual) contra o
 * anterior (média das 4 semanas antes delas). Exige ao menos 4 semanas de histórico.
 */
export function purchasePace(points: VolumePoint[], today: string) {
  const weeks = weeklyVolume(points, today);
  if (weeks.length < 4) return null;
  const recent = weeks.slice(-3);
  const previous = weeks.slice(-7, -3);
  const avg = (list: typeof weeks) => list.reduce((sum, week) => sum + week.kg, 0) / list.length;
  const recentWeeklyKg = avg(recent);
  const previousWeeklyKg = avg(previous);
  return {
    recentWeeklyKg,
    previousWeeklyKg,
    ratio: previousWeeklyKg > 0 ? recentWeeklyKg / previousWeeklyKg : null,
  };
}

/**
 * Data estimada do próximo pedido: o último pedido dura (kg do pedido ÷ kg por semana) semanas.
 * Estimativa simples e declarada como tal na tela.
 */
export function nextOrderEstimate(points: VolumePoint[], today: string) {
  const pace = purchasePace(points, today);
  const last = [...points].filter((point) => point.kg > 0).sort((a, b) => a.day.localeCompare(b.day)).at(-1);
  if (!pace || !last || pace.recentWeeklyKg <= 0) return null;
  const lastDay = last.day;
  const sameDayKg = points.filter((point) => point.day === lastDay).reduce((sum, point) => sum + point.kg, 0);
  const days = Math.round((sameDayKg / pace.recentWeeklyKg) * 7);
  const day = addDays(lastDay, days);
  return { day, daysFromToday: daysBetween(today, day), weeklyKg: pace.recentWeeklyKg };
}

/* ---------------- pagamentos ---------------- */

export type PaymentOrder = {
  code: string;
  orderedAt: string;
  receivableStatus?: string | null;
  receivableAmount?: number | string | null;
  openAmount?: number | string | null;
  dueDate?: string | null;
  paymentDate?: string | null;
};

export function paymentSummary(orders: PaymentOrder[], today: string) {
  const titles = orders.filter((order) => Boolean(order.receivableStatus) && order.receivableStatus !== "CANCELLED");
  let total = 0, open = 0, overdue = 0, dueToday = 0, upcoming = 0, overdueCount = 0;
  let onTime = 0, late = 0, maxLateDays = 0, lateOnWeekend = 0;
  for (const title of titles) {
    const amount = Number(title.receivableAmount ?? 0);
    const balance = title.receivableStatus === "PAID" ? 0 : Number(title.openAmount ?? amount);
    total += amount;
    open += balance;
    const due = title.dueDate ? plainDay(title.dueDate) : null;
    if (balance > 0) {
      if (due && due < today) { overdue += balance; overdueCount += 1; }
      else if (due === today) dueToday += balance;
      else upcoming += balance;
    }
    if (title.receivableStatus === "PAID" && due && title.paymentDate) {
      const delay = daysBetween(due, plainDay(title.paymentDate));
      if (delay > 0) {
        late += 1;
        maxLateDays = Math.max(maxLateDays, delay);
        if (isWeekend(brDay(title.orderedAt))) lateOnWeekend += 1;
      } else onTime += 1;
    }
  }
  const paid = Math.max(0, total - open);
  return {
    titles: titles.length,
    total, open, paid,
    paidPct: total > 0 ? Math.round((paid / total) * 100) : null,
    overdue, overdueCount, dueToday, upcoming,
    settled: onTime + late, onTime, late, maxLateDays,
    /** Todos os atrasos vieram de pedidos feitos em sábado ou domingo. */
    lateAllOnWeekend: late > 0 && lateOnWeekend === late,
  };
}

/** Dias de atraso no pagamento de um título (null quando não se aplica). */
export function paymentDelay(order: PaymentOrder, today: string): { kind: "late-paid" | "on-time" | "overdue" | "due-today" | "open"; days: number } | null {
  if (!order.receivableStatus || !order.dueDate) return null;
  const due = plainDay(order.dueDate);
  if (order.receivableStatus === "PAID") {
    if (!order.paymentDate) return null;
    const days = daysBetween(due, plainDay(order.paymentDate));
    return days > 0 ? { kind: "late-paid", days } : { kind: "on-time", days: 0 };
  }
  if (due < today) return { kind: "overdue", days: daysBetween(due, today) };
  if (due === today) return { kind: "due-today", days: 0 };
  return { kind: "open", days: daysBetween(today, due) };
}

/* ---------------- entregas ---------------- */

export function deliverySpeed(orders: Array<{ code: string; orderedAt: string; expectedDeliveryDate?: string | null; status: string }>) {
  const withForecast = orders.filter((order) => order.expectedDeliveryDate && order.status !== "CANCELLED");
  if (!withForecast.length) return null;
  const rows = withForecast.map((order) => ({ code: order.code, days: daysBetween(brDay(order.orderedAt), plainDay(order.expectedDeliveryDate!)) }));
  const fast = rows.filter((row) => row.days <= 1).length;
  return { total: rows.length, fast, exceptions: rows.filter((row) => row.days > 1).sort((a, b) => a.code.localeCompare(b.code)) };
}

/* ---------------- relatórios ---------------- */

export type DailyLineRow = { day: string; line: string; kilograms: number; orderValue: number };
export const SIGNA_LINE_ORDER = ["Clássicos", "Caramelo", "Frutado", "Reserva"];

/** Linhas na ordem do catálogo; as que não estão no catálogo vêm depois, em ordem alfabética. */
export function reportLines(rows: DailyLineRow[]) {
  const names = [...new Set(rows.map((row) => row.line))];
  return names.sort((a, b) => {
    const ia = SIGNA_LINE_ORDER.indexOf(a), ib = SIGNA_LINE_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, "pt-BR");
  });
}

export function weeklyByLine(rows: DailyLineRow[], today: string) {
  const lines = reportLines(rows);
  const weeks = weeklyVolume(rows.map((row) => ({ day: row.day, kg: row.kilograms })), today);
  return weeks.map(({ week }) => ({
    week,
    values: lines.map((line) => rows.filter((row) => row.line === line && weekOf(row.day) === week).reduce((sum, row) => sum + row.kilograms, 0)),
  }));
}

export function monthlyTotals(rows: DailyLineRow[]) {
  const lines = reportLines(rows);
  const months = [...new Set(rows.map((row) => row.day.slice(0, 7)))].sort();
  return months.map((month) => {
    const inMonth = rows.filter((row) => row.day.startsWith(month));
    const kg = inMonth.reduce((sum, row) => sum + row.kilograms, 0);
    const value = inMonth.reduce((sum, row) => sum + row.orderValue, 0);
    return {
      month, kg, value,
      pricePerKg: kg > 0 ? value / kg : null,
      lineKg: lines.map((line) => inMonth.filter((row) => row.line === line).reduce((sum, row) => sum + row.kilograms, 0)),
    };
  });
}

export function totalsByLine(rows: DailyLineRow[]) {
  return reportLines(rows).map((line) => {
    const list = rows.filter((row) => row.line === line);
    return { line, kg: list.reduce((sum, row) => sum + row.kilograms, 0), value: list.reduce((sum, row) => sum + row.orderValue, 0) };
  });
}

const pct = (value: number) => Math.round(value * 100);
const fmtKg = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 0 });

/** Até 3 leituras curtas e verificáveis sobre o período. */
export function reportInsights(rows: DailyLineRow[], today: string): Array<{ title: string; detail: string }> {
  const out: Array<{ title: string; detail: string }> = [];
  const pace = purchasePace(rows.map((row) => ({ day: row.day, kg: row.kilograms })), today);
  if (pace && pace.ratio != null && pace.previousWeeklyKg > 0) {
    const r = pace.ratio;
    const title = r >= 1.15 ? `O volume cresceu ${r >= 2 ? `${Math.floor(r)} vezes` : `${pct(r - 1)}%`}.` : r <= 0.85 ? `O volume caiu ${pct(1 - r)}%.` : "O volume está estável.";
    out.push({ title, detail: `Média de ${fmtKg(pace.recentWeeklyKg)} kg por semana na janela recente de até 3 semanas, contra ${fmtKg(pace.previousWeeklyKg)} kg na janela anterior de até 4 semanas. Inclui a semana atual parcial; compara compras, não consumo.` });
  }
  const months = monthlyTotals(rows).filter((month) => month.kg > 0);
  const lines = reportLines(rows);
  if (months.length >= 2) {
    const [before, after] = months.slice(-2) as [typeof months[number], typeof months[number]];
    const shift = lines.map((line, i) => ({ line, from: before.lineKg[i]! / before.kg, to: after.lineKg[i]! / after.kg }))
      .sort((a, b) => (b.to - b.from) - (a.to - a.from))[0];
    const firstPrice = months[0]!.pricePerKg, lastPrice = months.at(-1)!.pricePerKg;
    if (shift && shift.to - shift.from >= 0.05) {
      const priceNote = firstPrice && lastPrice && lastPrice > firstPrice * 1.05
        ? ` O R$ por kg subiu ${pct(lastPrice / firstPrice - 1)}% desde ${monthName(months[0]!.month)}.`
        : "";
      out.push({ title: `${shift.line} ganhou espaço.`, detail: `Foi de ${pct(shift.from)}% para ${pct(shift.to)}% dos quilos de ${monthName(before.month)} para ${monthName(after.month)}.${priceNote}` });
    }
  }
  const byLine = totalsByLine(rows);
  const totalKg = byLine.reduce((sum, row) => sum + row.kg, 0);
  const totalValue = byLine.reduce((sum, row) => sum + row.value, 0);
  const base = [...byLine].sort((a, b) => b.kg - a.kg)[0];
  if (base && totalKg > 0 && totalValue > 0 && byLine.length > 1) {
    const kgShare = base.kg / totalKg, valueShare = base.value / totalValue;
    out.push({
      title: `${base.line} é a base.`,
      detail: `${pct(kgShare)}% de todos os quilos e ${pct(valueShare)}% do valor.`,
    });
  }
  return out.slice(0, 3);
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
