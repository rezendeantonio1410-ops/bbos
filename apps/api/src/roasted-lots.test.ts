import assert from "node:assert/strict";
import test from "node:test";
import { buildRoastedLots, type RoastedLotRow } from "./roasted-lots";

const lot = (over: Partial<RoastedLotRow>): RoastedLotRow => ({
  opId: "op1", opCode: "OP-1", coffeeName: "Essencial", purpose: "FILTRO", lineName: "Gourmet", lineCode: "GOURMET", lineSortOrder: 2,
  producedAt: "2026-12-05T22:14:00.000Z", producedKg: 13, availableKg: 0, reservedKg: 0, ...over,
});

test("soma os lotes da mesma torra: usado, reservado e livre", () => {
  const { lots, lines, totals } = buildRoastedLots(
    [lot({ producedKg: 13, availableKg: 0 }), lot({ producedKg: 13, availableKg: 12, reservedKg: 2 }), lot({ producedKg: 12.75, availableKg: 0 })],
    [{ opId: "op1", orderId: "so1", orderCode: "P-9", customerName: "Cliente Teste", kg: 2 }],
    [],
  );
  assert.equal(lots.length, 1);
  assert.equal(lots[0]!.producedKg, 38.75);
  assert.equal(lots[0]!.usedKg, 26.75);
  assert.equal(lots[0]!.reservedKg, 2);
  assert.equal(lots[0]!.freeKg, 10);
  assert.equal(lots[0]!.status, "FREE");
  assert.deepEqual(lots[0]!.reservations, [{ orderId: "so1", orderCode: "P-9", customerName: "Cliente Teste", kg: 2 }]);
  assert.deepEqual(lines, [{ lineCode: "GOURMET", lineName: "Gourmet", physicalKg: 12, reservedKg: 2, freeKg: 10, lots: 1 }]);
  assert.equal(totals.lotsWithBalance, 1);
});

test("torra toda usada fica esgotada; toda reservada fica reservada", () => {
  const { lots } = buildRoastedLots(
    [lot({ opId: "a", opCode: "OP-A", availableKg: 0 }), lot({ opId: "b", opCode: "OP-B", availableKg: 5.25, reservedKg: 5.25 })],
    [],
    [],
  );
  assert.equal(lots.find((item) => item.code === "OP-A")!.status, "USED_UP");
  assert.equal(lots.find((item) => item.code === "OP-B")!.status, "RESERVED");
});

test("histórico junta as entradas da torra e as saídas de cada pedido", () => {
  const { lots } = buildRoastedLots(
    [lot({ producedKg: 27, availableKg: 0 })],
    [],
    [
      { opId: "op1", type: "PACK_OUT", kg: 3, occurredAt: "2026-12-05T22:16:47Z", orderId: "so2", orderCode: "P-6", reason: null },
      { opId: "op1", type: "PACK_OUT", kg: 1, occurredAt: "2026-12-05T22:14:50Z", orderId: "so3", orderCode: "B-1", reason: null },
      { opId: "op1", type: "ROAST_IN", kg: 13, occurredAt: "2026-12-05T22:14:45Z", orderId: null, orderCode: null, reason: null },
      { opId: "op1", type: "ROAST_IN", kg: 14, occurredAt: "2026-12-05T22:15:03Z", orderId: null, orderCode: null, reason: null },
      { opId: "op1", type: "PACK_OUT", kg: 13, occurredAt: "2026-12-05T22:16:11Z", orderId: "so1", orderCode: "P-5", reason: null },
      { opId: "op1", type: "PACK_OUT", kg: 10, occurredAt: "2026-12-05T22:16:11Z", orderId: "so1", orderCode: "P-5", reason: null },
    ],
  );
  assert.deepEqual(
    lots[0]!.history.map((entry) => [entry.kind, entry.kg, entry.orderCode]),
    [["ROAST_IN", 27, null], ["USED", 1, "B-1"], ["USED", 23, "P-5"], ["USED", 3, "P-6"]],
  );
});
