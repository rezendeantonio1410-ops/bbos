import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { netFreightCost } from "./margin-data";

test("freight charged to the customer is pass-through, not Bispo cost", () => {
  // Cliente pagou o frete do Melhor Envio inteiro: custo zero.
  assert.equal(netFreightCost(15.25, 15.25), 0);
  // Frete grátis da Bispo: custo integral.
  assert.equal(netFreightCost(40, 0), 40);
  // Nunca negativo.
  assert.equal(netFreightCost(10, 15), 0);
});

test("draft orders never count as sales in margin, BI and command center", () => {
  for (const file of ["margin-data.ts", "bi-data.ts", "bi-reading.controller.ts", "command-center.controller.ts", "dashboard.service.ts"]) {
    const source = readFileSync(resolve(__dirname, file), "utf8");
    assert.doesNotMatch(source, /o\."orderType"='COMMERCIAL' AND o\.status::text<>'CANCELLED'/, file);
  }
  const margin = readFileSync(resolve(__dirname, "margin-data.ts"), "utf8");
  assert.match(margin, /NOT IN \('CANCELLED','DRAFT'\)/);
  assert.doesNotMatch(margin, /SUM\(o\.freight\),0\)::float AS freight/);
});
