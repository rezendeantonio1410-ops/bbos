import assert from "node:assert/strict";
import test from "node:test";
import { monthlyFixedCosts } from "./fixed-costs";

const group = (c: string) => (/aluguel/i.test(c) ? "rent" : /marketing/i.test(c) ? "marketing" : "other") as "rent" | "marketing" | "other";

test("despesas cadastradas valem pelo valor mensal e categorias sem cadastro usam a média de 90 dias", () => {
  const { fixed, items } = monthlyFixedCosts(
    [{ label: "Imóvel A", category: "Aluguel", amount: 3000 }, { label: "Luz", category: "Energia", amount: 200 }],
    [{ category: "Aluguel", total: 9500 }, { category: "Energia", total: 700 }, { category: "Marketing", total: 1200 }, { category: "Tarifas", total: 90 }],
    group,
  );
  assert.equal(fixed.rent, 3000);
  assert.equal(fixed.marketing, 400);
  assert.equal(fixed.other, 230);
  assert.equal(items.length, 4);
  assert.deepEqual(items.map((i) => i.source), ["cadastro", "media-90-dias", "cadastro", "media-90-dias"]);
});

test("sem cadastro, tudo vem da média de 90 dias", () => {
  const { fixed } = monthlyFixedCosts([], [{ category: "Aluguel", total: 900 }], group);
  assert.equal(fixed.rent, 300);
});
