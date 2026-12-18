import type { PrismaClient } from "@bbos/database";
import { receivableCustomerId } from "./sales-order-payer";

type ReceivableDatabase = Pick<
  PrismaClient,
  "salesOrder" | "accountsReceivable"
>;

export function resolveSalesOrderDueDate(
  issueDate: Date,
  paymentTerms?: string | null,
) {
  // Data combinada ("Pagamento em 15/01/2027") vale como está.
  const fixed = String(paymentTerms ?? "").match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  if (fixed) {
    const date = new Date(Date.UTC(Number(fixed[3]), Number(fixed[2]) - 1, Number(fixed[1]), 12));
    if (!Number.isNaN(date.getTime())) return date;
  }
  const firstTerm = String(paymentTerms ?? "").match(/\b(\d{1,3})\b/);
  const days = Math.min(
    365,
    Math.max(1, firstTerm ? Number(firstTerm[1]) : 30),
  );
  const dueDate = new Date(issueDate);
  dueDate.setUTCDate(dueDate.getUTCDate() + days);
  return dueDate;
}

/**
 * Keeps the financial title aligned with an authorized NF-e. The unique
 * salesOrderId constraint makes retries and Bling reconciliation idempotent.
 */
export async function ensureSalesOrderReceivable(
  database: ReceivableDatabase,
  salesOrderId: string,
  invoiceNumber?: string | null,
) {
  const order = await database.salesOrder.findUnique({
    where: { id: salesOrderId },
    select: {
      id: true,
      companyId: true,
      customerId: true,
      orderType: true,
      paymentType: true,
      paymentTermsSnapshot: true,
      totalAmount: true,
      invoicedAt: true,
    },
  });
  if (!order || order.orderType === "SAMPLE" || order.paymentType !== "TERM") {
    return null;
  }

  const issueDate = order.invoicedAt ?? new Date();
  const invoiceId = String(invoiceNumber ?? "").trim() || null;
  const payerId = await receivableCustomerId(database, order.id, order.customerId);
  return database.accountsReceivable.upsert({
    where: { salesOrderId: order.id },
    create: {
      companyId: order.companyId,
      customerId: payerId,
      salesOrderId: order.id,
      invoiceId,
      issueDate,
      dueDate: resolveSalesOrderDueDate(issueDate, order.paymentTermsSnapshot),
      amount: order.totalAmount,
      openAmount: order.totalAmount,
      status: "OPEN",
      notes: "Título criado automaticamente após autorização da NF-e.",
    },
    update: invoiceId ? { invoiceId } : {},
  });
}
