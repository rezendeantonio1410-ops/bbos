/**
 * Mensagem de WhatsApp da Signa para a Bispo sobre um pedido: o assunto é
 * sugerido pela situação (atraso, boleto vencido, aguardando aceite, NF,
 * rastreio) e o texto já leva o número do pedido.
 */
export type WhatsTopic = "LATE" | "ACCEPT" | "PAYMENT" | "INVOICE" | "TRACKING" | "OTHER";
export type WhatsOrder = {
  code: string; status: string; orderedAt: string; totalAmount?: number | string;
  expectedDeliveryDate?: string | null; dueDate?: string | null; receivableStatus?: string | null; openAmount?: number | string | null;
  invoiceNumber?: string | null; invoiceStatus?: string | null;
};

export const WHATS_TOPICS: Array<[WhatsTopic, string]> = [
  ["LATE", "Atraso na entrega"], ["ACCEPT", "Aceite do pedido"], ["PAYMENT", "Boleto / pagamento"],
  ["INVOICE", "Nota fiscal"], ["TRACKING", "Rastreio / coleta"], ["OTHER", "Outro assunto"],
];

const DONE = new Set(["SHIPPED", "DELIVERED", "CANCELLED"]);
const AWAITING = new Set(["DRAFT", "AWAITING_ACCEPTANCE"]);
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const ddmm = (iso?: string | null) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : "");
const spToday = (now: Date) => new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);

/** Pedido com previsão de entrega já passada e ainda não enviado. */
export function isLate(order: WhatsOrder, now = new Date()) {
  return Boolean(order.expectedDeliveryDate && !DONE.has(order.status) && String(order.expectedDeliveryDate).slice(0, 10) < spToday(now));
}

/** Assunto mais provável para o pedido agora. */
export function suggestTopic(order: WhatsOrder, now = new Date()): WhatsTopic {
  const today = spToday(now);
  if (isLate(order, now)) return "LATE";
  const unpaid = ["OPEN", "PARTIALLY_PAID", "OVERDUE"].includes(order.receivableStatus ?? "");
  if (unpaid && (order.receivableStatus === "OVERDUE" || (order.dueDate && String(order.dueDate).slice(0, 10) < today))) return "PAYMENT";
  if (AWAITING.has(order.status)) return "ACCEPT";
  if (order.status === "INVOICED") return "TRACKING";
  if (order.status === "SHIPPED") return "TRACKING";
  return "OTHER";
}

export function whatsMessage(topic: WhatsTopic, order: WhatsOrder, stageLabel: string, partnerName: string) {
  const hi = `Olá, equipe Bispo! Aqui é da ${partnerName}.`;
  const ref = `pedido ${order.code}`;
  switch (topic) {
    case "LATE":
      return `${hi} O ${ref} tinha previsão para ${ddmm(order.expectedDeliveryDate)} e ainda está em “${stageLabel}”. Vocês conseguem me passar uma nova previsão?`;
    case "ACCEPT":
      return `${hi} Fiz o ${ref} em ${ddmm(order.orderedAt)} e ele ainda aguarda o aceite. Conseguem confirmar?`;
    case "PAYMENT":
      return `${hi} Sobre o boleto do ${ref}${order.dueDate ? `, com vencimento em ${ddmm(order.dueDate)}` : ""}${order.openAmount ? ` (${brl.format(Number(order.openAmount))})` : ""}: gostaria de combinar o pagamento.`;
    case "INVOICE":
      return `${hi} Sobre a nota fiscal do ${ref}${order.invoiceNumber ? ` (NF-e ${order.invoiceNumber})` : ""}: `;
    case "TRACKING":
      return order.status === "SHIPPED"
        ? `${hi} O ${ref} já foi enviado. Podem me passar o código de rastreio?`
        : `${hi} O ${ref} está faturado${order.invoiceNumber ? ` (NF-e ${order.invoiceNumber})` : ""}. Qual a previsão de expedição ou coleta?`;
    default:
      return `${hi} Sobre o ${ref} (${stageLabel}): `;
  }
}

/** Número de WhatsApp comercial da Bispo (só dígitos com 55), configurado no Render. */
export function bispoWhatsNumber(raw = process.env.NEXT_PUBLIC_BISPO_WHATSAPP) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return digits;
  return "";
}

export function whatsLink(number: string, text: string) {
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : "";
}
