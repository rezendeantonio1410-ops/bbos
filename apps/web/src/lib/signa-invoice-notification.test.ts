import assert from "node:assert/strict";
import test from "node:test";
import { newSignaInvoiceEvents, signaInvoiceTitle } from "./signa-invoice-notification";
const event = { id: "event", orderId: "order", eventType: "INVOICE_AUTHORIZED", invoiceNumber: "1234", title: "Nota fiscal emitida", occurredAt: "2026-11-30T15:00:00Z" };
test("aviso identifica a NF-e autorizada e só aparece uma vez por evento", () => {
  assert.equal(signaInvoiceTitle(event), "NF-e 1234 autorizada");
  const orders = [{ id: "order", invoiceStatus: "AUTHORIZED" }];
  assert.equal(newSignaInvoiceEvents([event], new Set(), orders).length, 1);
  assert.equal(newSignaInvoiceEvents([event], new Set([event.id]), orders).length, 0);
});
test("nota pendente, rejeitada ou cancelada não produz novo aviso de autorização", () => {
  for (const invoiceStatus of ["PENDING","SENT","REJECTED","CANCELLED"]) assert.deepEqual(newSignaInvoiceEvents([event], new Set(), [{ id: "order", invoiceStatus }]), []);
  assert.deepEqual(newSignaInvoiceEvents([{ ...event, eventType: "INVOICE_REQUESTED" }], new Set(), [{ id: "order", invoiceStatus: "AUTHORIZED" }]), []);
  assert.deepEqual(newSignaInvoiceEvents([event], new Set(), [{ id: "another-order", invoiceStatus: "AUTHORIZED" }]), []);
});
