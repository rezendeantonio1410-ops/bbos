import assert from "node:assert/strict";
import test from "node:test";
import { parseLotCount } from "./green-lot-count";

test("contagem vira ajuste com a diferença, aceitando vírgula", () => {
  assert.deepEqual(parseLotCount({ countedKg: "130", reason: "Contagem física" }, 46), { countedKg: 130, previousKg: 46, diffKg: 84, reason: "Contagem física" });
  assert.equal(parseLotCount({ countedKg: "12,5", reason: "Contagem física" }, 20).diffKg, -7.5);
  assert.equal(parseLotCount({ countedKg: 0, reason: "Lote acabou de fato" }, 3).diffKg, -3);
});

test("contagem recusa peso inválido, motivo curto e saldo igual", () => {
  assert.throws(() => parseLotCount({ countedKg: "", reason: "Contagem física" }, 10), /peso contado/);
  assert.throws(() => parseLotCount({ countedKg: -1, reason: "Contagem física" }, 10), /peso contado/);
  assert.throws(() => parseLotCount({ countedKg: "abc", reason: "Contagem física" }, 10), /peso contado/);
  assert.throws(() => parseLotCount({ countedKg: 20, reason: "ok" }, 10), /motivo/);
  assert.throws(() => parseLotCount({ countedKg: 10, reason: "Contagem física" }, 10), /já é esse peso/);
});
