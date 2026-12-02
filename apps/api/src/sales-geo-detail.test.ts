import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGeoDetail, type GeoFact } from "./sales-geo-detail";

const now = new Date("2026-12-02T15:00:00Z");
const start = new Date("2026-11-02T03:00:00Z");
const previousStart = new Date("2026-10-02T03:00:00Z");
const f = (o: Partial<GeoFact>): GeoFact => ({ orderId: "o1", customerId: "c1", at: new Date("2026-11-20T12:00:00Z"), revenue: 100, kg: 1, state: "PR", city: "Londrina", line: "Gourmet", product: "Caramelo", channel: "Equipe Bispo", segment: "Cafeteria", firstOrderAt: new Date("2025-01-01"), ...o });

test("filtra pela cidade (sem acento e maiúsculas), separa canais, linhas e clientes novos", () => {
  const facts = [
    f({}),
    f({ orderId: "o2", customerId: "c2", revenue: 300, channel: "Mercado Livre", line: "Sem linha", city: "LONDRINA", firstOrderAt: new Date("2026-11-10") }),
    f({ orderId: "o3", city: "Maringá", revenue: 999 }),
    f({ orderId: "o4", state: "Paraná", city: "londrina", revenue: 100, at: new Date("2026-10-15T12:00:00Z") }),
  ];
  const d = buildGeoDetail(facts, { state: "PR", city: "Londrina" }, { start, previousStart, now });
  assert.equal(d.totals.revenue, 400);
  assert.equal(d.totals.orders, 2);
  assert.equal(d.previous.revenue, 100);
  assert.equal(d.change.revenue, 300);
  assert.deepEqual(d.byChannel.map((c) => [c.label, c.share]), [["Mercado Livre", 75], ["Equipe Bispo", 25]]);
  assert.deepEqual(d.customers, { total: 2, new: 1, returning: 1 });
  assert.equal(d.trend.length, 6);
  assert.equal(d.trend.at(-2)!.revenue, 400);
});

test("estado inteiro e agrupamento em Outros", () => {
  const facts = Array.from({ length: 10 }, (_, i) => f({ orderId: `o${i}`, product: `P${i}`, revenue: 10 + i, city: i % 2 ? "Maringá" : "Londrina" }));
  const d = buildGeoDetail(facts, { state: "PR" }, { start, previousStart, now });
  assert.equal(d.totals.orders, 10);
  assert.equal(d.byProduct.length, 8);
  assert.equal(d.byProduct.at(-1)!.label, "Outros");
  assert.equal(d.previous.revenue, 0);
  assert.equal(d.change.revenue, null);
});
