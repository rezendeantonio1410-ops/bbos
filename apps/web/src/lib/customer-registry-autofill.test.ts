import assert from "node:assert/strict";
import test from "node:test";
import { applyCustomerRegistryRecord } from "./customer-registry-autofill";
import type { CnpjRegistryRecord } from "./cnpj-registry";

const record: CnpjRegistryRecord = {
  cnpj: "11222333000181", legalName: "PADARIA EXEMPLO LTDA", tradeName: null,
  registrationStatus: "ATIVA", active: true, statusDate: null,
  postalCode: "86010010", street: "RUA A", number: "90", complement: null,
  district: "CENTRO", city: "LONDRINA", state: "PR", phone: null, email: null,
  suggestedStateRegistration: "9124934157",
};
const current = {
  legalName: "Nome revisado", stateRegistration: "", stateRegistrationType: "EXEMPT",
  email: "contato@exemplo.com", paymentTerms: "14 dias", segment: "Padaria",
};

test("aplicar dados conferidos corrige Isento e IE juntos, sem apagar dados ausentes", () => {
  const result = applyCustomerRegistryRecord(current, record, { overwrite: true });
  assert.equal(result.stateRegistrationType, "NUMBER");
  assert.equal(result.stateRegistration, "9124934157");
  assert.equal(result.legalName, record.legalName);
  assert.equal(result.email, current.email);
  assert.equal(result.paymentTerms, current.paymentTerms);
  assert.equal(result.segment, current.segment);
  assert.equal(current.stateRegistrationType, "EXEMPT");
});

test("consulta automática leva IE encontrada ao cadastro mesmo antes marcado Isento", () => {
  for (const stateRegistrationType of ["EXEMPT", "NON_TAXPAYER"]) {
    const result = applyCustomerRegistryRecord({ ...current, stateRegistrationType }, record);
    assert.equal(result.stateRegistrationType, "NUMBER");
    assert.equal(result.stateRegistration, record.suggestedStateRegistration);
    assert.equal(result.legalName, current.legalName);
  }
});

test("consulta automática mantém IE numérica revisada e não aproveita número oculto de Isento", () => {
  const numeric = applyCustomerRegistryRecord({ ...current, stateRegistrationType: "NUMBER", stateRegistration: "1234567890" }, record);
  assert.equal(numeric.stateRegistration, "1234567890");
  const exempt = applyCustomerRegistryRecord({ ...current, stateRegistration: "1234567890" }, record);
  assert.equal(exempt.stateRegistration, record.suggestedStateRegistration);
  assert.equal(exempt.stateRegistrationType, "NUMBER");
});

test("cadastro sem situação recebe IE e tipo compatíveis", () => {
  const result = applyCustomerRegistryRecord({ ...current, stateRegistrationType: "" }, record);
  assert.equal(result.stateRegistrationType, "NUMBER");
  assert.equal(result.stateRegistration, record.suggestedStateRegistration);
});

test("consulta sem IE não apaga inscrição existente nem presume isenção", () => {
  const result = applyCustomerRegistryRecord(
    { ...current, stateRegistrationType: "NUMBER", stateRegistration: "1234567890" },
    { ...record, suggestedStateRegistration: null }, { overwrite: true },
  );
  assert.equal(result.stateRegistration, "1234567890");
  assert.equal(result.stateRegistrationType, "NUMBER");
});
