import assert from "node:assert/strict";
import test from "node:test";
import { planningFiscalBasis } from "./planning-fiscal-basis";

const row = (amount: number, status = "AUTHORIZED", classification = "SALE", issueDay: unknown = "2026-08-28") => ({ amount, status, classification, issueDay });
test("fiscal revenue replaces matched orders, excluding pending, cancellations and reexpeditions", () => {
  const b = planningFiscalBasis([row(5380), row(308), row(60.79, "PENDING"), row(100, "CANCELLED"), row(164, "AUTHORIZED", "REEXPEDITION")], 2026, [{ month: "2026-08", executedRevenue: 5380 }], []);
  assert.equal(b.confirmedRevenue, 5688);
  assert.equal(b.monthly[7]!.confirmed, 5688);
  assert.equal(b.monthly[7]!.difference, 308);
  assert.equal(b.authorizedSales, 2);
  assert.equal(b.firstDataMonth, 8);
  assert.equal(b.pendingAmount, 60.79);
});
test("date-only fiscal issue day never moves to the preceding month", () => {
  const b = planningFiscalBasis([row(150, "AUTHORIZED", "SALE", new Date("2026-12-01T00:00:00Z"))], 2026, [], [10]);
  assert.equal(b.monthly[11]!.confirmed, 150);
  assert.equal(b.firstDataMonth, 10);
});
test("no import is distinguishable from imported year with no authorized revenue", () => {
  assert.equal(planningFiscalBasis([], 2027, [], []).available, false);
  const b = planningFiscalBasis([row(150, "PENDING")], 2026, [], []);
  assert.equal(b.available, true);
  assert.equal(b.confirmedRevenue, 0);
  assert.equal(b.firstDataMonth, 13);
});
