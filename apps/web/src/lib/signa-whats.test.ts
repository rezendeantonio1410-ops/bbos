import assert from "node:assert/strict";
import { test } from "node:test";
import { bispoWhatsNumber, isLate, suggestTopic, whatsLink, whatsMessage } from "./signa-whats";

const now = new Date("2026-12-02T15:00:00Z");
const base = { code: "B-2026-000010", status: "IN_PRODUCTION", orderedAt: "2026-11-20T12:00:00Z" };

test("atraso: previsão passada e ainda não enviado", () => {
  const o = { ...base, expectedDeliveryDate: "2026-11-30" };
  assert.equal(isLate(o, now), true);
  assert.equal(suggestTopic(o, now), "LATE");
  assert.match(whatsMessage("LATE", o, "Em produção", "Signa Coffee"), /B-2026-000010 tinha previsão para 30\/11 e ainda está em “Em produção”/);
  assert.equal(isLate({ ...o, status: "SHIPPED" }, now), false);
});

test("assunto sugerido: boleto vencido, aceite e rastreio", () => {
  assert.equal(suggestTopic({ ...base, status: "DELIVERED", receivableStatus: "OPEN", dueDate: "2026-11-28" }, now), "PAYMENT");
  assert.equal(suggestTopic({ ...base, status: "DRAFT" }, now), "ACCEPT");
  assert.equal(suggestTopic({ ...base, status: "SHIPPED" }, now), "TRACKING");
});

test("número e link do WhatsApp", () => {
  assert.equal(bispoWhatsNumber("(43) 99999-0000"), "5543999990000");
  assert.equal(bispoWhatsNumber(""), "");
  assert.equal(whatsLink("5543999990000", "olá pedido"), "https://wa.me/5543999990000?text=ol%C3%A1%20pedido");
});
