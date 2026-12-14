import assert from "node:assert/strict";
import test from "node:test";
import { buildContractDocument, goodsTotal, placeName, type ContractDocumentData } from "./export-contract-document";

const base: ContractDocumentData = {
  code: "CT-2026-900",
  product: "Café especial torrado",
  quantityKg: 50,
  unitPrice: 100,
  priceUnit: "PER_KG",
  currency: "BRL",
  incoterm: "CIF",
  shipmentFrom: "2026-12-15",
  shipmentTo: "2026-12-16",
  notes: null,
  createdAt: "2026-12-14T18:00:00Z",
  buyerName: "Comprador Exemplo",
  buyerCountry: "US",
  buyerAddress: "1 Example St\nOrlando, FL",
  buyerCity: "Orlando",
  buyerTaxId: null,
  buyerContact: null,
  buyerRepresentative: null,
  sellerName: "Bispo Coffees Ltda",
  sellerTaxId: null,
  orderFreight: 1000,
  orderCurrency: "BRL",
  paymentTerms: "À vista",
  incotermLocation: null,
  exportShipment: { mode: "AIR", origin: "londrina", destination: "orlando" },
};

test("goods total follows the price unit", () => {
  assert.equal(goodsTotal(60, 10, "PER_BAG_60KG"), 10);
  assert.equal(goodsTotal(50, 100, "PER_KG"), 5000);
  assert.equal(goodsTotal(50, 300, "TOTAL"), 300);
  assert.equal(goodsTotal(0.45359237, 2, "PER_LB"), 2);
  assert.equal(placeName("são josé dos campos"), "São José dos Campos");
});

test("CIF by air: freight as separate line, total, named place at destination and explanatory note", () => {
  const doc = buildContractDocument(base);
  const total = doc.rows.find((r) => r.total);
  assert.match(total!.value.en, /6,000\.00/);
  assert.ok(doc.rows.some((r) => r.label.pt === "Frete aéreo e seguro"));
  assert.ok(doc.rows.some((r) => r.value.en === "CIF Orlando — Incoterms® 2020 · air shipment · embarque aéreo"));
  const delivery = doc.clauses.find((c) => c.title.en.startsWith("Delivery"))!;
  assert.match(delivery.body.en, /Seller shall contract the air freight and the cargo insurance to Orlando; its cost is borne by the Buyer/);
  assert.match(delivery.body.en, /Explanatory note/);
  assert.match(delivery.body.pt, /Nota explicativa/);
  const payment = doc.rows.find((r) => r.label.en === "Payment")!;
  assert.equal(payment.value.pt, "100% antecipado, antes do embarque");
  assert.equal(doc.date.pt, "14 de dezembro de 2026");
});

test("FOB by sea without freight: buyer contracts the carriage, place at origin", () => {
  const doc = buildContractDocument({ ...base, incoterm: "FOB", orderFreight: 0, exportShipment: { mode: "SEA", origin: "santos", destination: "hamburg" } });
  assert.ok(doc.rows.some((r) => r.value.en.startsWith("FOB Santos")));
  const delivery = doc.clauses.find((c) => c.title.en.startsWith("Delivery"))!;
  assert.match(delivery.body.en, /Buyer shall contract the ocean freight/);
  assert.doesNotMatch(delivery.body.en, /Explanatory note/);
  assert.equal(doc.rows.find((r) => r.total)!.value.en.includes("5,000.00"), true);
});

test("order marked in another currency but with the contract's numbers uses the contract currency", () => {
  const doc = buildContractDocument({ ...base, orderCurrency: "USD", orderSubtotal: 5000 });
  assert.ok(doc.rows.some((r) => r.value.en === "BRL 1,000.00"));
  assert.match(doc.rows.find((r) => r.total)!.value.en, /6,000\.00/);
  const other = buildContractDocument({ ...base, orderCurrency: "USD", orderSubtotal: 900 });
  assert.ok(other.rows.some((r) => r.value.en === "USD 1,000.00"));
});
