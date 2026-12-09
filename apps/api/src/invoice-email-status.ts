/**
 * Mostra, na ficha do pedido, se o e-mail da NF-e saiu e se chegou ao
 * cliente, e permite reenviar (para o mesmo ou outro endereço).
 *
 * O envio continua pela fila "CustomerNotificationOutbox" (template
 * INVOICE_ISSUED). A entrega é consultada no Resend sob demanda, com cache
 * curto em memória: nada novo é gravado no banco.
 */

export type InvoiceEmailDelivery = "delivered" | "bounced" | "complained" | "delayed" | "sent" | "opened" | null;

export type InvoiceEmailSend = {
  id: string;
  destination: string;
  status: string;
  createdAt: string;
  sentAt: string | null;
  lastError: string | null;
  manual: boolean;
  requestedBy: string | null;
  delivery: InvoiceEmailDelivery;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/** E-mail digitado na tela: só um endereço, sem espaços, até 160 caracteres. */
export function parseResendEmail(value: unknown): string {
  const email = String(value ?? "").trim().toLowerCase();
  if (!email) return "";
  if (email.length > 160 || !EMAIL_RE.test(email)) throw new Error("E-mail inválido.");
  return email;
}

/** Traduz o "last_event" do Resend para o que a tela mostra. */
export function deliveryFromResend(lastEvent: unknown): InvoiceEmailDelivery {
  switch (String(lastEvent ?? "")) {
    case "delivered":
      return "delivered";
    case "opened":
    case "clicked":
      return "opened";
    case "bounced":
    case "failed":
      return "bounced";
    case "complained":
      return "complained";
    case "delivery_delayed":
      return "delayed";
    case "sent":
    case "queued":
    case "scheduled":
      return "sent";
    default:
      return null;
  }
}

/** Nova tentativa só depois de 2 minutos da anterior, e nunca com uma na fila. */
export function resendBlockedReason(sends: Array<Pick<InvoiceEmailSend, "status" | "createdAt">>, now = new Date()): string | null {
  if (sends.some((s) => s.status === "PENDING" || s.status === "PROCESSING"))
    return "Já há um envio da NF na fila. Aguarde alguns segundos.";
  const last = sends.map((s) => new Date(s.createdAt).getTime()).filter(Number.isFinite).sort((a, b) => b - a)[0];
  if (last && now.getTime() - last < 120_000) return "A NF acabou de ser enviada. Tente de novo em 2 minutos.";
  return null;
}

const cache = new Map<string, { at: number; value: InvoiceEmailDelivery }>();
const CACHE_MS = 5 * 60_000;

/** Consulta o status de entrega no Resend. Falha silenciosa: devolve null. */
export async function resendDelivery(providerMessageId: string | null, fetchImpl: typeof fetch = fetch): Promise<InvoiceEmailDelivery> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!providerMessageId || !apiKey) return null;
  const hit = cache.get(providerMessageId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  try {
    const response = await fetchImpl(`https://api.resend.com/emails/${encodeURIComponent(providerMessageId)}`, {
      headers: { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const body: any = await response.json().catch(() => ({}));
    const value = deliveryFromResend(body?.last_event);
    // Estados finais ficam mais tempo; "enviado" é consultado de novo logo.
    cache.set(providerMessageId, { at: value === "sent" || value === "delayed" ? Date.now() - CACHE_MS + 60_000 : Date.now(), value });
    return value;
  } catch {
    return null;
  }
}
