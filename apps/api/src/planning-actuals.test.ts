import assert from "node:assert/strict";
import test from "node:test";
import { applyActuals, computePlan, sanitizeAssumptions } from "@bbos/shared";

const plan = computePlan(sanitizeAssumptions({ revenueMode: "revenue", annualRevenue: 120000, contributionMarginPercent: 50, expenses: [{ id: "a", label: "Aluguel", monthly: 2000 }], marketingMonthly: 500 }));
const months = (rows: Array<[number, number, number, number]>) => rows.map(([month, revenue, expenses, marketing]) => ({ month, revenue, expenses, marketing }));

test("ano corrente: antes do sistema fica sem dados, meses fechados usam o real e o mês corrente o maior", () => {
  const r = applyActuals(plan, { firstDataMonth: 9, currentMonth: 12, months: months([[9, 3000, 0, 0], [10, 8000, 2500, 0], [11, 30000, 2000, 4000], [12, 4000, 0, 0]]) });
  assert.deepEqual(r.statuses, ["nodata", "nodata", "nodata", "nodata", "nodata", "nodata", "nodata", "nodata", "actual", "actual", "actual", "current"]);
  assert.equal(r.months[0]!.revenue, 0);
  assert.equal(r.months[0]!.expenses, 0);
  assert.equal(r.months[8]!.revenue, 3000);
  assert.equal(r.months[9]!.expenses, 2500);
  assert.equal(r.months[10]!.marketing, 4000);
  assert.equal(r.months[11]!.revenue, 10000);
  assert.equal(r.totals.revenue, 51000);
  assert.equal(r.totals.result, 51000 * 0.5 - 2000 - 2500 - 2000 - 2000 - 500 * 3 - 4000);
});

test("ano futuro não muda a projeção", () => {
  const r = applyActuals(plan, { firstDataMonth: 0, currentMonth: 0, months: [] });
  assert.equal(r.totals.revenue, plan.totals.revenue);
  assert.ok(r.statuses.every((s) => s === "plan"));
});
