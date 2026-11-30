import assert from "node:assert/strict";
import test from "node:test";
import { distributeAnnual, planProgress, stressTest, validatePlanMonth, yearMonths } from "./annual-plan";

test("distributeAnnual soma a meta do ano e cresce mês a mês", () => {
  const months = distributeAnnual(1_200_000, 8);
  assert.equal(months.length, 12);
  assert.equal(months.reduce((s, m) => s + m, 0), 1_200_000);
  assert.ok(months[11]! > months[0]!);
  assert.deepEqual(distributeAnnual(120_000, 0), Array(12).fill(10_000));
  assert.throws(() => distributeAnnual(0, 5));
});

test("planProgress compara planejado e executado e prevê o ano", () => {
  const ym = yearMonths(2027);
  const months = ym.map((month, i) => ({ month, target: 100, executed: i < 3 ? 90 : null }));
  const p = planProgress(months, "2027-03");
  assert.equal(p.planYtd, 300);
  assert.equal(p.execYtd, 270);
  assert.equal(p.executionPercent, 90);
  assert.equal(p.forecast[5], 90);
  assert.equal(p.forecastYear, 1080);
  assert.equal(p.recoverPerMonth, 3.33);
});

test("stressTest calcula faturamento, kg e pedidos para o pró-labore", () => {
  const s = stressTest({ proLabore: 70_000, fixedCosts: 14_200, marginPercent: 49.6, pricePerKg: 88.64, ticket: 1048 });
  assert.equal(s.revenue, 169_758);
  assert.equal(s.kg, 1915);
  assert.equal(s.orders, 162);
  assert.equal(stressTest({ proLabore: 1, fixedCosts: 1, marginPercent: 0, pricePerKg: 1, ticket: 1 }).revenue, null);
});

test("validatePlanMonth aceita vírgula e limpa vazios", () => {
  assert.deepEqual(validatePlanMonth({ month: "2027-05", salesTarget: "82.000,50", volumeTargetKg: "", strategy: "  Dia das Mães  " }), {
    month: "2027-05", salesTarget: 82000.5, volumeTargetKg: null, strategy: "Dia das Mães",
  });
  assert.throws(() => validatePlanMonth({ month: "2027-13" }));
});
