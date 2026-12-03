import assert from "node:assert/strict";
import test from "node:test";
import { orderPaymentDue } from "./order-payment-due";

const now = new Date(2026, 10, 26, 21, 0); // 26/11/2026 21h local

test("sem vencimento não mostra nada", () => {
  assert.equal(orderPaymentDue(null, now), null);
  assert.equal(orderPaymentDue("x", now), null);
});

test("vencimento passado fica como vencido, com os dias", () => {
  assert.deepEqual(orderPaymentDue("2026-11-25T00:00:00Z", now), { label: "Vencido há 1 dia", tone: "overdue", days: -1 });
  assert.equal(orderPaymentDue("2026-11-20T00:00:00Z", now)?.label, "Vencido há 6 dias");
});

test("hoje e até 7 dias chamam atenção; depois disso fica neutro", () => {
  assert.equal(orderPaymentDue("2026-11-26T00:00:00Z", now)?.tone, "today");
  assert.deepEqual(orderPaymentDue("2026-11-27T00:00:00Z", now), { label: "Vence amanhã", tone: "soon", days: 1 });
  assert.equal(orderPaymentDue("2026-12-02T00:00:00Z", now)?.label, "Vence em 6 dias");
  assert.deepEqual(orderPaymentDue("2026-12-29T00:00:00Z", now), { label: "Vence 29/12", tone: "later", days: 33 });
  assert.equal(orderPaymentDue("2027-01-10T00:00:00Z", now)?.label, "Vence 10/01/2027");
});
