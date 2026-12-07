import { fiscalHistorySummary } from "./fiscal-history";

type FiscalRow = { amount: unknown; status: string; classification: string; issueDay: unknown };

/** Fiscal revenue replaces commercial revenue; never add two representations of a sale. */
export function planningFiscalBasis(rows: FiscalRow[], year: number, commercial: Array<{ month: string; executedRevenue: number | null }>, expenseMonths: number[]) {
  const summary = fiscalHistorySummary(rows);
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    const confirmed = summary.months.find((m) => m.month === month)?.value ?? 0;
    const orders = commercial.find((m) => m.month === month)?.executedRevenue ?? 0;
    return { month, confirmed, commercial: orders, difference: Math.round((confirmed - orders) * 100) / 100 };
  });
  const firstSale = monthly.findIndex((m) => m.confirmed > 0);
  const firstDataMonth = Math.min(firstSale < 0 ? 13 : firstSale + 1, ...expenseMonths.filter((m) => m >= 1 && m <= 12));
  return { available: rows.length > 0, confirmedRevenue: summary.sales, authorizedSales: rows.filter((r) => r.status === "AUTHORIZED" && r.classification === "SALE").length,
    pendingAmount: Math.round(summary.pending * 100) / 100, cancelledAmount: Math.round(summary.cancelled * 100) / 100, otherAmount: Math.round(summary.other * 100) / 100,
    monthly, firstDataMonth, costStatus: "ESTIMATED" as const };
}
