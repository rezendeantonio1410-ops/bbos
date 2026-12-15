import assert from "node:assert/strict";
import test from "node:test";
import { ExportInputError } from "./export-input";
import { amountInWords, buildInvoiceSnapshot, fetchPtax, invoiceCurrencies, parseInvoiceInput, suggestedHsCode, type InvoiceContract } from "./export-invoice";

// Dados fictícios.
const contract: InvoiceContract = {
  code: "CT-2099-001",
  product: "Café torrado especial",
  quantityKg: 50,
  unitPrice: 130,
  priceUnit: "PER_KG",
  currency: "BRL",
  incoterm: "cif",
  shipmentFrom: "2099-03-10",
  shipmentTo: "2099-03-11",
  updatedAt: "2099-03-01T10:00:00Z",
  buyerName: "Cliente Exemplo LLC",
  buyerCountry: "US",
  buyerAddress: "100 Example Street",
  buyerCity: "Exampleville",
  buyerTaxId: null,
  sellerName: "Torrefação Exemplo Ltda",
  sellerTaxId: "00.000.000/0001-00",
  orderFreight: 3000,
  orderSubtotal: 6500,
  orderCurrency: "USD",
  paymentTerms: null,
  incotermLocation: "Exampleville",
  exportShipment: { mode: "AIR", origin: "Cidade A", destination: "Exampleville" },
};
const input = (extra: Record<string, unknown> = {}) =>
  parseInvoiceInput({ currency: "USD", exchangeRate: 5, exchangeRateDate: "2099-03-09", packages: 10, packageType: "bags", netKg: "50", grossKg: "53,5", hsCode: "0901.21", lot: "LT-01", ...extra });

test("invoice converte o contrato em reais para dólar, com frete separado", () => {
  const s = buildInvoiceSnapshot(contract, input(), { code: "CI-2099-001", issuedOn: "2099-03-09" });
  // Pedido repete a mercadoria do contrato: o frete está em reais, mesmo marcado como USD.
  assert.equal(s.goods, 1300);
  assert.equal(s.freight, 600);
  assert.equal(s.total, 1900);
  assert.equal(s.item.unitPricePerKg, 26);
  assert.equal(s.brlEquivalent, 9500);
  assert.equal(s.item.grossKg, 53.5);
  assert.equal(s.incoterm, "CIF");
  assert.equal(s.totalInWords, "One thousand nine hundred");
});

test("invoice na moeda do contrato não precisa de cotação", () => {
  const s = buildInvoiceSnapshot(contract, input({ currency: "BRL", exchangeRate: null }), { code: "CI-2099-002", issuedOn: "2099-03-09" });
  assert.equal(s.total, 9500);
  assert.equal(s.brlEquivalent, null);
});

test("invoice: validações do embarque e da moeda", () => {
  assert.throws(() => input({ grossKg: 40 }), ExportInputError);
  assert.throws(() => input({ packages: 2.5 }), ExportInputError);
  assert.throws(() => input({ hsCode: "café" }), ExportInputError);
  assert.throws(() => buildInvoiceSnapshot(contract, input({ exchangeRate: null }), { code: "x", issuedOn: "2099-03-09" }), ExportInputError);
  assert.throws(() => buildInvoiceSnapshot({ ...contract, unitPrice: null }, input(), { code: "x", issuedOn: "2099-03-09" }), ExportInputError);
  assert.throws(() => buildInvoiceSnapshot({ ...contract, currency: "EUR" }, input(), { code: "x", issuedOn: "2099-03-09" }), ExportInputError);
  assert.deepEqual(invoiceCurrencies("EUR"), ["EUR"]);
  assert.equal(suggestedHsCode("Café verde arábica"), "0901.11");
  assert.equal(suggestedHsCode("Café torrado"), "0901.21");
});

test("valor por extenso em inglês", () => {
  assert.equal(amountInWords(1755), "One thousand seven hundred fifty-five");
  assert.equal(amountInWords(21.5), "Twenty-one and 50/100");
  assert.equal(amountInWords(1_000_300.07), "One million three hundred and 07/100");
});

test("PTAX volta dias até achar cotação (fim de semana)", async () => {
  const calls: string[] = [];
  const fake = (async (url: string) => {
    calls.push(url);
    const value = calls.length < 3 ? [] : [{ cotacaoVenda: 5.4321 }];
    return { ok: true, json: async () => ({ value }) };
  }) as unknown as typeof fetch;
  const rate = await fetchPtax(new Date("2099-03-09T12:00:00Z"), fake);
  assert.deepEqual(rate, { value: 5.4321, date: "2099-03-07" });
  assert.ok(calls[0]!.includes("'03-09-2099'"));
});
