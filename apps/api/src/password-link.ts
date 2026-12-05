import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Link de convite / troca de senha da equipe, sem tabela nova.
 * O token leva o usuário, o prazo e uma impressão da senha atual: quando a senha muda,
 * o link morre sozinho (uso único). Assinado com HMAC.
 */
export type PasswordLinkPurpose = "INVITE" | "RESET";

export const PASSWORD_LINK_HOURS: Record<PasswordLinkPurpose, number> = {
  INVITE: 48,
  RESET: 1,
};

export function passwordFingerprint(passwordHash: string) {
  return createHash("sha256").update(passwordHash).digest("hex").slice(0, 20);
}

function signingKey(secret: string) {
  return createHash("sha256").update(`bbos-password-link:${secret}`).digest();
}

function sign(body: string, secret: string) {
  return createHmac("sha256", signingKey(secret)).update(body).digest("base64url");
}

export function createPasswordLinkToken(
  input: { userId: string; passwordHash: string; purpose: PasswordLinkPurpose },
  secret: string,
  now = Date.now(),
) {
  if (!secret) throw new Error("Segredo de assinatura ausente.");
  const payload = {
    u: input.userId,
    p: input.purpose,
    f: passwordFingerprint(input.passwordHash),
    e: now + PASSWORD_LINK_HOURS[input.purpose] * 3600_000,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

export function readPasswordLinkToken(token: string, secret: string, now = Date.now()) {
  if (!secret || typeof token !== "string") return null;
  const [body, signature, extra] = token.trim().split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(body, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof payload?.u !== "string" || typeof payload?.f !== "string") return null;
    if (payload.p !== "INVITE" && payload.p !== "RESET") return null;
    if (!Number.isFinite(payload.e) || payload.e <= now) return null;
    return {
      userId: payload.u as string,
      purpose: payload.p as PasswordLinkPurpose,
      fingerprint: payload.f as string,
      expiresAt: new Date(payload.e),
    };
  } catch {
    return null;
  }
}

/** O link só vale enquanto a senha for a mesma de quando ele foi criado. */
export function passwordLinkStillValid(
  link: { fingerprint: string },
  currentPasswordHash: string,
) {
  return link.fingerprint === passwordFingerprint(currentPasswordHash);
}

export function passwordLinkSecret() {
  return (
    process.env.STAFF_PASSWORD_LINK_SECRET?.trim() ||
    process.env.ORDER_TRACKING_SECRET?.trim() ||
    process.env.PAYMENT_WEBHOOK_SECRET?.trim() ||
    ""
  );
}

export function staffAppUrl() {
  return (
    process.env.PUBLIC_APP_URL?.trim() ||
    "https://bbos.bispocoffees.com.br"
  ).replace(/\/$/, "");
}
