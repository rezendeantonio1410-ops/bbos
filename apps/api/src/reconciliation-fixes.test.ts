import assert from "node:assert/strict";
import test from "node:test";
import { planFixes, type FixLine, type FixReceivable } from "./reconciliation-fixes";

const DOC = "11222333000181";
const line = (over: Partial<FixLine> & { id: string; amount: number }): FixLine => ({
  occurredAt: "2026-03-10",
  status: "PENDING",
  taxId: DOC,
  counterparty: "TORRADORA EXEMPLO LTDA",
  current: [],
  loose: false,
  relink: null,
  ...over,
});
const rec = (over: Partial<FixReceivable> & { id: string; open: number }): FixReceivable => ({
  label: over.id,
  customer: "Torradora Exemplo",
  taxId: DOC,
  total: over.open,
  dueDate: "2026-03-01",
  ...over,
});

test("moves a statement Pix that duplicates a manual one, then uses the freed amount for the installment", () => {
  const fixes = planFixes({
    lines: [
      line({ id: "a", amount: 300, occurredAt: "2026-03-08", status: "MATCHED", current: [{ receivableId: "r1", label: "P-1", amount: 300 }] }),
      line({ id: "b", amount: 1000, occurredAt: "2026-03-10", status: "MATCHED", loose: true }),
      line({ id: "c", amount: 450, relink: { label: "P-3" } }),
    ],
    manual: [{ paymentId: "m1", receivableId: "r2", label: "P-2", customer: "Torradora Exemplo", taxId: DOC, amount: 300, paidAt: "2026-03-08" }],
    receivables: [rec({ id: "r1", label: "P-1", open: 700, total: 2000 })],
  });
  assert.deepEqual(fixes.map((f) => [f.itemId, f.kind]), [["a", "MANUAL"], ["b", "INSTALLMENT"], ["c", "RELINK"]]);
  assert.deepEqual(fixes[0]!.body, { paymentId: "m1" });
  assert.match(fixes[0]!.detail, /P-1 passa a faltar R\$ 1\.000,00/);
  assert.deepEqual(fixes[1]!.body, { receivableId: "r1" });
  assert.equal(fixes[1]!.after, "a");
  assert.match(fixes[1]!.detail, /parcela do P-1.*que fica pago/);
  assert.deepEqual(fixes[2]!.body, { relink: true });
});

test("does not guess when two lines could be the manual Pix", () => {
  const fixes = planFixes({
    lines: [
      line({ id: "a", amount: 300, status: "MATCHED", current: [{ receivableId: "r1", label: "P-1", amount: 300 }] }),
      line({ id: "b", amount: 300, status: "MATCHED", current: [{ receivableId: "r3", label: "P-3", amount: 300 }] }),
    ],
    manual: [{ paymentId: "m1", receivableId: "r2", label: "P-2", customer: "Torradora Exemplo", taxId: DOC, amount: 300, paidAt: "2026-03-10" }],
    receivables: [],
  });
  assert.equal(fixes.length, 0);
});

test("never links another customer's order", () => {
  const fixes = planFixes({
    lines: [line({ id: "a", amount: 500, taxId: "99888777000166", counterparty: "OUTRA EMPRESA" })],
    manual: [],
    receivables: [rec({ id: "r1", open: 500 })],
  });
  assert.equal(fixes.length, 0);
});

test("installment: prefers the exact open amount, otherwise only a single fitting order", () => {
  const exact = planFixes({ lines: [line({ id: "a", amount: 500 })], manual: [], receivables: [rec({ id: "r1", open: 900, dueDate: "2026-01-01" }), rec({ id: "r2", open: 500, dueDate: "2026-02-01" })] });
  assert.deepEqual(exact[0]!.body, { receivableId: "r2" });
  const ambiguous = planFixes({ lines: [line({ id: "a", amount: 500 })], manual: [], receivables: [rec({ id: "r1", open: 900 }), rec({ id: "r2", open: 800 })] });
  assert.equal(ambiguous.length, 0);
  const tooBig = planFixes({ lines: [line({ id: "a", amount: 500 })], manual: [], receivables: [rec({ id: "r1", open: 400 })] });
  assert.equal(tooBig.length, 0);
});

test("order made by a partner for an end customer: the partner's Pix is recognized as payment", () => {
  const fixes = planFixes({
    lines: [
      line({ id: "a", amount: 300, occurredAt: "2026-03-08", status: "MATCHED", current: [{ receivableId: "r1", label: "P-1", amount: 300 }] }),
      line({ id: "b", amount: 1000, occurredAt: "2026-03-10", status: "MATCHED", loose: true }),
    ],
    // P-2 está no nome do cliente final (CPF fictício), criado pela torradora no portal.
    manual: [{ paymentId: "m1", receivableId: "r2", label: "P-2", customer: "Cliente Final Exemplo", taxId: "00000000191", payers: [{ name: "Torradora Exemplo Ltda", taxId: DOC }], amount: 300, paidAt: "2026-03-09" }],
    receivables: [rec({ id: "r1", label: "P-1", open: 700, total: 2000 })],
  });
  assert.deepEqual(fixes.map((f) => [f.itemId, f.kind]), [["a", "MANUAL"], ["b", "INSTALLMENT"]]);
  // Sem o parceiro, não sugere: o CPF do cliente final não é quem pagou.
  const none = planFixes({
    lines: [line({ id: "a", amount: 300, status: "MATCHED", current: [{ receivableId: "r1", label: "P-1", amount: 300 }] })],
    manual: [{ paymentId: "m1", receivableId: "r2", label: "P-2", customer: "Cliente Final Exemplo", taxId: "00000000191", amount: 300, paidAt: "2026-03-09" }],
    receivables: [],
  });
  assert.equal(none.length, 0);
});
