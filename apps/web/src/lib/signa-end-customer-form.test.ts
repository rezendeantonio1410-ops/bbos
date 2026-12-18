import assert from "node:assert/strict";
import test from "node:test";
import {
  emptySignaEndCustomerForm,
  formatCnpj,
  formatTaxId,
  normalizeStateRegistration,
  signaClientNfChecklist,
  isValidCnpj,
  validateSignaEndCustomerForm,
} from "./signa-end-customer-form";

const complete = {
  ...emptySignaEndCustomerForm,
  name: " Café Central ", taxId: "11.222.333/0001-81", postalCode: "86010-010",
  street: "Rua Exemplo", number: "25", district: "Centro", city: "Londrina", state: "pr",
};

test("CNPJ: dígitos verificadores e máscara", () => {
  assert.equal(isValidCnpj("11.222.333/0001-81"), true);
  for (const invalid of ["11.222.333/0001-82", "00000000000000", "1122233300018", ""]) {
    assert.equal(isValidCnpj(invalid), false, invalid);
  }
  assert.equal(formatCnpj("11222333000181"), "11.222.333/0001-81");
  assert.equal(formatCnpj("1122"), "11.22");
});

test("ficha completa é normalizada e complemento é opcional", () => {
  const result = validateSignaEndCustomerForm(complete);
  assert.ok(result.ok);
  if (result.ok) {
    assert.equal(result.payload.taxId, "11222333000181");
    assert.equal(result.payload.postalCode, "86010010");
    assert.equal(result.payload.state, "PR");
    assert.equal(result.payload.complement, "");
  }
});

test("cada campo obrigatório bloqueia o salvamento com mensagem própria", () => {
  for (const field of ["name", "taxId", "postalCode", "street", "number", "district", "city", "state"] as const) {
    const result = validateSignaEndCustomerForm({ ...complete, [field]: "" });
    assert.equal(result.ok, false, field);
  }
  assert.equal(validateSignaEndCustomerForm({ ...complete, state: "XX" }).ok, false);
});

test("Signa form accepts the new alphanumeric CNPJ (official example) and masks it", () => {
  assert.equal(isValidCnpj("12.ABC.345/01DE-35"), true);
  assert.equal(isValidCnpj("12ABC34501DE36"), false);
  assert.equal(formatCnpj("12abc34501de35"), "12.ABC.345/01DE-35");
  assert.equal(formatCnpj("12AB"), "12.AB");
  const result = validateSignaEndCustomerForm({
    name: "Cafeteria Teste", taxId: "12.abc.345/01de-35", postalCode: "86010-000", street: "Rua A", number: "10",
    district: "Centro", complement: "", city: "Londrina", state: "PR", stateRegistration: "",
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.payload.taxId, "12ABC34501DE35");
});

test("cliente que vai receber a NF: CPF, situação da IE, e-mail e lista do que falta", () => {
  assert.equal(formatTaxId("52998224725"), "529.982.247-25");
  assert.equal(formatTaxId("11222333000181"), "11.222.333/0001-81");
  const cpf = validateSignaEndCustomerForm({ ...emptySignaEndCustomerForm, name: "Pessoa Exemplo", taxId: "529.982.247-25", postalCode: "86010-010", street: "Rua A", number: "1", district: "Centro", city: "Londrina", state: "PR" });
  assert.ok(cpf.ok && cpf.payload.taxId === "52998224725");
  const bad = validateSignaEndCustomerForm({ ...emptySignaEndCustomerForm, name: "Pessoa", taxId: "529.982.247-26", postalCode: "86010-010", street: "Rua A", number: "1", district: "Centro", city: "Londrina", state: "PR" });
  assert.ok(!bad.ok && /CPF inválido/.test(bad.error));
  assert.equal(normalizeStateRegistration("não contribuinte"), "NAO CONTRIBUINTE");
  const list = signaClientNfChecklist({ ...emptySignaEndCustomerForm, name: "Cafeteria Exemplo", taxId: "11.222.333/0001-81" });
  assert.equal(list.find(i => i.label.startsWith("Inscrição"))?.ok, false);
  assert.equal(list.find(i => i.label.startsWith("CNPJ"))?.ok, true);
  assert.equal(list.find(i => i.label.startsWith("E-mail"))?.optional, true);
});
