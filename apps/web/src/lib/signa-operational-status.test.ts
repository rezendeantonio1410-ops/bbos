import assert from "node:assert/strict";
import test from "node:test";
import { signaDisplayStatus } from "./signa-operational-status";

test("Signa distingue aceite, produção, embalagem e liberação com pagamento independente", () => {
  assert.equal(signaDisplayStatus({ status: "DRAFT" }), "AWAITING_ACCEPTANCE");
  for (const stage of ["ACCEPTED","PRODUCING","PACKED","READY_INVOICE"]) {
    assert.equal(signaDisplayStatus({ status: "IN_PRODUCTION", signaOperationalStage: stage }), `SIGNA_${stage}`);
  }
});
test("NF-e autorizada e etapas finais prevalecem sobre a etapa operacional anterior", () => {
  assert.equal(signaDisplayStatus({ status: "READY_TO_SHIP", signaOperationalStage: "READY_INVOICE", invoiceStatus: "AUTHORIZED" }), "INVOICED");
  for (const status of ["INVOICED","SHIPPED","DELIVERED","CANCELLED"]) assert.equal(signaDisplayStatus({ status, signaOperationalStage: "PACKED" }), status);
  assert.equal(signaDisplayStatus({ status: "IN_PRODUCTION" }), "IN_PRODUCTION");
});
