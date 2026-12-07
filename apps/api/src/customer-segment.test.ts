import assert from "node:assert/strict";
import test from "node:test";
import { CUSTOMER_SEGMENTS, normalizeCustomerSegment, segmentFamily, customerPriceProfile, CUSTOMER_PRICE_TABLES } from "@bbos/shared";

test("unifica grafias e códigos de prospect no nome canônico", () => {
  assert.equal(normalizeCustomerSegment("CAFETERIA"), "Cafeteria");
  assert.equal(normalizeCustomerSegment("Cafeteria"), "Cafeteria");
  assert.equal(normalizeCustomerSegment("POSTO_CONVENIENCIA"), "Conveniência");
  assert.equal(normalizeCustomerSegment("Posto / conveniência"), "Conveniência");
  assert.equal(normalizeCustomerSegment("PADARIA_CONFEITARIA"), "Padaria");
  assert.equal(normalizeCustomerSegment("Restaurante / Hotel"), "Restaurante / Hotel");
  assert.equal(normalizeCustomerSegment("EMPRESA"), "Escritório");
  assert.equal(normalizeCustomerSegment("white label"), "White Label");
  assert.equal(normalizeCustomerSegment(""), null);
  assert.equal(normalizeCustomerSegment("xyz"), null);
  for (const s of CUSTOMER_SEGMENTS) assert.equal(normalizeCustomerSegment(s), s);
});

test("famílias: revenda, pontos de consumo e consumidor final", () => {
  assert.equal(segmentFamily("Distribuidor"), "REVENDA");
  assert.equal(segmentFamily("White Label"), "REVENDA");
  assert.equal(segmentFamily("CAFETERIA"), "CONSUMO");
  assert.equal(segmentFamily("POSTO_CONVENIENCIA"), "CONSUMO");
  assert.equal(segmentFamily("Restaurante / Hotel"), "CONSUMO");
  assert.equal(segmentFamily("E-commerce"), "CONSUMIDOR");
  assert.equal(segmentFamily(null), "OUTRO");
});


test("Food Service compartilha tabela; Cliente Final e revenda permanecem separados", () => {
  for (const segment of ["Cafeteria", "Conveniência", "Padaria", "PADARIA_CONFEITARIA", "Escritórios", "Restaurante", "Hotel", "Restaurante / Hotel", "Empório / mercado", "Varejo"])
    assert.equal(customerPriceProfile(segment), "VAREJO", segment);
  assert.equal(customerPriceProfile("Distribuidor"), "DISTRIBUIDOR");
  assert.equal(customerPriceProfile("White Label"), "WHITE_LABEL");
  assert.equal(customerPriceProfile("Exportação"), "EXPORTACAO");
  assert.equal(customerPriceProfile("Cliente Final"), "CONSUMIDOR_FINAL");
  assert.equal(customerPriceProfile("Consumidor final"), "CONSUMIDOR_FINAL");
  assert.equal(customerPriceProfile("E-commerce"), "CONSUMIDOR_FINAL");
  assert.equal(customerPriceProfile("Outro"), null);
  assert.equal(normalizeCustomerSegment("Restaurante"), "Restaurante");
  assert.equal(normalizeCustomerSegment("Hotel"), "Hotel");
  assert.equal(normalizeCustomerSegment("Restaurante / Hotel"), "Restaurante / Hotel");
  assert.equal(CUSTOMER_PRICE_TABLES.length, 5);
});


test("private White Label lookup retains exact company/customer/SKU/currency validity guards", async () => {
 const {customerPriceProfilePredicate} = await import("./customer-price-profile-sql");
 const sql=customerPriceProfilePredicate();
 for(const clause of ['negotiated."companyId"=c."companyId"','negotiated."customerId"=c.id','negotiated."productVariantId"=pp."productVariantId"','negotiated.currency=pp.currency','negotiated.active=true','negotiated."validFrom"','negotiated."validUntil"']) assert.ok(sql.includes(clause),clause);
});
