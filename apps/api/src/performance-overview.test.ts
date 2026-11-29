import { test } from "node:test";
import assert from "node:assert/strict";
import { dailySeries, roastedCostPerKg, shipQueue, shortItem, weightedLoss } from "./performance-overview";

const now = new Date("2026-11-29T15:00:00Z");

test("shipQueue junta Mercado Livre e loja, tira entregues e cancelados, mais antigos primeiro", () => {
  const q = shipQueue(
    [
      { id: "a", number: "100", at: "2026-11-29T12:00:00Z", tags: ["paid", "not_delivered"], status: "paid", title: "Café Em Grãos Especial Bispo Caramelo Chocolate 500g", quantity: 2, gross: 10, city: "Cidade A" },
      { id: "b", number: "101", at: "2026-11-25T12:00:00Z", tags: ["paid", "delivered"], status: "paid", title: "x", quantity: 1, gross: 10, city: null },
      { id: "c", number: "102", at: "2026-11-26T12:00:00Z", tags: ["paid"], status: "cancelled", title: "x", quantity: 1, gross: 10, city: null },
      { id: "d", number: "103", at: "2026-11-24T15:00:00Z", tags: ["paid", "not_delivered"], status: "paid", title: "Café Moído 500g", quantity: 1, gross: 10, city: null },
    ],
    [
      { id: "w1", number: "WEB-1", at: "2026-11-26T15:00:00Z", status: "READY_TO_SHIP", item: "1× Singular", amount: 20, city: null },
      { id: "w2", number: "WEB-2", at: "2026-11-20T15:00:00Z", status: "DELIVERED", item: null, amount: 20, city: null },
    ],
    now,
  );
  assert.deepEqual(q.map((i) => [i.number, i.level, i.hours]), [["WEB-1", "late", 72], ["100", "today", 3], ["103", "check", 120]]);
  assert.equal(q[1]!.item, "2× Caramelo Chocolate");
  assert.equal(q[0]!.href, "/pedidos?pedido=w1");
});

test("shortItem limpa o título do anúncio", () => {
  assert.equal(shortItem("Café Moído Gourmet Bispo Intenso Encorpado 500g", 1), "1× Intenso Encorpado");
  assert.equal(shortItem("Café Em Grãos Bispo Coffees - Tangerina 500g", 3), "3× Tangerina");
});

test("perda ponderada e custo por kg torrado", () => {
  assert.equal(weightedLoss([{ green: 10, roasted: 8.5 }, { green: 30, roasted: 26.5 }]), 12.5);
  assert.equal(weightedLoss([]), null);
  assert.equal(roastedCostPerKg(25.5, 15), 30);
  assert.equal(roastedCostPerKg(null, 15), null);
});

test("dailySeries preenche os dias sem movimento", () => {
  assert.deepEqual(dailySeries([{ day: "2026-11-02", kg: 3 }, { day: "2026-11-02", kg: 2 }], "2026-11-01", "2026-11-03", (r) => r.kg).map((d) => d.value), [0, 5, 0]);
});
