import { createHmac, timingSafeEqual } from "node:crypto";

/** Link do PDF de cobrança para o cliente abrir sem login (assinado por pedido). */
function secret(env: Record<string, string | undefined> = process.env) {
  return env.ORDER_TRACKING_SECRET?.trim() || env.PAYMENT_WEBHOOK_SECRET?.trim() || "";
}

export function billingShareToken(orderId: string, env: Record<string, string | undefined> = process.env) {
  const key = secret(env);
  if (!key) return "";
  return createHmac("sha256", key).update(`billing-pdf:${orderId}`).digest("base64url");
}

export function validBillingShareToken(orderId: string, supplied: unknown, env: Record<string, string | undefined> = process.env) {
  const expected = billingShareToken(orderId, env);
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(String(supplied ?? ""));
  return a.length === b.length && timingSafeEqual(a, b);
}
