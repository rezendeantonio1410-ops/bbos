import assert from "node:assert/strict";
import test from "node:test";
import { deliveryFromResend, parseResendEmail, resendBlockedReason } from "./invoice-email-status";

test("e-mail digitado é validado e normalizado", () => {
  assert.equal(parseResendEmail("  Compras@Exemplo.com.br "), "compras@exemplo.com.br");
  assert.equal(parseResendEmail(""), "");
  assert.throws(() => parseResendEmail("sem-arroba"));
  assert.throws(() => parseResendEmail("a@b.com; c@d.com"));
});

test("status do Resend vira o texto da tela", () => {
  assert.equal(deliveryFromResend("delivered"), "delivered");
  assert.equal(deliveryFromResend("bounced"), "bounced");
  assert.equal(deliveryFromResend("complained"), "complained");
  assert.equal(deliveryFromResend("delivery_delayed"), "delayed");
  assert.equal(deliveryFromResend("opened"), "opened");
  assert.equal(deliveryFromResend("sent"), "sent");
  assert.equal(deliveryFromResend("???"), null);
});

test("reenvio espera a fila e 2 minutos entre envios", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  assert.match(resendBlockedReason([{ status: "PENDING", createdAt: "2026-12-09T10:00:00Z" }], now)!, /fila/);
  assert.match(resendBlockedReason([{ status: "SENT", createdAt: "2026-12-09T11:59:30Z" }], now)!, /2 minutos/);
  assert.equal(resendBlockedReason([{ status: "SENT", createdAt: "2026-12-09T11:50:00Z" }], now), null);
  assert.equal(resendBlockedReason([], now), null);
});
