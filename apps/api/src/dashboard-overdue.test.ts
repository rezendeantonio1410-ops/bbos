import assert from "node:assert/strict";
import { test } from "node:test";
import { startOfTodaySaoPaulo } from "./dashboard.service";

test("vence hoje não conta como vencido: corte é 00:00 de São Paulo", () => {
  assert.equal(startOfTodaySaoPaulo(new Date("2026-03-10T13:00:00Z")).toISOString(), "2026-03-10T03:00:00.000Z");
  // 22h de 09/03 em São Paulo ainda é dia 09.
  assert.equal(startOfTodaySaoPaulo(new Date("2026-03-10T01:00:00Z")).toISOString(), "2026-03-09T03:00:00.000Z");
});
