import assert from "node:assert/strict";
import test from "node:test";
import { itemLabel, marketplaceOrderList, marketplaceShipState, monthMargin, monthCostTotals, fullMonthMargin, orderShipState, salesOfTheDay, payerDelays, repurchaseHealth, snoozeUntil, validateGoalUpdate, titleKg, validateTaskKey } from "./command-center-insights";

const now = new Date("2026-11-27T12:00:00Z");
const d = (iso: string) => new Date(`${iso}T12:00:00Z`);

test("recompra: aponta quem passou bem do ritmo habitual", () => {
  const result = repurchaseHealth([
    // a cada ~20 dias, último há 37 dias → atrasado
    { customerId: "a", name: "Café Exemplo", orderedAt: [d("2026-09-01"), d("2026-09-21"), d("2026-10-11"), d("2026-10-21")] },
    // a cada ~30 dias, último há 10 dias → em dia
    { customerId: "b", name: "Padaria Teste", orderedAt: [d("2026-08-17"), d("2026-09-17"), d("2026-10-17"), d("2026-11-17")] },
    // só 2 pedidos → não é recorrente
    { customerId: "c", name: "Novo", orderedAt: [d("2026-06-01"), d("2026-07-01")] },
    // sumiu há mais de 180 dias → fora
    { customerId: "e", name: "Antigo", orderedAt: [d("2025-12-01"), d("2026-01-01"), d("2026-02-01")] },
  ], now);
  assert.equal(result.recurring, 3);
  assert.deepEqual(result.lapsed.map((c) => c.name), ["Café Exemplo"]);
  assert.equal(result.lapsed[0]!.daysSince, 37);
  assert.equal(result.onTimeRate, 67);
});

test("recompra: pedidos no mesmo dia contam uma vez", () => {
  const result = repurchaseHealth([{ customerId: "a", name: "X", orderedAt: [d("2026-11-01"), d("2026-11-01"), d("2026-11-10")] }], now);
  assert.equal(result.recurring, 0);
});

test("atraso médio só para quem tem 2+ títulos e atrasa 3+ dias", () => {
  const rows = [
    { customerId: "a", name: "Hospital Exemplo", dueDate: d("2026-10-01"), paymentDate: d("2026-10-08") },
    { customerId: "a", name: "Hospital Exemplo", dueDate: d("2026-11-01"), paymentDate: d("2026-11-06") },
    { customerId: "b", name: "Pontual", dueDate: d("2026-10-01"), paymentDate: d("2026-09-30") },
    { customerId: "b", name: "Pontual", dueDate: d("2026-11-01"), paymentDate: d("2026-11-01") },
    { customerId: "c", name: "Uma vez", dueDate: d("2026-10-01"), paymentDate: d("2026-10-20") },
  ];
  assert.deepEqual(payerDelays(rows), [{ customerId: "a", name: "Hospital Exemplo", avgDelayDays: 6, paidCount: 2 }]);
});

test("adiar: amanhã 6h, 7 dias ou 30 dias quando feito", () => {
  assert.equal(snoozeUntil("TOMORROW", now).toISOString(), "2026-11-28T09:00:00.000Z");
  assert.equal(snoozeUntil("WEEK", now).toISOString(), "2026-12-04T12:00:00.000Z");
  assert.equal(snoozeUntil("DONE", now).toISOString(), "2026-12-27T12:00:00.000Z");
  assert.throws(() => snoozeUntil("NUNCA", now), /inválida/);
  assert.throws(() => validateTaskKey(""), /inválida/);
});

test("meta do mês aceita formato brasileiro e remove com zero", () => {
  assert.deepEqual(validateGoalUpdate({ month: "2026-12", salesTarget: "30.000,50" }), { month: "2026-12", salesTarget: 30000.5, volumeTargetKg: undefined });
  assert.deepEqual(validateGoalUpdate({ month: "2026-12", salesTarget: 0 }), { month: "2026-12", salesTarget: null, volumeTargetKg: undefined });
  assert.deepEqual(validateGoalUpdate({ month: "2026-12", volumeTargetKg: "450,5" }), { month: "2026-12", salesTarget: undefined, volumeTargetKg: 450.5 });
  assert.deepEqual(validateGoalUpdate({ month: "2026-12", volumeTargetKg: "" }), { month: "2026-12", salesTarget: undefined, volumeTargetKg: null });
  assert.throws(() => validateGoalUpdate({ month: "2026-13", salesTarget: 1 }), /Mês/);
  assert.throws(() => validateGoalUpdate({ month: "2026-12", salesTarget: "abc" }), /meta/);
  assert.throws(() => validateGoalUpdate({ month: "2026-12", volumeTargetKg: -3 }), /kg/);
});

test("margem usa só itens com custo e informa a cobertura", () => {
  assert.deepEqual(monthMargin({ revenue: 20000, costedRevenue: 16000, cost: 10400 }), {
    revenue: 20000, marginPercent: 35, marginAmount: 7000, coveragePercent: 80,
  });
  assert.equal(monthMargin({ revenue: 1000, costedRevenue: 0, cost: 0 }).marginPercent, null);
});

test("vendas do dia somam BBOS e marketplace, por canal e mais recentes primeiro", () => {
  const day = salesOfTheDay(
    [{ id: "1", code: "B-1", at: "2026-11-27T13:00:00Z", amount: 288, customer: "Cafeteria Exemplo", channel: "Consumidor final", marketplace: false }],
    [
      { id: "mp-1", code: "200001", at: "2026-11-27T11:11:00Z", amount: 89.9, customer: null, channel: "Mercado Livre", marketplace: true },
      { id: "mp-2", code: "200002", at: "2026-11-27T14:30:00Z", amount: 59.9, customer: null, channel: "Mercado Livre", marketplace: true },
    ],
  );
  assert.equal(day.total, 437.8);
  assert.equal(day.orders, 3);
  assert.deepEqual(day.byChannel.map((c) => [c.channel, c.orders]), [["Consumidor final", 1], ["Mercado Livre", 2]]);
  assert.deepEqual(day.feed.map((s) => s.code), ["200002", "B-1", "200001"]);
});

test("lista do marketplace: itens, situação e totais sem cancelados", () => {
  const base = { externalStatus: "paid", orderedAt: "2026-11-27T17:32:00Z", fee: 10, freight: 0, importStatus: "RECEIVED", salesOrderId: null, channel: "Mercado Livre", platform: "MERCADO_LIVRE", city: "Cidade Exemplo", state: "SP" };
  const list = marketplaceOrderList([
    { ...base, id: "1", externalOrderId: "2001", gross: 77, items: [{ item: { title: "Café Exemplo 250 g", seller_sku: "C-250" }, quantity: 2, unit_price: 38.5 }] },
    { ...base, id: "2", externalOrderId: "2002", gross: 50, externalStatus: "cancelled", items: [] },
    { ...base, id: "3", externalOrderId: "2003", gross: 84, salesOrderId: "so-1", city: null, items: null },
  ]);
  assert.deepEqual(list.orders.map((o) => o.status), ["TO_IMPORT", "CANCELLED", "IMPORTED"]);
  assert.equal(list.orders[0]!.destination, "Cidade Exemplo/SP");
  assert.equal(list.orders[2]!.destination, null);
  assert.deepEqual(list.totals, { orders: 2, cancelled: 1, gross: 161, fees: 20, net: 141, averageTicket: 80.5, units: 2 });
});

test("vendas de hoje: produto resumido e situação do envio", () => {
  assert.equal(itemLabel([{ name: "Café Em Grãos Especial Bispo Caramelo Chocolate 500g", quantity: 2 }]), "2× Caramelo Chocolate");
  assert.equal(itemLabel([{ name: "Café Moído Especial Bispo Singular Frutado 500g", quantity: 1 }, { name: "Outro", quantity: 1 }]), "1× Singular Frutado e mais 1");
  assert.equal(itemLabel([{ name: "Espresso Clássico 1 kg", quantity: 3 }]), "3× Espresso Clássico");
  assert.equal(itemLabel([]), null);
  assert.equal(orderShipState("READY_TO_SHIP"), "TO_SHIP");
  assert.equal(orderShipState("SHIPPED"), "SHIPPED");
  assert.equal(orderShipState("DELIVERED"), "DELIVERED");
  assert.equal(marketplaceShipState(["paid", "not_delivered"]), "TO_SHIP");
  assert.equal(marketplaceShipState(["paid", "delivered"]), "DELIVERED");
  assert.equal(marketplaceShipState(null), "TO_SHIP");
});

test("titleKg lê o peso do título do anúncio", () => {
  assert.equal(titleKg("Café Especial Torrado em Grãos 500g", 2), 1);
  assert.equal(titleKg("Café Moído 1kg"), 1);
  assert.equal(titleKg("Kit 3 pacotes Café 250g"), 0.75);
  assert.equal(titleKg("Café 2 x 250 g"), 0.5);
  assert.equal(titleKg("Caneca de cerâmica"), 0);
});

test("monthCostTotals usa o custo do café torrado + embalagem e ignora item sem custo", () => {
  const costs = new Map([["cafe-a", { costPerRoastedKg: 40 }], ["cafe-b", { costPerRoastedKg: null }]]);
  const totals = monthCostTotals(
    [
      { coffeeId: "cafe-a", kg: 2, units: 4, revenue: 200 },
      { coffeeId: "cafe-b", kg: 1, units: 2, revenue: 100 },
      { coffeeId: null, kg: 0, units: 1, revenue: 50 },
    ],
    costs,
    1.5,
  );
  assert.deepEqual(totals, { revenue: 350, costedRevenue: 200, cost: 2 * 40 + 4 * 1.5, coffee: 80, packaging: 6, kg: 3 });
  const margin = monthMargin(totals);
  assert.equal(margin.coveragePercent, 57);
  assert.equal(margin.marginPercent, 57);
});

test("fullMonthMargin soma todos os custos variáveis, com 5% de imposto só sobre CNPJ", () => {
  const m = fullMonthMargin({ revenue: 1000, coffee: 300, packaging: 50, roastEnergy: 10, freight: 20, marketplaceFee: 40, commission: 5, cnpjRevenue: 600 });
  assert.equal(m.parts.find((p) => p.key === "tax")!.amount, 30);
  assert.equal(m.cost, 455);
  assert.equal(m.contribution, 545);
  assert.equal(m.percent, 54.5);
  assert.deepEqual(m.missing, []);
  const noRoast = fullMonthMargin({ revenue: 1000, coffee: 300, packaging: 50, roastEnergy: null, freight: 0, marketplaceFee: 0, commission: 0, cnpjRevenue: 0 });
  assert.deepEqual(noRoast.missing, ["Gás e energia da torra"]);
});

test("monthCostTotals não cobra embalagem quando o cliente fornece (Signa)", () => {
  const costs = new Map([["cafe-a", { costPerRoastedKg: 30 }]]);
  const totals = monthCostTotals(
    [
      { coffeeId: "cafe-a", kg: 10, units: 40, revenue: 780, packagingSupplied: true },
      { coffeeId: "cafe-a", kg: 1, units: 2, revenue: 104 },
    ],
    costs,
    2.32,
  );
  assert.equal(totals.packaging, 4.64);
  assert.equal(totals.coffee, 330);
});

test("monthCostTotals: embalagem sem válvula do hospital custa menos que a box pouch", () => {
  const costs = new Map([["cafe-a", { costPerRoastedKg: 30 }]]);
  const totals = monthCostTotals(
    [
      { coffeeId: "cafe-a", kg: 5, units: 10, revenue: 500, packagingUnitCost: 1.1 },
      { coffeeId: "cafe-a", kg: 5, units: 10, revenue: 500, packagingUnitCost: 2.8 },
    ],
    costs,
    2.32,
  );
  assert.equal(Math.round(totals.packaging * 100) / 100, 39);
});
