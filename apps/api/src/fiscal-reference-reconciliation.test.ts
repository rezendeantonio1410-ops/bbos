import assert from "node:assert/strict";
import test from "node:test";
import { canReconcileFiscalReference } from "./fiscal-reference-reconciliation";
const row = { externalId: "123", number: "000151", status: "AUTHORIZED", accessKey: "4".repeat(44), recipientTaxId: "68274852000100", amount: 360 };
const match = { externalId: "123", externalProvider: "BLING", number: "000121", status: "AUTHORIZED", direction: "OUTBOUND", recipientTaxId: "68.274.852/0001-00", totalAmount: "360.00" };
test("repair a renumbered invoice reference only after exact identity and amount match", () => {
  assert.equal(canReconcileFiscalReference(match, row), true);
  for (const patch of [{externalId:"456"}, {recipientTaxId:"11111111000111"}, {totalAmount:361}, {status:"PENDING"}, {direction:"INBOUND"}, {externalProvider:"OTHER"}, {number:"000151"}]) {
    assert.equal(canReconcileFiscalReference({...match,...patch},row), false);
  }
  assert.equal(canReconcileFiscalReference(match,{...row,status:"PENDING"}),false);
  assert.equal(canReconcileFiscalReference(match,{...row,accessKey:null}),false);
});
