import assert from "node:assert/strict";
import { test } from "node:test";
import { allocateGreenCost, computeRoastMonth, type RoastMachine } from "./roast-cost";

const roaster: RoastMachine = {
  code: "TOR-T",
  name: "Torrador de teste",
  purchaseValue: 120000,
  residualValue: 0,
  usefulLifeMonths: 120,
  maintenancePerMonth: 0,
  energyKwhPerHour: 2,
  energyRatePerKwh: 1,
  gasPerHour: 2,
  gasRatePerUnit: 9,
  otherPerHour: 0,
};

const batch = (id: string, orderId: string, greenKg: number, roastedKg: number) => ({
  id, orderId, orderCode: `OP-${orderId}`, product: "Café teste", day: "2026-01-10", greenKg, roastedKg,
});

test("custo fixo usa o volume de referência e a sobra vira ociosidade", () => {
  const batches = allocateGreenCost(
    [batch("b1", "o1", 10, 8.5), batch("b2", "o1", 10, 8.5)],
    new Map([["o1", { kg: 20, cost: 600 }]]),
  );
  const month = computeRoastMonth({ batches, machines: [roaster], referenceKg: 1000, minutesPerBatch: 15 });
  // depreciação 1.000/mês ÷ 1.000 kg = R$ 1/kg; 17 kg absorvem R$ 17; sobram R$ 983 de ociosidade
  assert.equal(month.fixed.monthly, 1000);
  assert.equal(month.perKg.fixed, 1);
  assert.equal(month.absorbedFixed, 17);
  assert.equal(month.idleCost, 983);
  // gás+energia R$ 20/h × 0,5 h = R$ 10
  assert.equal(month.utilitiesCost, 10);
  assert.equal(month.greenCost, 600);
  assert.equal(month.totalCost, 627);
  assert.equal(month.costPerKg, 36.8824);
  assert.equal(month.lossPercent, 15);
});

test("o custo do kg não pula quando o volume do mês muda", () => {
  const small = computeRoastMonth({
    batches: allocateGreenCost([batch("b1", "o1", 10, 8.5)], new Map([["o1", { kg: 10, cost: 300 }]])),
    machines: [roaster], referenceKg: 1000, minutesPerBatch: 15,
  });
  const big = computeRoastMonth({
    batches: allocateGreenCost(
      Array.from({ length: 40 }, (_, i) => batch(`b${i}`, "o1", 10, 8.5)),
      new Map([["o1", { kg: 400, cost: 12000 }]]),
    ),
    machines: [roaster], referenceKg: 1000, minutesPerBatch: 15,
  });
  assert.equal(small.perKg.fixed, big.perKg.fixed);
  assert.equal(small.costPerKg, big.costPerKg);
  assert.ok(small.idleCost > big.idleCost);
});

test("acima da referência divide pelo volume real e não sobra ociosidade", () => {
  const month = computeRoastMonth({
    batches: allocateGreenCost(
      Array.from({ length: 4 }, (_, i) => batch(`b${i}`, "o1", 10, 10)),
      new Map([["o1", { kg: 40, cost: 1000 }]]),
    ),
    machines: [roaster], referenceKg: 20, minutesPerBatch: 15,
  });
  assert.equal(month.idleCost, 0);
  assert.equal(month.absorbedFixed, 1000);
});

test("OP sem consumo de café verde fica marcada", () => {
  const batches = allocateGreenCost([batch("b1", "o2", 10, 8)], new Map());
  const month = computeRoastMonth({ batches, machines: [roaster], referenceKg: 100, minutesPerBatch: 15 });
  assert.equal(month.missingGreenBatches, 1);
  assert.equal(month.orders[0]!.missingGreen, true);
});

test("mês sem torra não divide por zero", () => {
  const month = computeRoastMonth({ batches: [], machines: [roaster], referenceKg: 1000, minutesPerBatch: 15 });
  assert.equal(month.costPerKg, 0);
  assert.equal(month.idleCost, 1000);
});
