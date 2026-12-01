import assert from "node:assert/strict";
import test from "node:test";
import { mergeInternalOrderChannel } from "./internal-order-channel";

const distributor = Object.freeze({ salesChannelId: "distributor", salesChannelType: "DISTRIBUIDOR", currency: "BRL", unitPrice: 55 });
const whiteLabel = Object.freeze({ salesChannelId: "white-label", salesChannelType: "OUTRO", currency: "BRL", unitPrice: 84 });
test("Distribuidor + White Label keeps line prices and the customer channel regardless of item order", () => {
  for (const items of [[distributor, whiteLabel], [whiteLabel, distributor]]) {
    const channel = items.reduce<Parameters<typeof mergeInternalOrderChannel>[0]>((selected, item) => mergeInternalOrderChannel(selected, item, "Distribuidor"), undefined);
    assert.equal(channel?.salesChannelId, "distributor");
    assert.equal(items.reduce((total, item) => total + item.unitPrice, 0), 139);
    assert.equal(distributor.unitPrice, 55);
    assert.equal(whiteLabel.unitPrice, 84);
  }
});
test("mixed tables cannot bypass export, marketplace or currency separation", () => {
  for (const incoming of [
    { ...whiteLabel, salesChannelType: "EXPORTACAO" },
    { ...whiteLabel, salesChannelType: "ECOMMERCE" },
    { ...whiteLabel, currency: "USD" },
  ]) for (const [a,b] of [[distributor,incoming],[incoming,distributor]] as const) assert.throws(() => mergeInternalOrderChannel(a,b,"Distribuidor"));
  assert.throws(() => mergeInternalOrderChannel({ ...distributor, currency: "USD" }, { ...whiteLabel, currency: "USD" }, "Distribuidor"));
  assert.equal(mergeInternalOrderChannel(undefined, { ...whiteLabel, salesChannelType: "EXPORTACAO", currency: "USD" })?.salesChannelType, "EXPORTACAO");
});
