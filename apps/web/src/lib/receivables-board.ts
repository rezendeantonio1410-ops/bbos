// Pure helpers for the Contas a receber list: urgency groups, status labels and search.
import { spDay } from "./receivable-agenda";

export type BoardReceivable = {
  id: string;
  dueDate: string;
  issueDate: string;
  amount: number | string;
  openAmount: number | string;
  status: string;
  invoiceId?: string | null;
  invoiceNumber?: string | null;
  accountNumber?: string | null;
  customer?: { name?: string | null } | null;
  salesOrder?: { code?: string | null; orderNumber?: string | null } | null;
};

export type ReceivableView = "open" | "paid" | "all";

const DAY = 86_400_000;
const dayIndex = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!) / DAY;
};

export const dueKey = (row: Pick<BoardReceivable, "dueDate">) => spDay(row.dueDate);
export const isSettled = (row: Pick<BoardReceivable, "status" | "openAmount">) =>
  row.status === "PAID" || row.status === "CANCELLED" || Number(row.openAmount) <= 0.004;
export const orderCode = (row: BoardReceivable) => row.salesOrder?.orderNumber ?? row.salesOrder?.code ?? null;
export const customerName = (row: BoardReceivable) => row.customer?.name?.trim() || "Cliente não identificado";

export function statusOf(row: BoardReceivable, today: string): { label: string; tone: "paid" | "cancelled" | "late" | "today" | "open" | "partial" } {
  if (row.status === "CANCELLED") return { label: "Cancelado", tone: "cancelled" };
  if (isSettled(row)) return { label: "Recebido", tone: "paid" };
  const days = dayIndex(dueKey(row)) - dayIndex(today);
  const partial = row.status === "PARTIALLY_PAID";
  if (days < 0) return { label: `Vencido há ${-days} dia${days === -1 ? "" : "s"}`, tone: "late" };
  if (days === 0) return { label: partial ? "Parcial · vence hoje" : "Vence hoje", tone: "today" };
  return { label: partial ? "Parcial" : "A receber", tone: partial ? "partial" : "open" };
}

export function matchesSearch(row: BoardReceivable, query: string) {
  const q = query.trim().toLowerCase().replace(/^nf\s*/, "");
  if (!q) return true;
  return [row.accountNumber, customerName(row), orderCode(row), row.invoiceNumber, row.invoiceId]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(q);
}

export function filterRows<T extends BoardReceivable>(rows: T[], view: ReceivableView, query: string): T[] {
  return rows.filter((row) => {
    if (row.status === "CANCELLED" && view !== "all") return false;
    if (view === "open" && isSettled(row)) return false;
    if (view === "paid" && !isSettled(row)) return false;
    return matchesSearch(row, query);
  });
}

export type ReceivableGroup<T> = { key: string; title: string; tone: "late" | "today" | "open" | "done"; rows: T[]; total: number };

/** Open titles grouped by urgency (most overdue first); received ones in one group, newest first. */
export function groupRows<T extends BoardReceivable>(rows: T[], today: string): ReceivableGroup<T>[] {
  type Key = "late" | "today" | "week" | "later" | "done";
  const t = dayIndex(today);
  const groups: Record<Key, ReceivableGroup<T>> = {
    late: { key: "late", title: "Vencidos", tone: "late", rows: [], total: 0 },
    today: { key: "today", title: `Vence hoje · ${today.slice(8, 10)}/${today.slice(5, 7)}`, tone: "today", rows: [], total: 0 },
    week: { key: "week", title: "Próximos 7 dias", tone: "open", rows: [], total: 0 },
    later: { key: "later", title: "Mais adiante", tone: "open", rows: [], total: 0 },
    done: { key: "done", title: "Recebidos", tone: "done", rows: [], total: 0 },
  };
  for (const row of rows) {
    const d = dayIndex(dueKey(row)) - t;
    const key: Key = isSettled(row) ? "done" : d < 0 ? "late" : d === 0 ? "today" : d <= 7 ? "week" : "later";
    groups[key].rows.push(row);
    groups[key].total += key === "done" ? Number(row.amount || 0) : Number(row.openAmount || 0);
  }
  groups.done.rows.sort((a, b) => dueKey(b).localeCompare(dueKey(a)));
  return (["late", "today", "week", "later", "done"] as Key[]).map((k) => groups[k]).filter((g) => g.rows.length > 0);
}

export function summary(rows: BoardReceivable[], today: string) {
  const t = dayIndex(today);
  const open = rows.filter((row) => !isSettled(row) && row.status !== "CANCELLED");
  const sum = (list: BoardReceivable[]) => list.reduce((total, row) => total + Number(row.openAmount || 0), 0);
  const late = open.filter((row) => dayIndex(dueKey(row)) < t);
  const dueToday = open.filter((row) => dayIndex(dueKey(row)) === t);
  const week = open.filter((row) => {
    const d = dayIndex(dueKey(row)) - t;
    return d > 0 && d <= 7;
  });
  return {
    late: { count: late.length, total: sum(late) },
    today: { count: dueToday.length, total: sum(dueToday) },
    week: { count: week.length, total: sum(week) },
    open: { count: open.length, total: sum(open) },
  };
}
