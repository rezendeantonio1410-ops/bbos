export type SignaInvoiceEvent = { id: string; orderId: string; eventType?: string; invoiceNumber?: string | null; title: string; occurredAt: string };
export function signaInvoiceTitle(event: SignaInvoiceEvent): string {
  return event.eventType === "INVOICE_AUTHORIZED"
    ? `NF-e${event.invoiceNumber ? ` ${event.invoiceNumber}` : ""} autorizada`
    : event.title;
}
export function newSignaInvoiceEvents(
  events: readonly SignaInvoiceEvent[], seen: ReadonlySet<string>,
  orders: readonly { id: string; invoiceStatus?: string | null }[],
) {
  const authorized = new Set(orders.filter(o => o.invoiceStatus === "AUTHORIZED").map(o => o.id));
  return events.filter(e => !seen.has(e.id) && e.eventType === "INVOICE_AUTHORIZED" && authorized.has(e.orderId))
    .sort((a,b) => a.occurredAt.localeCompare(b.occurredAt));
}
