// Pure helpers for the Contas a pagar list: grouping, labels and search.

export type BoardPayable = {
  id: string;
  description: string;
  category: string;
  dueDate: string;
  amount: number | string;
  openAmount: number | string;
  status: string;
  source?: string | null;
  documentNumber?: string | null;
  accountNumber?: string | null;
  invoiceNumbers?: string[] | null;
  installmentNumber?: number | null;
  installmentCount?: number | null;
  recurrenceIndex?: number | null;
  recurrenceCount?: number | null;
  purchase?: { id: string; purchaseNumber: string } | null;
  supplier?: { id?: string; name?: string | null } | null;
  costCenter?: { name?: string | null } | null;
};

export type BoardView = "open" | "paid" | "all";

const CATEGORY_LABEL: Record<string, string> = {
  COMPRA_CAFE_VERDE: "Compra de café verde",
  INSUMOS_E_SERVICOS: "Insumos e serviços",
  PACKAGING_MATERIAL: "Embalagens",
  GAS_ENERGY: "Gás e energia",
  MAINTENANCE: "Manutenção",
  FIXED_ASSET: "Imobilizado",
  SERVICE: "Serviços",
  ADMINISTRATIVE_EXPENSE: "Despesa administrativa",
  TAX: "Impostos",
  OTHER: "Outras despesas",
};

export function categoryLabel(category: string) {
  if (CATEGORY_LABEL[category]) return CATEGORY_LABEL[category];
  if (/^[A-Z0-9_]+$/.test(category)) {
    const words = category.toLowerCase().replace(/_/g, " ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  return category;
}

export const isSettled = (row: Pick<BoardPayable, "status">) => row.status === "PAID" || row.status === "CANCELLED";

/** Day of the due date (YYYY-MM-DD) as stored; dues are saved at midday, so the UTC day is the calendar day. */
export const dueDay = (row: Pick<BoardPayable, "dueDate">) => row.dueDate.slice(0, 10);

export function payee(row: BoardPayable) {
  return row.supplier?.name?.trim() || row.description;
}

/** Where the bill came from, in plain words: purchase + installment, note, recurring expense. */
export function originOf(row: BoardPayable): { title: string; detail: string | null } {
  if (row.purchase) {
    const n = row.installmentNumber;
    const total = row.installmentCount;
    return {
      title: `Compra ${row.purchase.purchaseNumber}`,
      detail: n ? `parcela ${n}${total ? ` de ${total}` : ""}` : null,
    };
  }
  if (row.source === "NFE_ENTRADA") return { title: "Nota de entrada", detail: row.documentNumber ? `doc. ${row.documentNumber}` : null };
  if (row.recurrenceCount && row.recurrenceIndex)
    return { title: "Despesa fixa", detail: `${row.recurrenceIndex} de ${row.recurrenceCount}` };
  return { title: "Despesa", detail: row.documentNumber ? `doc. ${row.documentNumber}` : null };
}

export function statusOf(row: BoardPayable, today: string): { label: string; tone: "paid" | "cancelled" | "late" | "today" | "open" } {
  if (row.status === "PAID") return { label: "Pago", tone: "paid" };
  if (row.status === "CANCELLED") return { label: "Cancelada", tone: "cancelled" };
  const day = dueDay(row);
  if (day < today) return { label: "Vencida", tone: "late" };
  if (day === today) return { label: "Vence hoje", tone: "today" };
  return { label: "A pagar", tone: "open" };
}

export function matchesSearch(row: BoardPayable, query: string) {
  const q = query.trim().toLowerCase().replace(/^nf\s*/, "");
  if (!q) return true;
  const hay = [
    row.accountNumber,
    payee(row),
    row.description,
    row.purchase?.purchaseNumber,
    row.documentNumber,
    ...(row.invoiceNumbers ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function filterRows(rows: BoardPayable[], view: BoardView, showCancelled: boolean, query: string) {
  return rows.filter((row) => {
    if (row.status === "CANCELLED" && !showCancelled) return false;
    if (view === "open" && isSettled(row) && row.status !== "CANCELLED") return false;
    if (view === "paid" && row.status !== "PAID" && row.status !== "CANCELLED") return false;
    return matchesSearch(row, query);
  });
}

export type BoardGroup = { key: string; title: string; tone: "late" | "today" | "open" | "done"; rows: BoardPayable[]; total: number };

const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Open bills grouped by urgency; settled bills (paid/cancelled) in one group, newest first. */
export function groupRows(rows: BoardPayable[], today: string): BoardGroup[] {
  const week = addDays(today, 7);
  type Key = "late" | "today" | "week" | "later" | "done";
  const buckets: Record<Key, BoardGroup> = {
    late: { key: "late", title: "Vencidas", tone: "late", rows: [], total: 0 },
    today: { key: "today", title: `Vence hoje · ${today.slice(8, 10)}/${today.slice(5, 7)}`, tone: "today", rows: [], total: 0 },
    week: { key: "week", title: "Próximos 7 dias", tone: "open", rows: [], total: 0 },
    later: { key: "later", title: "Mais adiante", tone: "open", rows: [], total: 0 },
    done: { key: "done", title: "Pagas e canceladas", tone: "done", rows: [], total: 0 },
  };
  for (const row of rows) {
    const day = dueDay(row);
    const bucket: Key = isSettled(row) ? "done" : day < today ? "late" : day === today ? "today" : day <= week ? "week" : "later";
    buckets[bucket].rows.push(row);
    buckets[bucket].total += Number(row.openAmount || 0);
  }
  buckets.done.rows.sort((a, b) => dueDay(b).localeCompare(dueDay(a)));
  buckets.done.total = buckets.done.rows.reduce((sum, row) => sum + (row.status === "PAID" ? Number(row.amount || 0) : 0), 0);
  return (["late", "today", "week", "later", "done"] as Key[]).map((key) => buckets[key]).filter((group) => group.rows.length > 0);
}

export function summary(rows: BoardPayable[], today: string) {
  const week = addDays(today, 7);
  const open = rows.filter((row) => !isSettled(row));
  const sum = (list: BoardPayable[]) => list.reduce((total, row) => total + Number(row.openAmount || 0), 0);
  const dueToday = open.filter((row) => dueDay(row) === today);
  const nextWeek = open.filter((row) => dueDay(row) > today && dueDay(row) <= week);
  const late = open.filter((row) => dueDay(row) < today);
  return {
    today: { count: dueToday.length, total: sum(dueToday), invoices: dueToday.flatMap((row) => row.invoiceNumbers ?? []) },
    week: { count: nextWeek.length, total: sum(nextWeek) },
    late: { count: late.length, total: sum(late) },
    open: { count: open.length, total: sum(open) },
    cancelled: rows.filter((row) => row.status === "CANCELLED").length,
  };
}
