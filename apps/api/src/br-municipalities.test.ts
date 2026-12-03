import { test } from "node:test";
import assert from "node:assert/strict";
import { BR_STATES, brMunicipalities, brStateUf, findBrMunicipality } from "@bbos/shared";
import { mapProspectSheet, officialProspectPlace } from "./prospect-input";
import { assessCustomerFiscalReadiness } from "./customer-fiscal-readiness";

test("lista oficial do IBGE: 27 estados e 5.571 municípios", () => {
  assert.equal(BR_STATES.length, 27);
  assert.equal(BR_STATES.reduce((n, s) => n + brMunicipalities(s.uf).length, 0), 5571);
  assert.equal(findBrMunicipality("PR", "Londrina")?.ibgeCode, "4113700");
  assert.equal(brMunicipalities("PR")[0]?.name, "Abatiá", "em ordem alfabética");
});

test("encontra a cidade ignorando acento e maiúsculas, e só no estado certo", () => {
  assert.equal(findBrMunicipality("pr", "ROLANDIA")?.name, "Rolândia");
  assert.equal(findBrMunicipality("Paraná", "cambe")?.name, "Cambé");
  assert.equal(findBrMunicipality("PR", "londrins"), null);
  assert.equal(findBrMunicipality("SP", "Londrina"), null);
  assert.equal(brStateUf("parana"), "PR");
  assert.equal(brStateUf("XX"), null);
});

test("pré-cadastro: grava o nome oficial ou recusa a cidade fora da lista", () => {
  assert.deepEqual(officialProspectPlace({ city: "rolandia" }, "PR"), { city: "Rolândia", state: "PR" });
  assert.deepEqual(officialProspectPlace({ name: "Café" }, "PR"), { name: "Café" });
  assert.throws(() => officialProspectPlace({ city: "londrins" }, "PR"), /não existe em PR/);
  assert.throws(() => officialProspectPlace({ city: "Londrina", state: "SP" }, "PR"), /não existe em SP/);
});

test("importação: cidade fora da lista fica de fora e é mostrada", () => {
  const { prospects, invalidCities } = mapProspectSheet([
    ["Nome", "Cidade"],
    ["Café A", "LONDRINA"],
    ["Café B", "londrins"],
    ["Café C", ""],
  ]);
  assert.deepEqual(prospects.map((p) => [p.name, p.city]), [["Café A", "Londrina"], ["Café C", null]]);
  assert.deepEqual(invalidCities, [{ name: "Café B", city: "londrins" }]);
});

test("cliente do Brasil: cidade oficial da UF; cliente do exterior fica como digitado", () => {
  const base = { name: "Cliente", countryCode: "BR", postalCode: "86000000", address: "Rua A", addressNumber: "1", district: "Centro" };
  const ok = assessCustomerFiscalReadiness({ ...base, city: "LONDRINA", state: "PR" });
  assert.equal(ok.normalized.city, "Londrina");
  const bad = assessCustomerFiscalReadiness({ ...base, city: "londrins", state: "PR" });
  assert.ok(bad.issues.some((i) => i.includes("lista oficial")));
  const foreign = assessCustomerFiscalReadiness({ name: "Buyer", countryCode: "CN", countryName: "China", foreignTaxId: "X1", address: "Road 1", district: "Futian", city: "Shenzhen", state: "GUANGDONG PROVINCE" });
  assert.equal(foreign.normalized.city, "Shenzhen");
  assert.ok(!foreign.issues.some((i) => i.includes("lista oficial")));
});
