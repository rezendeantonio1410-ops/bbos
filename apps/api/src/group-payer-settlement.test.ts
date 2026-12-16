import assert from "node:assert/strict";
import test from "node:test";
import { belongsToBankLine, reopenReceivable, settleReceivable } from "./group-payer-settlement";

const line = { id: "bt-1", financialAccountId: "acc-1", externalId: "itau-abc" };

test("finds the receipts that came from the same bank line", () => {
  assert.equal(belongsToBankLine("stmt:acc-1:itau-abc:ar-9", line), true);
  assert.equal(belongsToBankLine("BANK_RECEIPT:bt-1", line), true);
  assert.equal(belongsToBankLine("GROUP_PAYER:bt-1:ar-2", line), true);
  assert.equal(belongsToBankLine("stmt:acc-1:itau-abcd:ar-9", line), false);
  assert.equal(belongsToBankLine("stmt:acc-2:itau-abc:ar-9", line), false);
  assert.equal(belongsToBankLine("manual-123", line), false);
});

test("undoing a wrong receipt reopens the old title", () => {
  assert.deepEqual(reopenReceivable({ amount: 10379, openAmount: 4409.5 }, 780), { openAmount: 5189.5, status: "PARTIALLY_PAID" });
  assert.deepEqual(reopenReceivable({ amount: 780, openAmount: 0 }, 780), { openAmount: 780, status: "OPEN" });
});

test("the chosen title is paid in full or partially, never beyond its balance", () => {
  assert.deepEqual(settleReceivable({ openAmount: 780 }, 780), { openAmount: 0, status: "PAID" });
  assert.deepEqual(settleReceivable({ openAmount: 1000 }, 780), { openAmount: 220, status: "PARTIALLY_PAID" });
  assert.equal(settleReceivable({ openAmount: 500 }, 780), null);
});
