import assert from "node:assert/strict";
import test from "node:test";
import { partnerPaymentDateTerms } from "./partner-payment-date";
import { resolveSalesOrderDueDate } from "./sales-order-receivable";

const now = new Date("2026-12-03T23:30:00Z"); // 20h30 em Brasília, dia 03/12

test("data de pagamento vira a condição do pedido", () => {
  assert.deepEqual(partnerPaymentDateTerms("2027-01-15", now), { date: "2027-01-15", terms: "Pagamento em 15/01/2027" });
  assert.equal(partnerPaymentDateTerms("2026-12-04", now).terms, "Pagamento em 04/12/2026");
});

test("recusa hoje, passado, mais de 1 ano e data inválida", () => {
  assert.throws(() => partnerPaymentDateTerms("2026-12-03", now), /depois de hoje/);
  assert.throws(() => partnerPaymentDateTerms("2026-11-30", now), /depois de hoje/);
  assert.throws(() => partnerPaymentDateTerms("2027-12-05", now), /1 ano/);
  assert.throws(() => partnerPaymentDateTerms("15/01/2027", now), /válida/);
});

test("o título a receber vence na data escolhida, não em dias após a NF-e", () => {
  const issue = new Date("2026-12-10T12:00:00Z");
  assert.equal(resolveSalesOrderDueDate(issue, "Pagamento em 15/01/2027").toISOString(), "2027-01-15T12:00:00.000Z");
  assert.equal(resolveSalesOrderDueDate(issue, "28 dias após a emissão da NF-e").toISOString(), "2027-01-07T12:00:00.000Z");
});
