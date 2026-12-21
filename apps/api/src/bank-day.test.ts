import assert from "node:assert/strict";
import { test } from "node:test";
import { bankDay } from "./bank-day";

test("dia do extrato continua o mesmo no horário de Brasília", () => {
  const day = bankDay("2026-12-18");
  assert.equal(day.toISOString(), "2026-12-18T12:00:00.000Z");
  assert.equal(day.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }), "18/12/2026");
  assert.equal(day.toLocaleDateString("pt-BR", { timeZone: "America/Rio_Branco" }), "18/12/2026");
  assert.equal(bankDay("2026-12-18T15:30:00-03:00").toISOString(), "2026-12-18T18:30:00.000Z");
});
