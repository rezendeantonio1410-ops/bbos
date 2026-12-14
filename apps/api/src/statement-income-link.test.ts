import assert from "node:assert/strict";
import test from "node:test";
import { looseIncomePayer, paidByOwner, pickLooseIncomes, wrongPayerLines, type LooseIncome } from "./statement-income-link";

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

test("baixa do extrato no pedido de outro cliente é desfeita e os Pix voltam para o pagador certo", () => {
  const payer = "12121212000112";
  const siblings = [
    { id: "l1", amount: 2950, taxId: payer, notes: "Baixa: P-2099-000004 · Outro" },
    { id: "l2", amount: 885, taxId: payer, notes: "Baixa: P-2099-000004 · Outro" },
    { id: "l3", amount: 120, taxId: payer, notes: "Entrada: Outras receitas" },
  ];
  const wrong = { amount: 3835, receivableTaxId: "34343434000134", receivableStatus: "PARTIALLY_PAID", orderCode: "P-2099-000004" };
  assert.deepEqual(wrongPayerLines(wrong, { taxId: payer }, siblings)?.map((l) => l.id), ["l1", "l2"]);
  // Mesmo cliente (mesma raiz de CNPJ): não mexe.
  assert.equal(wrongPayerLines({ ...wrong, receivableTaxId: "12121212000290" }, { taxId: payer }, siblings), null);
  // Título já quitado (comissão liberada) ou soma diferente: não mexe sozinho.
  assert.equal(wrongPayerLines({ ...wrong, receivableStatus: "PAID" }, { taxId: payer }, siblings), null);
  assert.equal(wrongPayerLines({ ...wrong, amount: 3000 }, { taxId: payer }, siblings), null);
  // Sem documento de um dos lados: não mexe.
  assert.equal(wrongPayerLines({ ...wrong, receivableTaxId: "" }, { taxId: payer }, siblings), null);

  // Depois de desfeita, cada Pix acha o pedido certo do pagador.
  const owner = { taxId: payer, names: ["Oficina Exemplo"] };
  const loose = [income("a", 2950, "OFICINA EXEMPLO COFFEE", payer), income("b", 885, "OFICINA EXEMPLO COFFEE", payer)];
  assert.deepEqual(pickLooseIncomes(loose, owner, 2950, "2026-11-23T12:00:00Z").map((i) => i.id), ["a"]);
  assert.deepEqual(pickLooseIncomes(loose, owner, 885, "2026-12-01T12:00:00Z").map((i) => i.id), ["b"]);
  assert.deepEqual(pickLooseIncomes(loose, { taxId: "34343434000134", names: ["Revenda Exemplo Coffee"] }, 4304.5, "2026-12-03T12:00:00Z"), []);
});
