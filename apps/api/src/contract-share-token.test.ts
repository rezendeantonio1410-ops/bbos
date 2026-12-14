import assert from "node:assert/strict";
import test from "node:test";
import { contractShareToken, validContractShareToken } from "./contract-share-token";

const env = { ORDER_TRACKING_SECRET: "segredo-de-teste" };

test("contract link token is per contract and checked in constant time", () => {
  const token = contractShareToken("ct-1", env);
  assert.ok(token.length > 20);
  assert.equal(validContractShareToken("ct-1", token, env), true);
  assert.equal(validContractShareToken("ct-2", token, env), false);
  assert.equal(validContractShareToken("ct-1", "", env), false);
  assert.notEqual(token, contractShareToken("ct-2", env));
});

test("without a secret there is no public link", () => {
  assert.equal(contractShareToken("ct-1", {}), "");
  assert.equal(validContractShareToken("ct-1", "x", {}), false);
});
