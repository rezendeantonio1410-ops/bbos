import test from "node:test";
import assert from "node:assert/strict";
import { computePlan, normalizeWeights, personCost, seasonalityFromHistory } from "../dist/planning-engine.js";

const base = {
  revenueMode: "revenue",
  annualRevenue: 1_200_000,
  desiredMonthlyProfit: 0,
  contributionMarginPercent: 50,
  proLaboreMonthly: 10_000,
  people: [],
  expenses: [{ id: "a", label: "Aluguel", monthly: 5_000 }],
  marketingMonthly: 0,
  marketingPercentOfRevenue: 0,
  seasonality: Array(12).fill(100),
  lines: [{ key: "G", label: "Gourmet", sharePercent: 100, pricePerKg: 100, marginPercent: 50 }],
  channels: [],
  scenarioRevenueFactor: 1,
  scenarioMarginDelta: 0,
};

test("receita digitada: DRE mensal fecha com margem menos custos", () => {
  const r = computePlan(base);
  assert.equal(r.totals.revenue, 1_200_000);
  assert.equal(r.months[0].revenue, 100_000);
  assert.equal(r.months[0].contribution, 50_000);
  assert.equal(r.months[0].result, 50_000 - 10_000 - 5_000);
  assert.equal(r.months[0].kg, 1000);
  assert.equal(r.breakEvenMonthly, 30_000);
});

test("modo resultado: calcula a receita que entrega o lucro desejado", () => {
  const r = computePlan({ ...base, revenueMode: "profit", desiredMonthlyProfit: 5_000 });
  // (10k + 5k + 5k) × 12 / 50% = 480k
  assert.equal(r.totals.revenue, 480_000);
  assert.ok(Math.abs(r.totals.result - 60_000) < 1);
});

test("pessoa entra no mês de início e paga encargos", () => {
  const p = { id: "p", name: "Ana", role: "Torra", monthlySalary: 3_000, chargesPercent: 70, startMonth: 4 };
  assert.equal(personCost(p, 3), 0);
  assert.equal(personCost(p, 4), 5_100);
  const r = computePlan({ ...base, people: [p] });
  assert.equal(r.months[2].people, 0);
  assert.equal(r.months[3].people, 5_100);
  assert.equal(r.totals.people, 5_100 * 9);
});

test("sazonalidade e canais com pesos próprios distribuem a receita", () => {
  const seasonality = [80, 85, 95, 100, 115, 100, 100, 100, 100, 105, 120, 100];
  const r = computePlan({ ...base, seasonality, channels: [
    { key: "EQ", label: "Equipe", sharePercent: 70 },
    { key: "ML", label: "Mercado Livre", sharePercent: 30, weights: [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 300, 300] },
  ] });
  assert.ok(Math.abs(r.totals.revenue - 1_200_000) < 1);
  assert.ok(r.months[10].byChannel.ML > r.months[0].byChannel.ML * 5);
  assert.ok(r.months[4].byChannel.EQ > r.months[0].byChannel.EQ);
});

test("cenário otimista aumenta receita e margem; avisos de somas erradas", () => {
  const r = computePlan({ ...base, scenarioRevenueFactor: 1.1, scenarioMarginDelta: 2, lines: [{ key: "G", label: "G", sharePercent: 90, pricePerKg: 100, marginPercent: 50 }] });
  assert.equal(r.totals.revenue, 1_320_000);
  assert.equal(r.marginPercent, 52);
  assert.ok(r.warnings.some((w) => /linhas somam 90%/.test(w)));
});

test("pesos e sazonalidade do histórico", () => {
  const w = normalizeWeights([50, 150, ...Array(10).fill(100)]);
  assert.ok(Math.abs(w.reduce((t, v) => t + v, 0) - 12) < 1e-9);
  assert.deepEqual(seasonalityFromHistory([100, 200, 300, null]), [50, 100, 150, 100, 100, 100, 100, 100, 100, 100, 100, 100]);
  assert.deepEqual(seasonalityFromHistory([100]), Array(12).fill(100));
});

import { sanitizeAssumptions } from "../dist/planning-engine.js";
test("premissas da tela são limpas e limitadas", () => {
  const a = sanitizeAssumptions({ revenueMode: "x", annualRevenue: "-5", contributionMarginPercent: 300, people: [{ name: "  Ana ", monthlySalary: "3000", startMonth: 15 }], seasonality: [1, 2], channels: [{ label: "ML", sharePercent: 30, weights: Array(12).fill(50) }] });
  assert.equal(a.revenueMode, "revenue");
  assert.equal(a.annualRevenue, 0);
  assert.equal(a.contributionMarginPercent, 95);
  assert.equal(a.people[0].name, "Ana");
  assert.equal(a.people[0].startMonth, 12);
  assert.equal(a.people[0].chargesPercent, 70);
  assert.equal(a.seasonality.length, 12);
  assert.equal(a.channels[0].weights.length, 12);
});


test("confirmação explícita de folha zero é preservada sem ocultar salários cadastrados", () => {
  assert.equal(sanitizeAssumptions(base).payrollConfirmedZero, false);
  assert.equal(sanitizeAssumptions({ ...base, payrollConfirmedZero: "true" }).payrollConfirmedZero, false);
  const zero = sanitizeAssumptions({ ...base, payrollConfirmedZero: true });
  assert.equal(zero.payrollConfirmedZero, true);
  assert.equal(computePlan(zero).totals.people, 0);
  const staffed = sanitizeAssumptions({ ...base, payrollConfirmedZero: true, people: [{ id: "p", name: "Equipe", monthlySalary: 1000, chargesPercent: 0, startMonth: 1 }] });
  assert.equal(computePlan(staffed).totals.people, 12000);
});
