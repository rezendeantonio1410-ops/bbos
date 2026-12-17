import type { CashFlowLine } from "./finance-cashflow";
import { daysUntil, spDay } from "./receivable-agenda";

/**
 * Previsão do caixa dia a dia (rascunho aprovado em 26/11): saldo do banco
 * hoje + títulos lançados no BBOS + despesas fixas previstas pelo extrato.
 * Vencidos ficam fora da linha e aparecem como alerta.
 */

export type RecurringExpense = { id: string; label: string; category: string; amount: number; dayOfMonth: number; active: boolean };
export type ForecastEvent = { id: string; date: string; label: string; detail: string; amount: number; kind: "lancado" | "previsto"; href: string; title?: string; /** Categoria para a tabela "por categoria" (Clientes, Café verde, Aluguel…). */ group?: string };

/** Rótulo de um dia com vários previstos: "IRPJ e CSLL", "Aluguel, Internet e Energia". */
export function plannedLabel(events: Array<Pick<ForecastEvent, "title" | "detail">>) {
  const names = [...new Set(events.map((e) => e.title ?? e.detail).filter(Boolean))];
  return names.length <= 1 ? names[0] ?? "Previsto" : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

/** Nome curto de uma linha prevista ("IRPJ", "CSLL"), sem a fórmula do cálculo. */
export function plannedTitle(line: { kind: string; document?: string | null; counterparty?: string | null }) {
  if (line.kind === "TAX") return String(line.document ?? "Imposto").replace(/\s*\(estimativa[^)]*\)/i, "").replace(/\s+\d{2}\/\d{4}$/, "").trim() || "Imposto";
  if (line.kind === "PURCHASE") return `Café verde · ${line.counterparty ?? "fornecedor"}`;
  if (line.kind === "MARKETPLACE") return line.counterparty ?? "Marketplace · a liberar";
  return undefined;
}
export type ForecastDay = { date: string; balance: number; events: ForecastEvent[]; inflow: number; outflow: number };
export type ForecastWeek = { from: string; to: string; start: number; inflow: number; outflow: number; end: number; events: ForecastEvent[]; low: boolean };
export type ForecastAlert = { key: string; tone: "red" | "amber" | "info"; title: string; detail: string; action: string; href: string };

const DAY = 86_400_000;
const isoOf = (date: Date) => spDay(date);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const brl = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(value);
const shortDate = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
const round = (value: number) => Math.round(value * 100) / 100;

/** Ocorrências mensais da despesa fixa entre amanhã e o fim do horizonte. */
export function recurringOccurrences(expense: RecurringExpense, today: string, horizonEnd: string): string[] {
  if (!expense.active) return [];
  const out: string[] = [];
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7)) - 1;
  for (let i = 0; i < 14; i++) {
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const iso = new Date(Date.UTC(year, month, Math.min(expense.dayOfMonth, last), 12)).toISOString().slice(0, 10);
    if (iso > horizonEnd) break;
    if (iso > today) out.push(iso);
    month += 1;
    if (month > 11) { month = 0; year += 1; }
  }
  return out;
}

export function buildForecast(input: {
  startBalance: number;
  lines: CashFlowLine[];
  recurring: RecurringExpense[];
  horizonDays: number;
  minimum: number;
  today?: Date;
}) {
  const todayIso = isoOf(input.today ?? new Date());
  const end = addDays(todayIso, input.horizonDays);
  const events: ForecastEvent[] = [];
  const overdueIn: CashFlowLine[] = [];
  const overdueOut: CashFlowLine[] = [];
  for (const line of input.lines) {
    const d = daysUntil(line.dueDate, input.today ?? new Date());
    if (d < 0) { (line.signedAmount >= 0 ? overdueIn : overdueOut).push(line); continue; }
    if (d > input.horizonDays) continue;
    events.push({
      id: line.id,
      date: addDays(todayIso, d),
      label: line.counterparty,
      detail: line.kind === "RECEIVABLE" ? line.document : line.description,
      amount: line.signedAmount,
      // Impostos e compras ainda sem conta a pagar são estimativas.
      kind: line.kind === "TAX" || line.kind === "PURCHASE" || line.kind === "MARKETPLACE" ? "previsto" : "lancado",
      href: line.kind === "RECEIVABLE" ? "/financeiro/receber" : line.kind === "TAX" ? "/financeiro/parametros" : line.kind === "MARKETPLACE" ? "/vendas/marketplace?periodo=month" : "/financeiro/pagar",
      title: plannedTitle(line),
      group: eventGroup(line),
    });
  }
  for (const expense of input.recurring)
    for (const date of recurringOccurrences(expense, todayIso, end))
      events.push({ id: `${expense.id}:${date}`, date, label: expense.label, detail: expense.category, amount: -expense.amount, kind: "previsto", href: "#previstas", group: expense.category || "Despesas fixas" });
  events.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  const days: ForecastDay[] = [];
  let balance = input.startBalance;
  for (let i = 0; i <= input.horizonDays; i++) {
    const date = addDays(todayIso, i);
    const dayEvents = events.filter((e) => e.date === date);
    const inflow = dayEvents.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
    const outflow = dayEvents.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0);
    balance = round(balance + inflow - outflow);
    days.push({ date, balance, events: dayEvents, inflow: round(inflow), outflow: round(outflow) });
  }

  const weeks: ForecastWeek[] = [];
  for (let i = 0; i < days.length; ) {
    // Semanas de segunda a domingo; a primeira começa hoje.
    const first = days[i]!;
    const weekday = new Date(`${first.date}T12:00:00Z`).getUTCDay();
    const length = i === 0 ? ((7 - weekday) % 7) + 1 : 7;
    const slice = days.slice(i, i + length);
    const start = i === 0 ? input.startBalance : days[i - 1]!.balance;
    const last = slice.at(-1)!;
    weeks.push({
      from: first.date,
      to: last.date,
      start,
      inflow: round(slice.reduce((s, d) => s + d.inflow, 0)),
      outflow: round(slice.reduce((s, d) => s + d.outflow, 0)),
      end: last.balance,
      events: slice.flatMap((d) => d.events),
      low: slice.some((d) => d.balance < input.minimum),
    });
    i += length;
  }

  const worst = days.reduce((min, day) => (day.balance < min.balance ? day : min), days[0]!);
  const firstBelow = days.find((day) => day.balance < input.minimum) ?? null;
  const inflow = round(events.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0));
  const outflowLaunched = round(events.filter((e) => e.amount < 0 && e.kind === "lancado").reduce((s, e) => s - e.amount, 0));
  const outflowRecurring = round(events.filter((e) => e.amount < 0 && e.kind === "previsto").reduce((s, e) => s - e.amount, 0));
  const overdueReceivable = round(overdueIn.reduce((s, l) => s + l.amount, 0));
  const overduePayable = round(overdueOut.reduce((s, l) => s + l.amount, 0));

  const alerts: ForecastAlert[] = [];
  if (firstBelow) {
    // O alerta aponta o pior dia e o que o causa (ex.: aluguel no dia 10).
    const cause = [...worst.events].sort((x, y) => x.amount - y.amount)[0];
    const index = days.indexOf(worst);
    const before = index > 0 ? days[index - 1]!.balance : input.startBalance;
    const already = firstBelow.date === todayIso ? `Hoje o saldo (${brl(input.startBalance)}) já está abaixo do mínimo de ${brl(input.minimum)}. ` : "";
    alerts.push({
      key: "low",
      tone: worst.balance < 0 ? "red" : "amber",
      title: worst.date === todayIso ? `O caixa está abaixo do mínimo de ${brl(input.minimum)}` : `Dia ${shortDate(worst.date)} o caixa cai para ${brl(worst.balance)}`,
      detail: cause && cause.amount < 0 && worst.date !== todayIso
        ? `${already}${cause.label} (${brl(-cause.amount)}) leva o saldo de ${brl(before)} para ${brl(worst.balance)}, o menor saldo do período.`
        : `${already}Lance as entradas previstas ou reduza saídas para voltar ao mínimo.`,
      action: `Ver o dia ${shortDate(worst.date)}`,
      href: `#dia-${worst.date}`,
    });
  }
  if (overdueReceivable > 0) {
    const names = overdueIn.slice(0, 3).map((l) => `${l.counterparty} ${brl(l.amount)}`).join(" · ");
    const improved = round(worst.balance + overdueReceivable);
    alerts.push({
      key: "overdue",
      tone: "red",
      title: `${brl(overdueReceivable)} vencidos para cobrar`,
      detail: `${names}.${firstBelow && worst.date !== todayIso ? ` Recebendo antes do dia ${shortDate(worst.date)}, o pior dia sobe de ${brl(worst.balance)} para ${brl(improved)}.` : ""}`,
      action: "Cobrar agora",
      href: "/financeiro/receber",
    });
  }
  const activeRecurring = input.recurring.filter((r) => r.active);
  if (activeRecurring.length)
    alerts.push({
      key: "recurring",
      tone: "info",
      title: `${activeRecurring.length} ${activeRecurring.length === 1 ? "despesa fixa prevista" : "despesas fixas previstas"} pelo extrato`,
      detail: `${activeRecurring.slice(0, 4).map((r) => r.label.split(" ")[0]).join(", ")}${activeRecurring.length > 4 ? "…" : ""} se repetem todo mês. Confira valores e dias.`,
      action: "Revisar previstas",
      href: "#previstas",
    });

  return {
    today: todayIso,
    end,
    days,
    weeks,
    events,
    worst,
    firstBelow,
    final: days.at(-1)!.balance,
    inflow,
    outflow: round(outflowLaunched + outflowRecurring),
    outflowLaunched,
    outflowRecurring,
    overdueReceivable,
    overduePayable,
    overdueIn,
    overdueOut,
    alerts: alerts.slice(0, 3),
  };
}

/** Dias que o caixa aguenta sem entradas, pela média de saídas dos últimos 30 dias (JPMorgan Chase Institute). */
/**
 * Saídas dos últimos 30 dias. Usa o total calculado pela API (que olha antes da
 * data do extrato); a lista de movimentos só começa no extrato e subestimava.
 */
export function paidLast30Days(summary: { paidLast30Days?: number | null; transactions?: Array<{ type: string; occurredAt: string; amount: number | string }> } | null | undefined, now = Date.now()) {
  if (typeof summary?.paidLast30Days === "number") return summary.paidLast30Days;
  const from = now - 30 * 86_400_000;
  return (summary?.transactions ?? [])
    .filter((t) => (t.type === "PAYMENT" || t.type === "TRANSFER_OUT") && Date.parse(t.occurredAt) >= from)
    .reduce((sum, t) => sum + Number(t.amount), 0);
}

export function cashBufferDays(balance: number, paidLast30Days: number) {
  const perDay = paidLast30Days / 30;
  return perDay > 0 ? Math.max(0, Math.round(balance / perDay)) : null;
}

/** Categoria de uma linha do fluxo: clientes, marketplace, café verde, impostos ou a categoria da conta. */
export function eventGroup(line: Pick<CashFlowLine, "kind" | "group">) {
  if (line.kind === "RECEIVABLE") return "Clientes";
  if (line.kind === "MARKETPLACE") return "Marketplace";
  if (line.kind === "PURCHASE") return "Café verde";
  if (line.kind === "TAX") return "Impostos";
  const g = (line.group ?? "").trim();
  return /caf[eé] verde|mat[eé]ria-prima/i.test(g) ? "Café verde" : g || "Outras saídas";
}

/** Saldo dia a dia com ajustes (simulação): cada ajuste soma `amount` no dia `date`. Fora do período é ignorado. */
export function applyAdjustments(days: Array<Pick<ForecastDay, "date" | "inflow" | "outflow">>, startBalance: number, adjustments: Array<{ date: string; amount: number }>) {
  const extra = new Map<string, number>();
  for (const a of adjustments) extra.set(a.date, (extra.get(a.date) ?? 0) + a.amount);
  let balance = startBalance;
  return days.map((d) => (balance = round(balance + d.inflow - d.outflow + (extra.get(d.date) ?? 0))));
}

/**
 * Três linhas para o gráfico (SAP / Oracle): o esperado, "se cobrar os
 * vencidos" (entram até o dia `collectDay`) e "se ninguém pagar" (só saídas).
 */
export function cashScenarios(days: ForecastDay[], startBalance: number, overdueReceivable: number, collectDay = 3) {
  const expected = days.map((d) => d.balance);
  const target = days[Math.min(collectDay, days.length - 1)];
  const collect = target && overdueReceivable > 0 ? applyAdjustments(days, startBalance, [{ date: target.date, amount: overdueReceivable }]) : expected;
  let balance = startBalance;
  const none = days.map((d) => (balance = round(balance - d.outflow)));
  return { expected, collect, none };
}

export type FlowColumn = { key: string; label: string; from: string; to: string };
export type FlowRow = { group: string; overdue: number; values: number[]; total: number };

/**
 * Tabela "por categoria" (Power BI): entradas e saídas por categoria em cada
 * semana (ou mês, em horizontes longos), com os vencidos numa coluna à parte.
 */
export function categoryMatrix(
  days: ForecastDay[],
  overdue: { inflow: Array<Pick<CashFlowLine, "kind" | "group" | "amount">>; outflow: Array<Pick<CashFlowLine, "kind" | "group" | "amount">> },
  mode: "week" | "month",
) {
  const columns: FlowColumn[] = [];
  for (let i = 0; i < days.length; ) {
    const first = days[i]!;
    let length: number;
    if (mode === "week") {
      const weekday = new Date(`${first.date}T12:00:00Z`).getUTCDay();
      length = ((7 - weekday) % 7) + 1;
    } else {
      length = days.slice(i).findIndex((d) => d.date.slice(0, 7) !== first.date.slice(0, 7));
      if (length < 0) length = days.length - i;
    }
    const last = days[Math.min(days.length, i + length) - 1]!;
    columns.push({ key: first.date, from: first.date, to: last.date, label: mode === "week" ? `${shortDate(first.date)} a ${shortDate(last.date)}` : MONTHS[Number(first.date.slice(5, 7)) - 1]! });
    i += length;
  }
  const colOf = (date: string) => columns.findIndex((c) => date >= c.from && date <= c.to);
  const build = (sign: 1 | -1, overdueLines: Array<Pick<CashFlowLine, "kind" | "group" | "amount">>) => {
    const rows = new Map<string, FlowRow>();
    const row = (group: string) => rows.get(group) ?? rows.set(group, { group, overdue: 0, values: columns.map(() => 0), total: 0 }).get(group)!;
    for (const line of overdueLines) row(eventGroup(line)).overdue += Math.abs(line.amount);
    for (const day of days)
      for (const e of day.events) {
        if (Math.sign(e.amount) !== sign) continue;
        const r = row(e.group ?? (sign > 0 ? "Outras entradas" : "Outras saídas"));
        const c = colOf(e.date);
        r.values[c] = round(r.values[c]! + Math.abs(e.amount));
        r.total = round(r.total + Math.abs(e.amount));
      }
    for (const r of rows.values()) r.overdue = round(r.overdue);
    return [...rows.values()].sort((a, b) => b.total - a.total || b.overdue - a.overdue);
  };
  const inflow = build(1, overdue.inflow);
  const outflow = build(-1, overdue.outflow);
  const ends = columns.map((c) => days.find((d) => d.date === c.to)!.balance);
  return { columns, inflow, outflow, ends };
}

/** Degraus "de onde vem e para onde vai": saldo de hoje, entradas e as maiores saídas por categoria, saldo final. */
export function bridgeSteps(days: ForecastDay[], startBalance: number, maxOutGroups = 3) {
  const sums = new Map<string, number>();
  let inflow = 0;
  for (const e of days.flatMap((d) => d.events)) {
    if (e.amount > 0) inflow += e.amount;
    else sums.set(e.group ?? "Outras saídas", (sums.get(e.group ?? "Outras saídas") ?? 0) + -e.amount);
  }
  const outs = [...sums.entries()].sort((a, b) => b[1] - a[1]);
  const shown = outs.slice(0, maxOutGroups);
  const rest = outs.slice(maxOutGroups).reduce((s, [, v]) => s + v, 0);
  if (rest > 0) shown.push(["Outras saídas", rest]);
  const end = days.at(-1)?.balance ?? startBalance;
  const outTotal = outs.reduce((s, [, v]) => s + v, 0);
  return {
    start: startBalance,
    inflow: round(inflow),
    outflows: shown.map(([group, value]) => ({ group, value: round(value), share: outTotal > 0 ? value / outTotal : 0 })),
    end,
  };
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
