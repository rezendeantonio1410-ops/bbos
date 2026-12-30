import assert from "node:assert/strict";
import test from "node:test";
import { crossSell, findOpportunities, overdueCustomers, paretoCustomers, secondOrder, shrinkingCustomers, type CustomerProduct, type OpportunityCustomer } from "./sales-opportunities";

const today = "2026-06-30";
const customer = (id: string, over: Partial<OpportunityCustomer>): OpportunityCustomer => ({
  customerId: id, name: `Cliente ${id}`, city: "Cidade Exemplo", phone: null, ownerKey: "direct",
  orders: 1, firstOrder: "2026-06-01", lastOrder: "2026-06-01", revenue: 500, revenueYear: 500, lastTotals: [500], ...over,
});

test("ciclo de recompra: atrasado só quando passa de 1,5× o ritmo e não está perdido", () => {
  const list = [
    customer("a", { orders: 5, firstOrder: "2026-03-01", lastOrder: "2026-05-01", lastTotals: [600, 600, 600] }), // ritmo 15 dias, 60 parado
    customer("b", { orders: 5, firstOrder: "2026-03-01", lastOrder: "2026-06-25", lastTotals: [400] }), // em dia
    customer("c", { orders: 3, firstOrder: "2025-06-01", lastOrder: "2025-09-01", lastTotals: [900] }), // perdido (>150)
  ];
  const products: CustomerProduct[] = [{ customerId: "a", product: "Café Exemplo", orders: 5, revenue: 3000, lastOrder: "2026-05-01" }];
  const result = overdueCustomers(list, products, today)!;
  assert.deepEqual(result.items.map((i) => i.customerId), ["a"]);
  assert.equal(result.value, 600);
  assert.match(result.items[0]!.suggestion, /Café Exemplo/);
});

test("2º pedido: 1 compra entre 20 e 150 dias, valor = 1/3", () => {
  const list = [customer("a", { lastOrder: "2026-05-01", lastTotals: [900] }), customer("b", { lastOrder: "2026-06-25" })];
  const result = secondOrder(list, [], today)!;
  assert.equal(result.items.length, 1);
  assert.equal(result.value, 300);
});

test("afinidade: oferece Y para quem compra X e ainda não leva Y", () => {
  const rows: CustomerProduct[] = [];
  for (const id of ["1", "2", "3", "4"]) {
    rows.push({ customerId: id, product: "Café X", orders: 2, revenue: 400, lastOrder: today });
    if (id !== "4") rows.push({ customerId: id, product: "Café Y", orders: 2, revenue: 300, lastOrder: today });
  }
  const list = ["1", "2", "3", "4"].map((id) => customer(id, {}));
  const result = crossSell(list, rows)!;
  assert.deepEqual(result.items.map((i) => i.customerId), ["4"]);
  assert.match(result.items[0]!.suggestion, /Café Y/);
  assert.ok(result.items[0]!.value > 0);
});

test("ticket caindo e Pareto", () => {
  const shrinking = shrinkingCustomers([customer("a", { orders: 5, lastOrder: "2026-06-20", lastTotals: [200, 200, 800, 800] })], today)!;
  assert.equal(shrinking.items[0]!.value, 600);
  const pareto = paretoCustomers([
    customer("a", { revenueYear: 8000 }), customer("b", { revenueYear: 1000 }), customer("c", { revenueYear: 1000 }),
  ], today);
  assert.equal(pareto.topCount, 1);
  assert.equal(Math.round(pareto.biggestShare * 100), 80);
});

test("filtro por vendedor mostra só a carteira dele", () => {
  const customers = [
    customer("a", { ownerKey: "v1", lastOrder: "2026-05-01" }),
    customer("b", { ownerKey: "v2", lastOrder: "2026-05-01" }),
  ];
  const all = findOpportunities({ customers, products: [], today });
  const mine = findOpportunities({ customers, products: [], today }, "v1");
  assert.equal(all.totals.customers, 2);
  assert.equal(mine.totals.customers, 1);
  assert.ok(mine.opportunities.every((o) => o.items.every((i) => i.ownerKey === "v1")));
});
