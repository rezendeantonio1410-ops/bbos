import assert from "node:assert/strict";
import test from "node:test";
import { endCustomerFiscalIssues, endCustomerFiscalMessage, fiscalCustomerFromEndCustomer } from "./signa-end-customer-billing";
import { receivableCustomerId } from "./sales-order-payer";

// Fictional client (valid check digits, no real company).
const client = {
  name: "Cafeteria Exemplo Ltda",
  taxId: "11.222.333/0001-81",
  postalCode: "86010-000",
  street: "Rua Exemplo",
  number: "100",
  district: "Centro",
  city: "Londrina",
  state: "pr",
  stateRegistration: "ISENTO",
  email: "compras@exemplo.test",
};

test("cliente da Signa vira cadastro fiscal com o mesmo CNPJ, endereço e IE", () => {
  const data = fiscalCustomerFromEndCustomer(client);
  assert.equal(data.taxId, "11222333000181");
  assert.equal(data.legalName, "Cafeteria Exemplo Ltda");
  assert.equal(data.postalCode, "86010000");
  assert.equal(data.state, "PR");
  assert.equal(data.stateRegistrationType, "EXEMPT");
  assert.equal(data.stateRegistration, null);
  assert.deepEqual(endCustomerFiscalIssues(client), []);
  assert.equal(endCustomerFiscalMessage(client), null);
});

test("CNPJ sem IE ou endereço incompleto não pode receber a NF", () => {
  const issues = endCustomerFiscalIssues({ ...client, stateRegistration: null, district: "" });
  assert.ok(issues.includes("bairro"));
  assert.ok(issues.includes("inscrição estadual (número, isento ou não contribuinte)"));
  assert.match(endCustomerFiscalMessage({ ...client, number: "" }) ?? "", /Cafeteria Exemplo Ltda.*número/);
});

test("CPF entra como não contribuinte", () => {
  const data = fiscalCustomerFromEndCustomer({ ...client, name: "Pessoa Exemplo", taxId: "529.982.247-25", stateRegistration: null });
  assert.equal(data.stateRegistrationType, "NON_TAXPAYER");
  assert.equal(data.legalName, null);
  assert.deepEqual(endCustomerFiscalIssues({ ...client, taxId: "529.982.247-25", stateRegistration: null }), []);
});

test("o título fica com quem paga o pedido (Signa) e, sem pagador, com o cliente do pedido", async () => {
  const db = (payer: string | null) => ({ $queryRawUnsafe: async () => [{ payerCustomerId: payer }] });
  assert.equal(await receivableCustomerId(db("signa"), "o1", "cliente"), "signa");
  assert.equal(await receivableCustomerId(db(null), "o1", "cliente"), "cliente");
  assert.equal(await receivableCustomerId({}, "o1", "cliente"), "cliente");
});

test("CNPJ não contribuinte entra sem IE", () => {
  const data = fiscalCustomerFromEndCustomer({ ...client, stateRegistration: "NAO CONTRIBUINTE" });
  assert.equal(data.stateRegistrationType, "NON_TAXPAYER");
  assert.deepEqual(endCustomerFiscalIssues({ ...client, stateRegistration: "NAO CONTRIBUINTE" }), []);
});
