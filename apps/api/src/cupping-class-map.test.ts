import { test } from "node:test";
import assert from "node:assert/strict";
import { classMap, locateCity } from "./cupping-class-map";

test("reconhece a cidade em vários jeitos de escrever", () => {
  for (const text of ["Londrina · PR", "londrina-pr", "Londrina/PR", "Londrina, Paraná", "LONDRINA PR", "Londrina (PR)", "Londrina"]) {
    assert.equal(locateCity(text)?.name, "Londrina", text);
    assert.equal(locateCity(text)?.uf, "PR", text);
  }
  assert.equal(locateCity("Sao Paulo - SP")?.name, "São Paulo");
  assert.equal(locateCity("Maringá")?.uf, "PR");
});

test("nome repetido em vários estados respeita a UF digitada", () => {
  assert.equal(locateCity("Bom Jesus · RS")?.uf, "RS");
  assert.equal(locateCity("Bom Jesus · PI")?.uf, "PI");
});

test("agrupa por cidade e estado e guarda o que não reconheceu", () => {
  const map = classMap(["Londrina · PR", "londrina", "Maringá · PR", "São Paulo · SP", "Lisboa", "", null]);
  assert.equal(map.people, 5);
  assert.deepEqual(map.cities.map((c) => [c.city, c.count]), [["Londrina", 2], ["Maringá", 1], ["São Paulo", 1]]);
  assert.deepEqual(map.states.map((s) => [s.uf, s.count]), [["PR", 3], ["SP", 1]]);
  assert.deepEqual(map.others, [{ label: "Lisboa", count: 1 }]);
  const londrina = map.cities[0]!;
  assert.ok(Math.abs(londrina.lat + 23.3) < 0.2 && Math.abs(londrina.lng + 51.16) < 0.2);
});
