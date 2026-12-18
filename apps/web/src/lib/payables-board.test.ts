import assert from "node:assert/strict";
import test from "node:test";
import { categoryLabel, filterRows, groupRows, matchesSearch, originOf, statusOf, summary, type BoardPayable } from "./payables-board";

const base = (over: Partial<BoardPayable>): BoardPayable => ({
  id: over.id ?? "p1",
  description: "Compra",
  category: "COMPRA_CAFE_VERDE",
  dueDate: "2026-12-18T15:00:00.000Z",
  amount: 1000,
  openAmount: 1000,
  status: "OPEN",
  ...over,
});

const rows: [BoardPayable, BoardPayable, BoardPayable, BoardPayable, BoardPayable] = [
  base({ id: "a", accountNumber: "PG-0001", invoiceNumbers: ["1001"], purchase: { id: "c1", purchaseNumber: "CP-2026-000001" }, installmentNumber: 1, installmentCount: 2, supplier: { name: "Fornecedor Exemplo" } }),
  base({ id: "b", accountNumber: "PG-0002", dueDate: "2026-12-23T15:00:00.000Z", openAmount: 500 }),
  base({ id: "c", accountNumber: "PG-0003", status: "CANCELLED", openAmount: 0, source: "NFE_ENTRADA", documentNumber: "1001-001" }),
  base({ id: "d", accountNumber: "PG-0004", status: "PAID", openAmount: 0, dueDate: "2026-12-10T15:00:00.000Z" }),
  base({ id: "e", accountNumber: "PG-0005", dueDate: "2026-12-15T15:00:00.000Z", openAmount: 70 }),
];

test("due today, late and next days are told apart", () => {
  assert.equal(statusOf(rows[0], "2026-12-18").label, "Vence hoje");
  assert.equal(statusOf(rows[1], "2026-12-18").label, "A pagar");
  assert.equal(statusOf(rows[2], "2026-12-18").label, "Cancelada");
  assert.equal(statusOf(rows[4], "2026-12-18").label, "Vencida");
  const s = summary(rows, "2026-12-18");
  assert.equal(s.today.count, 1);
  assert.deepEqual(s.today.invoices, ["1001"]);
  assert.equal(s.week.total, 500);
  assert.equal(s.late.total, 70);
  assert.equal(s.open.total, 1570);
});

test("cancelled bills stay hidden unless asked for", () => {
  assert.deepEqual(filterRows(rows, "open", false, "").map((r) => r.id), ["a", "b", "e"]);
  assert.ok(filterRows(rows, "open", true, "").some((r) => r.id === "c"));
  assert.deepEqual(filterRows(rows, "paid", false, "").map((r) => r.id), ["d"]);
  const groups = groupRows(filterRows(rows, "open", false, ""), "2026-12-18");
  assert.deepEqual(groups.map((g) => g.key), ["late", "today", "week"]);
});

test("search finds by account number, NF and supplier; labels read well", () => {
  assert.ok(matchesSearch(rows[0], "pg-0001"));
  assert.ok(matchesSearch(rows[0], "NF 1001"));
  assert.ok(matchesSearch(rows[0], "exemplo"));
  assert.ok(!matchesSearch(rows[1], "1001"));
  assert.deepEqual(originOf(rows[0]), { title: "Compra CP-2026-000001", detail: "parcela 1 de 2" });
  assert.equal(categoryLabel("INSUMOS_E_SERVICOS"), "Insumos e serviços");
  assert.equal(categoryLabel("Aluguel"), "Aluguel");
});
