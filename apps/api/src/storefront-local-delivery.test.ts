import assert from "node:assert/strict";
import { test } from "node:test";
import { isLondrinaPostalCode, localDeliveryOption, withLocalDelivery } from "./storefront-local-delivery";

test("CEP de Londrina: 86000-000 a 86099-999", () => {
  assert.equal(isLondrinaPostalCode("86010-000"), true);
  assert.equal(isLondrinaPostalCode("86099999"), true);
  assert.equal(isLondrinaPostalCode("86180-000"), false); // Cambé
  assert.equal(isLondrinaPostalCode("01310-100"), false);
  assert.equal(isLondrinaPostalCode("8601"), false);
});

test("entrega Bispo: R$ 12,50 junto com as transportadoras; grátis fica só ela", () => {
  const carrier = [{ serviceId: "1", providerPriceCents: 2190, deliveryDays: 3 }];
  const paid = withLocalDelivery("86020-000", carrier, false);
  assert.equal(paid.length, 2);
  assert.deepEqual(paid[0], localDeliveryOption());
  assert.equal(localDeliveryOption().providerPriceCents, 1250);
  assert.equal(localDeliveryOption().provider, "FIXED");
  assert.deepEqual(withLocalDelivery("86020-000", carrier, true), [localDeliveryOption()]);
  assert.deepEqual(withLocalDelivery("01310-100", carrier, false), carrier);
});
