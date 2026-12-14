import assert from "node:assert/strict";
import test from "node:test";
import { looseIncomePayer, paidByOwner, pickLooseIncomes, type LooseIncome } from "./statement-income-link";

const income = (id: string, amount: number, payer: string, doc = "00000000191", day = "2026-12-14"): LooseIncome => ({
  id,
  amount,
  occurredAt: `${day}T12:00:00Z`,
  description: `Extrato bancário · ${payer} · CNPJ/CPF ${doc}`,
});

test("reads the payer from the loose income description", () => {
  assert.deepEqual(looseIncomePayer("Extrato bancário · CLIENTE EXEMPLO SILVA · CNPJ/CPF 00000000191"), { name: "CLIENTE EXEMPLO SILVA", taxId: "00000000191" });
  assert.deepEqual(looseIncomePayer("Extrato bancário · ALGUEM · CNPJ/CPF -"), { name: "ALGUEM", taxId: "" });
});

test("two Pix from the same customer that add up to the open amount are picked", () => {
  const owner = { taxId: "", names: ["Cliente Exemplo Silva"] };
  const list = [income("a", 5000, "CLIENTE EXEMPLO SILVA"), income("b", 4500, "CLIENTE EXEMPLO SILVA"), income("c", 4500, "OUTRA PESSOA LTDA", "11222333000181")];
  assert.deepEqual(pickLooseIncomes(list, owner, 9500, "2026-12-14T12:00:00Z").map((i) => i.id).sort(), ["a", "b"]);
});

test("document wins over name; no exact sum means no suggestion", () => {
  assert.equal(paidByOwner(income("a", 10, "CLIENTE EXEMPLO SILVA", "00000000191"), { taxId: "99999999999", names: ["Cliente Exemplo Silva"] }), false);
  assert.equal(paidByOwner(income("a", 10, "OUTRO NOME", "00000000191"), { taxId: "00000000191", names: [] }), true);
  assert.equal(paidByOwner(income("a", 10, "CLIENTE ROCHA", ""), { taxId: "", names: ["Cliente Exemplo Silva"] }), false);
  const owner = { taxId: "", names: ["Cliente Exemplo Silva"] };
  assert.deepEqual(pickLooseIncomes([income("a", 5000, "CLIENTE EXEMPLO SILVA")], owner, 9500, "2026-12-14T12:00:00Z"), []);
});
