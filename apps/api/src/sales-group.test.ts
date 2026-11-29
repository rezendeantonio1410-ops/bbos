import assert from "node:assert/strict";
import test from "node:test";
import { dailySalesGroups, groupSales, monthlySalesGroups, salesGroup } from "./sales-group";

test("Signa é o único B2B de parceiro; o resto se separa pelo tipo de cliente", () => {
  assert.equal(salesGroup({ partnerB2B: true, webStore: false, segment: "White Label" }), "Signa · parceira B2B");
  assert.equal(salesGroup({ partnerB2B: false, webStore: false, segment: "White Label" }), "White Label (Bispo)");
  assert.equal(salesGroup({ partnerB2B: false, webStore: false, segment: "Distribuidor" }), "Distribuidores");
  assert.equal(salesGroup({ partnerB2B: false, webStore: false, segment: "CAFETERIA" }), "Pontos de consumo");
  assert.equal(salesGroup({ partnerB2B: false, webStore: false, segment: "POSTO_CONVENIENCIA" }), "Pontos de consumo");
  assert.equal(salesGroup({ partnerB2B: false, webStore: false, segment: "Restaurante / Hotel" }), "Pontos de consumo");
  assert.equal(salesGroup({ partnerB2B: false, webStore: true, segment: "Cafeteria" }), "Loja online");
  assert.equal(salesGroup({ partnerB2B: false, webStore: false, marketplace: true, segment: null }), "Mercado Livre");
  assert.equal(salesGroup({ partnerB2B: false, webStore: false, segment: null }), "Outros / sem segmento");
});

test("soma por grupo e ordena pelo valor", () => {
  const g = groupSales([
    { partnerB2B: false, webStore: false, segment: "Cafeteria", revenue: 1368, orders: 3 },
    { partnerB2B: false, webStore: false, segment: "CAFETERIA", revenue: 360, orders: 1 },
    { partnerB2B: true, webStore: false, segment: "White Label", revenue: 9295, orders: 4 },
  ]);
  assert.deepEqual(g.map((x) => [x.name, x.revenue, x.orders]), [["Signa · parceira B2B", 9295, 4], ["Pontos de consumo", 1728, 4]]);
});

test("vendas por dia: soma por grupo dentro do mesmo dia, dias em ordem", () => {
  const days = dailySalesGroups([
    { day: "2026-11-27", partnerB2B: false, webStore: false, marketplace: true, segment: null, revenue: 100.5 },
    { day: "2026-11-27", partnerB2B: false, webStore: false, marketplace: true, segment: null, revenue: 50 },
    { day: "2026-11-27", partnerB2B: false, webStore: false, segment: "CAFETERIA", revenue: 300 },
    { day: "2026-11-20", partnerB2B: true, webStore: false, segment: "White Label", revenue: 1000 },
  ]);
  assert.deepEqual(days.map((d) => d.day), ["2026-11-20", "2026-11-27"]);
  assert.equal(days[0]?.groups["Signa · parceira B2B"], 1000);
  assert.equal(days[1]?.groups["Mercado Livre"], 150.5);
  assert.equal(days[1]?.groups["Pontos de consumo"], 300);
});

test("vendas por mês: só a partir do mês pedido e até hoje, com total e grupos", () => {
  const rows = [
    { day: "2026-08-30", partnerB2B: false, webStore: false, segment: "Distribuidor", revenue: 999, orders: 1 },
    { day: "2026-09-10", partnerB2B: false, webStore: false, segment: "Distribuidor", revenue: 100, orders: 1 },
    { day: "2026-10-05", partnerB2B: false, webStore: false, marketplace: true, segment: null, revenue: 50, orders: 2 },
    { day: "2026-10-06", partnerB2B: true, webStore: false, segment: "White Label", revenue: 200, orders: 1 },
    { day: "2026-11-29", partnerB2B: false, webStore: false, segment: "Cafeteria", revenue: 70, orders: 1 },
  ];
  const months = monthlySalesGroups(rows, "2026-09", "2026-11-28");
  assert.deepEqual(months.map((m) => [m.key, m.total]), [["2026-09", 100], ["2026-10", 250]]);
  assert.equal(months[1]?.groups[0]?.name, "Signa · parceira B2B");
});
