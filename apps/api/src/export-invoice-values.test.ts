import assert from "node:assert/strict";
import test from "node:test";
import { exportInvoiceValues } from "./export-invoice-values";
const order = { currency: "BRL", exchangeRateToBrl: 5.769997, freight: 3000, discount: 0, totalAmount: 9500 };
const items = [{ sku: "CASS CAR 1000", quantity: 50, unitPrice: 130 }];
const draft = { itens: [{ codigo: "CASS CAR 1000", quantidade: 50, valor: 750.10 }], parcelas: [{ data: "2026-12-17", valor: 54814.99, formaPagamento: { id: 123 } }], transporte: { fretePorConta: 0 } };
test("BRL export replaces erroneously converted goods, freight and fiscal installment without converting twice", () => {
  const result = exportInvoiceValues(order, items, draft);
  assert.equal(result.itens[0].valor, 130);
  assert.equal(result.transporte.frete, 3000);
  assert.equal(result.total, 9500);
  assert.deepEqual(result.parcelas, [{ ...draft.parcelas[0], valor: 9500 }]);
  assert.equal(draft.parcelas[0]!.valor, 54814.99);
});
test("foreign currency converts once and retains the full invoice total", () => {
  const result = exportInvoiceValues({ ...order, currency: "USD", exchangeRateToBrl: 5 }, items, draft);
  assert.equal(result.itens[0].valor, 650);
  assert.equal(result.transporte.frete, 15000);
  assert.equal(result.parcelas[0].valor, 47500);
});
test("multiple fiscal installments retain proportions and balance to the last cent", () => {
  const result = exportInvoiceValues(order, items, { ...draft, parcelas: [ { valor: 1 }, { valor: 1 }, { valor: 1 } ] });
  assert.deepEqual(result.parcelas.map((p: any) => p.valor), [3166.67,3166.67,3166.66]);
});
test("rejects missing items, changed quantities and inconsistent totals before sending", () => {
  assert.throws(() => exportInvoiceValues(order, [], draft), /Itens/);
  assert.throws(() => exportInvoiceValues(order, [{ ...items[0], quantity: 49 }], draft), /quantidade/);
  assert.throws(() => exportInvoiceValues({ ...order, totalAmount: 10000 }, items, draft), /Totais/);
});
