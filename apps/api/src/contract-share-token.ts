import { createHmac, timingSafeEqual } from "node:crypto";

/** Link do contrato para o cliente abrir sem login (assinado, um por contrato). */
function secret(env: Record<string, string | undefined> = process.env) {
  return env.ORDER_TRACKING_SECRET?.trim() || env.PAYMENT_WEBHOOK_SECRET?.trim() || "";
}

export function contractShareToken(contractId: string, env: Record<string, string | undefined> = process.env) {
  const key = secret(env);
  if (!key) return "";
  return createHmac("sha256", key).update(`export-contract:${contractId}`).digest("base64url");
}

export function validContractShareToken(contractId: string, supplied: string, env: Record<string, string | undefined> = process.env) {
  const expected = contractShareToken(contractId, env);
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(String(supplied || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Link da commercial invoice (assinado, um por invoice). */
export function invoiceShareToken(invoiceId: string, env: Record<string, string | undefined> = process.env) {
  const key = secret(env);
  if (!key) return "";
  return createHmac("sha256", key).update(`export-invoice:${invoiceId}`).digest("base64url");
}

export function validInvoiceShareToken(invoiceId: string, supplied: string, env: Record<string, string | undefined> = process.env) {
  const expected = invoiceShareToken(invoiceId, env);
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(String(supplied || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}
