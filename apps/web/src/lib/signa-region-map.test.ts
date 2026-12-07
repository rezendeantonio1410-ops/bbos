import assert from "node:assert/strict";
import test from "node:test";
import { signaStateSales, signaStatePurchases } from "./signa-region-map";

test("agrupa cidades por UF, ignora UF ausente/inválida e não inventa metas", () => {
  const result = signaStateSales([
    { state: "PR", city: "Londrina", orders: 2, kilograms: 2.5, orderValue: 187, customers: 1 },
    { state: "pr", city: "Maringá", orders: 1, kilograms: 1, orderValue: 38, customers: 1 },
    { state: "SP", city: "Campinas", orders: 1, kilograms: 0.5, orderValue: 19.5, customers: 1 },
    { state: null, city: null, orders: 1, kilograms: 3, orderValue: 100 },
    { state: "XX", city: "?", orders: 1, kilograms: 3, orderValue: 100 },
  ]);
  assert.deepEqual(result.map((s) => [s.stateCode, s.revenue, s.volumeKg, s.customers]), [["PR", 225, 3.5, 2], ["SP", 19.5, 0.5, 1]]);
  assert.ok(result.every((s) => s.status === "on-track" && !s.hasTarget && !s.hasMargin));
});

test("totais por UF com pedidos e principais cidades", async () => {
  const { signaStatePurchases } = await import("./signa-region-map");
  const result = signaStatePurchases([
    { state: "PR", city: "Maringá", orders: 1, kilograms: 1, orderValue: 38, customers: 1 },
    { state: "PR", city: "Londrina", orders: 2, kilograms: 2.5, orderValue: 187, customers: 1 },
    { state: "SP", city: "Campinas", orders: 1, kilograms: 0.5, orderValue: 19.5, customers: 1 },
  ]);
  const [pr, sp] = [result[0]!, result[1]!];
  assert.deepEqual([pr.uf, pr.orders, pr.cities.map((c) => c.city)], ["PR", 3, ["Londrina", "Maringá"]]);
  assert.equal(sp.uf, "SP");
});


test("preserva cidades para ordenar por volume sem descartar as fora do top 5 de valor", () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({ state: "PR", city: `Cidade ${i}`, orders: 1, orderValue: 100 - i, kilograms: i === 5 ? 1000 : 1 }));
  const states = signaStatePurchases(rows);
  assert.equal(states[0]?.cities.length, 6);
  assert.equal([...states[0]!.cities].sort((a,b)=>b.volumeKg-a.volumeKg)[0]?.city, "Cidade 5");
});
