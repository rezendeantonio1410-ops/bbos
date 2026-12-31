import assert from "node:assert/strict";
import test from "node:test";
import { bcgMatrix, bcgOpportunity, crossSell, findOpportunities, hickOpportunity, marginMix, overdueCustomers, paretoCustomers, secondOrder, shrinkingCustomers, territory, type CustomerProduct, type OpportunityCustomer, type ProductStat } from "./sales-opportunities";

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

test("território: prospect perto de cliente ativo, ordenado pela etapa", () => {
  const anchor = customer("a", { lastOrder: "2026-06-20", lat: -23.31, lng: -51.16 });
  const result = territory([anchor], [
    { id: "p1", name: "Prospect Longe", city: "Cidade", segment: null, stage: "DEGUSTACAO", phone: null, lat: -23.5, lng: -51.5 },
    { id: "p2", name: "Prospect Frio", city: "Cidade", segment: "Padaria", stage: "NAO_CONTATADO", phone: null, lat: -23.312, lng: -51.162 },
    { id: "p3", name: "Prospect Quente", city: "Cidade", segment: "Café", stage: "DEGUSTACAO", phone: null, lat: -23.315, lng: -51.165 },
  ], today)!;
  assert.deepEqual(result.items.map((i) => i.customerId), ["p3", "p2"]);
  assert.equal(result.items[0]!.href, "/prospeccao?id=p3");
  assert.ok(result.items[0]!.value > result.items[1]!.value);
});

test("BCG e Hick: estrela com 3+ clientes vai para quem não compra; trio pela recompra", () => {
  const stats: ProductStat[] = [
    { product: "Café Estrela", revenue90: 5000, revenuePrev90: 2000, buyers: 4, repeatBuyers: 3 },
    { product: "Café Vaca", revenue90: 4000, revenuePrev90: 5000, buyers: 5, repeatBuyers: 4 },
    { product: "Café Novo", revenue90: 500, revenuePrev90: 0, buyers: 3, repeatBuyers: 1 },
    { product: "Café Abacaxi", revenue90: 300, revenuePrev90: 900, buyers: 3, repeatBuyers: 0 },
  ];
  const matrix = bcgMatrix(stats);
  assert.equal(matrix.find((p) => p.name === "Café Estrela")!.quadrant, "estrela");
  assert.equal(matrix.find((p) => p.name === "Café Vaca")!.quadrant, "vaca");
  assert.equal(matrix.find((p) => p.name === "Café Novo")!.quadrant, "interrogacao");
  assert.equal(matrix.find((p) => p.name === "Café Abacaxi")!.quadrant, "abacaxi");
  const customers = [customer("a", { lastOrder: "2026-06-20" }), customer("b", { lastOrder: "2026-06-20" })];
  const products: CustomerProduct[] = [{ customerId: "a", product: "Café Estrela", orders: 2, revenue: 400, lastOrder: today }];
  const bcg = bcgOpportunity(customers, products, stats, today)!;
  assert.deepEqual(bcg.items.map((i) => i.customerId), ["b"]);
  const hick = hickOpportunity(customers, stats, today, 34)!;
  assert.equal(hick.title, "Ofereça 3 cafés, não 34");
  assert.equal(hick.products![0]!.name, "Café Vaca");
});

test("afinidade ignora white label (offerable=false)", () => {
  const rows: CustomerProduct[] = [];
  for (const id of ["1", "2", "3", "4"]) {
    rows.push({ customerId: id, product: "Café X", orders: 2, revenue: 400, lastOrder: today });
    if (id !== "4") rows.push({ customerId: id, product: "Marca do Cliente", orders: 2, revenue: 300, lastOrder: today, offerable: false });
  }
  assert.equal(crossSell(["1", "2", "3", "4"].map((id) => customer(id, {})), rows), null);
});

test("trio de entrada puxa a maior margem e a troca por mais margem calcula o lucro a mais", () => {
  const stats: ProductStat[] = [
    { product: "Café Recompra", revenue90: 5000, revenuePrev90: 4000, buyers: 6, repeatBuyers: 5 },
    { product: "Café Margem", revenue90: 2000, revenuePrev90: 1000, buyers: 4, repeatBuyers: 2 },
    { product: "Café Médio", revenue90: 3000, revenuePrev90: 2000, buyers: 5, repeatBuyers: 2 },
  ];
  const margins = { "Café Recompra": 40, "Café Margem": 65, "Café Médio": 55 };
  const customers = [customer("a", { lastOrder: "2026-06-20", orders: 4 })];
  const hick = hickOpportunity(customers, stats, today, 34, margins)!;
  assert.deepEqual(hick.products!.map((p) => p.name), ["Café Margem", "Café Médio", "Café Recompra"]);
  const products: CustomerProduct[] = [{ customerId: "a", product: "Café Recompra", orders: 2, revenue: 1000, lastOrder: today }];
  const mix = marginMix(customers, products, stats, today, margins)!;
  assert.equal(mix.items.length, 1);
  assert.equal(mix.items[0]!.value, 125); // R$ 500 por pedido × (65% − 40%)
  assert.match(mix.items[0]!.suggestion, /Café Margem/);
});
