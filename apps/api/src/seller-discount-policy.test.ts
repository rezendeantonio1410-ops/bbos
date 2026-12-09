import assert from "node:assert/strict";
import test from "node:test";
import { calculateSalesLineDiscount, SELLER_DISCOUNT_AUTO_PERCENT, SELLER_DISCOUNT_MAX_PERCENT, sellerDiscountDecision } from "@bbos/shared";

test("faixas do desconto do vendedor: até 8% na hora, até 11% com aprovação", () => {
  assert.equal(SELLER_DISCOUNT_AUTO_PERCENT, 8);
  assert.equal(SELLER_DISCOUNT_MAX_PERCENT, 11);
  assert.equal(sellerDiscountDecision(0), "NONE");
  assert.equal(sellerDiscountDecision(5), "AUTO");
  assert.equal(sellerDiscountDecision(8), "AUTO");
  assert.equal(sellerDiscountDecision(8.001), "AUTO");
  assert.equal(sellerDiscountDecision(8.5), "APPROVAL");
  assert.equal(sellerDiscountDecision(11), "APPROVAL");
  assert.equal(sellerDiscountDecision(11.5), "BLOCKED");
});

test("acima de 11% o cálculo da linha bloqueia o vendedor", () => {
  const ok = calculateSalesLineDiscount({ officialUnitPrice: 100, discountAmount: "11", maxDiscountPercent: SELLER_DISCOUNT_MAX_PERCENT });
  assert.equal(ok.valid, true);
  assert.equal(sellerDiscountDecision(ok.discountPercent), "APPROVAL");
  const eight = calculateSalesLineDiscount({ officialUnitPrice: 80, discountAmount: "6.4", maxDiscountPercent: SELLER_DISCOUNT_MAX_PERCENT });
  assert.equal(eight.valid, true);
  assert.equal(sellerDiscountDecision(eight.discountPercent), "AUTO");
  const blocked = calculateSalesLineDiscount({ officialUnitPrice: 100, discountAmount: "12", maxDiscountPercent: SELLER_DISCOUNT_MAX_PERCENT });
  assert.equal(blocked.valid, false);
  assert.match(blocked.message ?? "", /11,00%/);
});
