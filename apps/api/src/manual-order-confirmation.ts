// Confirmação do pedido pelo vendedor, quando o cliente aprovou fora do link.

export const MANUAL_CHANNELS = ["WHATSAPP", "PHONE", "IN_PERSON", "EMAIL"] as const;
export type ManualChannel = (typeof MANUAL_CHANNELS)[number];
export const MANUAL_CHANNEL_LABEL: Record<ManualChannel, string> = {
  WHATSAPP: "WhatsApp",
  PHONE: "telefone",
  IN_PERSON: "pessoalmente",
  EMAIL: "e-mail",
};

export function validateManualConfirmation(body: { channel?: unknown; customerContact?: unknown; note?: unknown }) {
  const channel = String(body.channel ?? "").toUpperCase() as ManualChannel;
  if (!MANUAL_CHANNELS.includes(channel)) throw new Error("Escolha como o cliente aprovou: WhatsApp, telefone, pessoalmente ou e-mail.");
  const customerContact = String(body.customerContact ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (customerContact.length < 2) throw new Error("Informe o nome de quem aprovou pelo cliente.");
  const note = String(body.note ?? "").trim().slice(0, 500) || null;
  return { channel, customerContact, note };
}

// Confirmação sem Pix: pedido à vista (ou sem crédito) confirmado por quem tem a liberação
// no cadastro do usuário. Fica uma conta a receber em aberto até a baixa do pagamento.
export const PAYMENT_OVERRIDE_REASONS = {
  TRANSFER: "Pagou por transferência",
  CASH: "Pagou em dinheiro",
  ON_DELIVERY: "Paga na entrega",
  BOLETO: "Paga por boleto",
  OTHER: "Outro motivo",
} as const;
export type PaymentOverrideReason = keyof typeof PAYMENT_OVERRIDE_REASONS;

const DAY = 86_400_000;

export function validatePaymentOverride(
  body: { paymentReason?: unknown; paymentNote?: unknown; dueDate?: unknown },
  today: string,
) {
  const reason = String(body.paymentReason ?? "").toUpperCase() as PaymentOverrideReason;
  if (!(reason in PAYMENT_OVERRIDE_REASONS)) throw new Error("Escolha como o cliente vai pagar.");
  const note = String(body.paymentNote ?? "").trim().replace(/\s+/g, " ").slice(0, 300) || null;
  if (reason === "OTHER" && (note?.length ?? 0) < 3) throw new Error("Escreva o motivo da confirmação sem Pix.");
  const dueDate = String(body.dueDate ?? "").trim() || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(`${dueDate}T12:00:00Z`)))
    throw new Error("Informe o vencimento no formato de data.");
  const diff = (Date.parse(`${dueDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY;
  if (diff < -60 || diff > 90) throw new Error("O vencimento precisa estar entre 60 dias atrás e 90 dias à frente.");
  return { reason, label: PAYMENT_OVERRIDE_REASONS[reason], note, dueDate };
}
