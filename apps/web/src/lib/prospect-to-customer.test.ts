import assert from "node:assert/strict";
import test from "node:test";
import { customerDraftFromProspect, missingForCustomer, parseMoneyInput } from "./prospect-to-customer";
import { applyCustomerRegistryRecord } from "./customer-registry-autofill";
import type { CnpjRegistryRecord } from "./cnpj-registry";

const prospect = {
  name: "Padaria Exemplo", taxId: "11222333000181", legalName: "Padaria Exemplo Ltda", tradeName: null,
  phone: "43999990000", email: "contato@exemplo.com", postalCode: "86010000", address: "Rua Exemplo",
  addressNumber: "100", district: "Centro", city: "Londrina", state: "PR", monthlyVolumeKg: 12, segment: "PADARIA",
  visits: [
    { recordedByName: "Vendedor Teste", visitAt: "2026-11-20T15:00:00Z", facts: "Primeira conversa." },
    { recordedByName: "Vendedor Teste", visitAt: "2026-11-27T15:00:00Z", facts: "Aprovaram a degustação e vão comprar." },
  ],
};

test("o cadastro do cliente vem pronto do prospect, com a última visita na justificativa", () => {
  const draft = customerDraftFromProspect(prospect);
  assert.equal(draft.tradeName, "Padaria Exemplo");
  assert.equal(draft.taxId, "11222333000181");
  assert.equal(draft.city, "Londrina");
  assert.match(draft.rationale, /12 kg de café por mês/);
  assert.match(draft.rationale, /vão comprar/);
  assert.doesNotMatch(draft.rationale, /Primeira conversa/);
  assert.equal(draft.askCredit, true);
});

test("aponta o que falta antes de enviar", () => {
  const draft = customerDraftFromProspect(prospect);
  assert.deepEqual(missingForCustomer(draft), ["situação da inscrição estadual", "limite de crédito"]);
  assert.deepEqual(missingForCustomer({ ...draft, stateRegistrationType: "EXEMPT", requestedLimit: "2.000,00" }), []);
  assert.deepEqual(missingForCustomer({ ...draft, askCredit: false, taxId: "", district: "" }), ["CNPJ ou CPF", "bairro"]);
  assert.equal(parseMoneyInput("R$ 2.000,50"), 2000.5);
});

test("segmento vem do prospect e é obrigatório", () => {
  const draft = customerDraftFromProspect(prospect);
  assert.equal(draft.segment, "Padaria");
  const without = customerDraftFromProspect({ ...prospect, segment: null });
  assert.equal(without.segment, "");
  assert.deepEqual(missingForCustomer({ ...without, stateRegistrationType: "EXEMPT", askCredit: false }), ["segmento"]);
});

test("cadastro em campo não presume isenção e leva IE conferida à criação do cliente", () => {
  const draft = { ...customerDraftFromProspect(prospect), askCredit: false };
  assert.equal(draft.stateRegistrationType, "");
  assert.deepEqual(missingForCustomer(draft), ["situação da inscrição estadual"]);
  const record: CnpjRegistryRecord = {
    cnpj: prospect.taxId, legalName: prospect.legalName, tradeName: null,
    registrationStatus: "ATIVA", active: true, statusDate: null,
    postalCode: null, street: null, number: null, complement: null,
    district: null, city: null, state: "PR", phone: null, email: null,
    suggestedStateRegistration: "9124934157",
  };
  const applied = applyCustomerRegistryRecord(draft, record, { overwrite: true });
  assert.equal(applied.stateRegistrationType, "NUMBER");
  assert.equal(applied.stateRegistration, record.suggestedStateRegistration);
  assert.equal(applied.askCredit, false);
  assert.equal(applied.address, prospect.address);
  assert.deepEqual(missingForCustomer(applied), []);
});
