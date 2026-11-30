export const SIGNA_STATUS_LABELS: Record<string, string> = {
  AWAITING_ACCEPTANCE: "Aguardando aceite da Bispo",
  SIGNA_ACCEPTED: "Pedido aceito", SIGNA_PRODUCING: "Em produção",
  SIGNA_PACKED: "Embalado", SIGNA_READY_INVOICE: "Pronto para faturamento",
};
export function signaDisplayStatus(order: { status: string; signaOperationalStage?: string | null; invoiceStatus?: string | null }) {
  if (["INVOICED", "SHIPPED", "DELIVERED", "CANCELLED"].includes(order.status)) return order.status;
  if (order.invoiceStatus === "AUTHORIZED") return "INVOICED";
  if (order.status === "DRAFT") return "AWAITING_ACCEPTANCE";
  if (order.signaOperationalStage && ["ACCEPTED","PRODUCING","PACKED","READY_INVOICE"].includes(order.signaOperationalStage)) return `SIGNA_${order.signaOperationalStage}`;
  return order.status;
}
