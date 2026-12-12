import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { autoPackKey, autoPackStep, type AutoPackInput } from "./order-auto-pack";

const base: AutoPackInput = {
  quantity: 15,
  reservedUnits: 0,
  onHand: 0,
  reservedQuantity: 0,
  packageWeightG: 500,
  bulk: { packageQuantity: 15, requestedKg: 7.5, status: "RESERVED" },
  packedPackages: 0,
  packedKg: 0,
};

test("primeira embalagem: embala tudo e reserva tudo", () => {
  const step = autoPackStep(base);
  assert.deepEqual(step, { topUpPackages: 0, topUpKg: 0, packagesToCreate: 15, kgToCreate: 7.5, reserveIncrement: 15 });
  assert.equal(autoPackKey("i1", 0, 15), "SALES_ORDER_AUTO_PACK:i1");
});

test("pacotes embalados foram para outro pedido: amplia a reserva só no que falta", () => {
  // 15 embalados, 4 entregues a outro pedido: sobram 11 livres.
  const step = autoPackStep({
    ...base,
    onHand: 15,
    reservedQuantity: 4,
    bulk: { packageQuantity: 15, requestedKg: 7.5, status: "CONSUMED" },
    packedPackages: 15,
    packedKg: 7.5,
  });
  assert.equal(step.topUpPackages, 4);
  assert.equal(step.topUpKg, 2);
  assert.equal(step.packagesToCreate, 0);
});

test("depois de ampliar: embala só os 4 pacotes e reserva os 15", () => {
  const step = autoPackStep({
    ...base,
    onHand: 15,
    reservedQuantity: 4,
    bulk: { packageQuantity: 19, requestedKg: 9.5, status: "RESERVED" },
    packedPackages: 15,
    packedKg: 7.5,
  });
  assert.deepEqual(step, { topUpPackages: 0, topUpKg: 0, packagesToCreate: 4, kgToCreate: 2, reserveIncrement: 15 });
  assert.equal(autoPackKey("i1", 15, 19), "SALES_ORDER_AUTO_PACK:i1:19");
});

test("sem reserva de café torrado ou com reserva solta: não amplia", () => {
  assert.equal(autoPackStep({ ...base, bulk: null }).topUpPackages, 0);
  assert.equal(autoPackStep({ ...base, bulk: { packageQuantity: 15, requestedKg: 7.5, status: "RELEASED" } }).topUpPackages, 0);
});

test("estoque livre já cobre o item: nada a embalar", () => {
  const step = autoPackStep({ ...base, onHand: 20, bulk: { packageQuantity: 15, requestedKg: 7.5, status: "CONSUMED" }, packedPackages: 15, packedKg: 7.5 });
  assert.equal(step.topUpPackages, 0);
  assert.equal(step.packagesToCreate, 0);
  assert.equal(step.reserveIncrement, 15);
});

test("a reserva de pacotes nasce antes da entrada no estoque, no mesmo comando", () => {
  const source = readFileSync(join(__dirname, "sales-orders.service.ts"), "utf8");
  const start = source.indexOf("A reserva nasce antes de os pacotes entrarem no estoque");
  assert.ok(start > 0);
  const block = source.slice(start, source.indexOf("finishedGoodsMovement.create", start));
  assert.match(block, /inventoryReservation\.(update|upsert)/);
  assert.match(block, /quantityOnHand: \{ increment: step\.packagesToCreate \},\s*reservedQuantity: \{ increment: step\.reserveIncrement \}/);
});
