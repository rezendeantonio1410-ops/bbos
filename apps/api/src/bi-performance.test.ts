import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFilters, facets, monthBottleneck, planActualForecast, priceVolumeMix, unitEconomics, type SaleFact } from "./bi-performance";

test("priceVolumeMix: degraus somam exatamente a variação da receita", () => {
  // Valores fictícios: antes só White Label; agora entra Distribuidor mais barato.
  const r = priceVolumeMix(
    [{ group: "White Label", kg: 100, revenue: 10_000 }, { group: "Loja", kg: 0, revenue: 300 }],
    [{ group: "White Label", kg: 150, revenue: 14_250 }, { group: "Distribuidor", kg: 150, revenue: 10_500 }, { group: "Loja", kg: 0, revenue: 100 }],
  );
  assert.equal(r.start, 10_300);
  assert.equal(r.end, 24_850);
  assert.equal(r.start + r.volume + r.mix + r.price + r.other, r.end);
  assert.equal(r.volume, 20_000); // (300 − 100) × R$ 100
  assert.equal(r.price, -750 - 4_500); // WL 95 vs 100 em 150 kg; Distribuidor 70 vs P0 100 em 150 kg
  assert.equal(r.mix, 0); // grupo novo usa P0 como preço anterior
  assert.equal(r.other, -200);
});

test("priceVolumeMix: mix capta troca para grupo mais barato", () => {
  const r = priceVolumeMix(
    [{ group: "A", kg: 50, revenue: 6_000 }, { group: "B", kg: 50, revenue: 4_000 }],
    [{ group: "A", kg: 20, revenue: 2_400 }, { group: "B", kg: 80, revenue: 6_400 }],
  );
  assert.equal(r.volume, 0);
  assert.equal(r.price, 0);
  assert.equal(r.mix, -1_200);
  assert.equal(r.start + r.volume + r.mix + r.price + r.other, r.end);
});

test("planActualForecast: previsão pelo ritmo, falta e status", () => {
  const f = planActualForecast(29_000, 38_000, 29, 30);
  assert.equal(f.forecast, 30_000);
  assert.equal(f.gap, 8_000);
  assert.equal(f.status, "ATTENTION");
  assert.equal(f.percent, 76);
  assert.equal(planActualForecast(10, null, 10, 30).status, "NO_TARGET");
});

test("unitEconomics separa matéria-prima e outros custos por kg", () => {
  const u = unitEconomics({ kg: 300, pricePerKg: 90, costPerKg: 40, marginPerKg: 50, profit: 15_000, lossPercent: 20, greenCostPerKg: 24 });
  assert.equal(u.materialPerKg, 30);
  assert.equal(u.otherPerKg, 10);
  assert.equal(u.marginPerKg, 50);
});

test("monthBottleneck escolhe o fator de maior impacto; café verde curto vence", () => {
  const base = { priceEffect: -5_000, mixEffect: -1_000, volumeGapKg: 50, marginPerKg: 40, lossPercent: 14, lossReference: 17, kg: 300, greenCostPerKg: 25, greenDays: 30 };
  assert.equal(monthBottleneck(base)!.key, "PRICE");
  assert.equal(monthBottleneck({ ...base, priceEffect: 0, mixEffect: 0 })!.key, "VOLUME");
  assert.equal(monthBottleneck({ ...base, greenDays: 10 })!.key, "GREEN");
  assert.equal(monthBottleneck({ ...base, priceEffect: 100, mixEffect: 0, volumeGapKg: 0 }), null);
});

test("facets: listas associativas apagam o que não tem venda com os outros filtros", () => {
  const at = new Date("2026-11-10T12:00:00Z");
  const rows: SaleFact[] = [
    { at, group: "Distribuidores", city: "Cidade A", product: "Café X", kg: 10, revenue: 700 },
    { at, group: "White Label", city: "Cidade B", product: "Café Y", kg: 5, revenue: 500 },
    { at, group: "White Label", city: "Cidade A", product: "Café Y", kg: 2, revenue: 200 },
  ];
  const f = facets(rows, { city: "Cidade B" });
  assert.deepEqual(f.group.map((g) => [g.value, g.available]), [["White Label", true], ["Distribuidores", false]]);
  assert.deepEqual(f.product.map((g) => [g.value, g.available, g.revenue]), [["Café Y", true, 500], ["Café X", false, 0]]);
  // A própria dimensão escolhida ignora o próprio filtro: as outras cidades continuam escolhíveis.
  assert.deepEqual(f.city.map((c) => [c.value, c.selected, c.available]), [["Cidade B", true, true], ["Cidade A", false, true]]);
  assert.equal(applyFilters(rows, { city: "Cidade A", group: "White Label" }).length, 1);
});
