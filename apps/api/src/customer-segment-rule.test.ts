import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import { requiredSegment } from "./customer-segment-rule";

test("cliente sem segmento não é salvo", () => {
  for (const empty of [undefined, null, "", "   "]) assert.throws(() => requiredSegment(empty), BadRequestException);
});

test("segmento é gravado com o nome canônico", () => {
  assert.equal(requiredSegment("conveniencia"), "Conveniência");
  assert.equal(requiredSegment(" Cafeteria "), "Cafeteria");
});
