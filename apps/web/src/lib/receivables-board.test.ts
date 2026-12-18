import assert from "node:assert/strict";
import test from "node:test";
import { filterRows, groupRows, matchesSearch, statusOf, summary, type BoardReceivable } from "./receivables-board";

const base = (over: Partial<BoardReceivable>): BoardReceivable => ({
  id: "r",
  issueDate: "2026-12-01T12:00:00.000Z",
  dueDate: "2026-12-18T15:00:00.000Z",
  amount: 100,
  openAmount: 100,
  status: "OPEN",
  ...over,
});

const rows: [BoardReceivable, BoardReceivable, BoardReceivable, BoardReceivable, BoardReceivable] = [
  base({ id: "a", accountNumber: "RC-0001", invoiceNumber: "82", customer: { name: "Cafeteria Exemplo" }, salesOrder: { code: "PV-2026-0001" } }),
  base({ id: "b", accountNumber: "RC-0002", dueDate: "2026-12-10T15:00:00.000Z", openAmount: 50, status: "PARTIALLY_PAID" }),
  base({ id: "c", accountNumber: "RC-0003", dueDate: "2026-12-22T15:00:00.000Z", openAmount: 30 }),
  base({ id: "d", accountNumber: "RC-0004", status: "PAID", openAmount: 0, dueDate: "2026-12-05T15:00:00.000Z" }),
  base({ id: "e", accountNumber: "RC-0005", dueDate: "2027-01-20T15:00:00.000Z", openAmount: 20 }),
];

test("overdue, due today and upcoming titles are labelled in plain words", () => {
  assert.equal(statusOf(rows[0], "2026-12-18").label, "Vence hoje");
  assert.equal(statusOf(rows[1], "2026-12-18").label, "Vencido há 8 dias");
  assert.equal(statusOf(rows[2], "2026-12-18").label, "A receber");
  assert.equal(statusOf(rows[3], "2026-12-18").label, "Recebido");
  const s = summary(rows, "2026-12-18");
  assert.deepEqual([s.late.total, s.today.total, s.week.total, s.open.total], [50, 100, 30, 200]);
});

test("groups follow urgency and the open view hides received titles", () => {
  const open = filterRows(rows, "open", "");
  assert.deepEqual(open.map((r) => r.id), ["a", "b", "c", "e"]);
  assert.deepEqual(groupRows(open, "2026-12-18").map((g) => g.key), ["late", "today", "week", "later"]);
  assert.deepEqual(filterRows(rows, "paid", "").map((r) => r.id), ["d"]);
});

test("search finds by title number, NF, order and customer", () => {
  assert.ok(matchesSearch(rows[0], "rc-0001"));
  assert.ok(matchesSearch(rows[0], "NF 82"));
  assert.ok(matchesSearch(rows[0], "pv-2026-0001"));
  assert.ok(matchesSearch(rows[0], "exemplo"));
  assert.ok(!matchesSearch(rows[2], "82"));
});
