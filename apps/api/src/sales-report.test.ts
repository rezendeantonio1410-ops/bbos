import assert from "node:assert/strict";
import test from "node:test";
import { attentionList, buildReport, customersByOwner, periodRange, previousRange, type ReportOrder } from "./sales-report";

const order = (ownerKey: string, revenue: number, day = "2026-12-10", customerId: string | null = `c-${ownerKey}`): ReportOrder => ({
  orderId: `${ownerKey}-${revenue}-${day}`, ownerKey, customerId, customerName: "Cliente Exemplo", city: "Cidade A", day, revenue, kg: 1,
});

test("período do mês em andamento e comparação com os mesmos dias do anterior", () => {
  const range = periodRange("month", "2026-12-30", "2026-12-30");
  assert.equal(range.from, "2026-12-01");
  assert.equal(range.to, "2026-12-31");
  assert.equal(range.elapsed, 30);
  assert.deepEqual(range.months, ["2026-12"]);
  const prev = previousRange("month", range);
  assert.deepEqual([prev.from, prev.to], ["2026-11-01", "2026-11-30"]);
  const closed = periodRange("month", "2026-11-15", "2026-12-30");
  assert.equal(closed.elapsed, closed.days);
  assert.equal(previousRange("month", closed).to, "2026-10-31");
});

test("trimestre, ano e semana", () => {
  const q = periodRange("quarter", "2026-11-05", "2026-12-30");
  assert.deepEqual([q.from, q.to], ["2026-10-01", "2026-12-31"]);
  assert.deepEqual(q.months, ["2026-10", "2026-11", "2026-12"]);
  assert.equal(periodRange("year", "2026-06-01", "2026-12-30").months.length, 12);
  const w = periodRange("week", "2026-12-30", "2026-12-30");
  assert.deepEqual([w.from, w.to], ["2026-12-28", "2027-01-03"]);
});

test("linhas por vendedor com meta, previsão e comparação", () => {
  const range = periodRange("month", "2026-12-15", "2026-12-15");
  const { rows, totals } = buildReport({
    owners: [
      { key: "v1", name: "Vendedor A", kind: "seller", portfolioSize: 5 },
      { key: "v2", name: "Vendedor B", kind: "seller", portfolioSize: 0 },
      { key: "direct", name: "Vendas diretas", kind: "direct" },
    ],
    orders: [order("v1", 1000), order("v1", 500, "2026-12-11", "c2"), order("direct", 300)],
    previous: [order("v1", 1000, "2026-11-10")],
    goals: { v1: 6000 },
    companyGoal: 10000,
    range,
  });
  const a = rows.find((r) => r.key === "v1")!;
  assert.equal(a.revenue, 1500);
  assert.equal(a.orders, 2);
  assert.equal(a.customers, 2);
  assert.equal(a.goalPercent, 25);
  assert.equal(a.change, 50);
  assert.equal(a.forecast, 3100);
  assert.ok(rows.find((r) => r.key === "v2"), "vendedor sem venda também aparece");
  assert.equal(rows[0]!.kind, "seller");
  assert.equal(totals.revenue, 1800);
  assert.equal(totals.goalPercent, 18);
});

test("clientes por dono e lista de atenção", () => {
  const byOwner = customersByOwner([order("v1", 100, "2026-12-01", "c1"), order("v1", 300, "2026-12-05", "c1"), order("v1", 50, "2026-12-02", "c2")]);
  assert.equal(byOwner.v1![0]!.revenue, 400);
  assert.equal(byOwner.v1![0]!.lastOrder, "2026-12-05");
  const list = attentionList(
    [
      { customerId: "s", name: "Parado", city: null, ownerKey: "v1", orders: 4, firstOrder: "2026-06-01", lastOrder: "2026-11-10", revenue: 2000 },
      { customerId: "r", name: "Ritmo", city: null, ownerKey: "v1", orders: 5, firstOrder: "2026-10-01", lastOrder: "2026-12-01", revenue: 900 },
      { customerId: "u", name: "Único", city: null, ownerKey: "v1", orders: 1, firstOrder: "2026-12-15", lastOrder: "2026-12-15", revenue: 4700 },
      { customerId: "ok", name: "Em dia", city: null, ownerKey: "v1", orders: 6, firstOrder: "2026-07-01", lastOrder: "2026-12-28", revenue: 3000 },
    ],
    [order("v1", 4700, "2026-12-15", "u")],
    "2026-12-30",
  );
  assert.deepEqual(list.map((i) => i.reason), ["stale", "slowing", "single"]);
  assert.match(list[0]!.detail, /50 dias/);
});
