import assert from "node:assert/strict";
import test from "node:test";
import type { CashFlowLine } from "./finance-cashflow";
import { buildForecast, cashBufferDays, recurringOccurrences } from "./cash-forecast";

const line = (kind: CashFlowLine["kind"], dueDate: string, amount: number, counterparty: string): CashFlowLine => ({
  id: dueDate + counterparty, kind, dueDate, amount, signedAmount: kind === "RECEIVABLE" ? amount : -amount,
  document: "PED", counterparty, description: "", status: "", balance: 0, group: "",
});
// Cenário real de 26/11/2026 (valores do rascunho aprovado).
const today = new Date("2026-11-26T15:00:00Z");
const lines = [
  line("RECEIVABLE", "2026-11-23T15:00:00Z", 2070, "Cliente A"), line("RECEIVABLE", "2026-11-25T15:00:00Z", 720, "Cliente B"),
  line("RECEIVABLE", "2026-11-27T15:00:00Z", 1020, "Cliente C"), line("RECEIVABLE", "2026-11-30T15:00:00Z", 252, "Cliente E"),
  line("RECEIVABLE", "2026-12-02T15:00:00Z", 1700, "Cliente C"), line("RECEIVABLE", "2026-12-02T15:00:00Z", 288, "Cliente F"),
  line("RECEIVABLE", "2026-12-07T15:00:00Z", 2950, "Cliente A"), line("RECEIVABLE", "2026-12-11T15:00:00Z", 1086, "Cliente D"),
  line("RECEIVABLE", "2026-12-12T15:00:00Z", 520, "Cliente D"), line("RECEIVABLE", "2026-12-23T15:00:00Z", 336, "Cliente D"),
];
const recurring = [
  { id: "a", label: "Aluguel", category: "Aluguel", amount: 7991.13, dayOfMonth: 10, active: true },
  { id: "s", label: "Sanepar", category: "Água", amount: 359.54, dayOfMonth: 6, active: true },
  { id: "c", label: "Copel", category: "Energia elétrica", amount: 185.11, dayOfMonth: 6, active: true },
  { id: "g", label: "GVT", category: "Internet / telefonia", amount: 99.99, dayOfMonth: 6, active: true },
  { id: "i", label: "Seguro Itaú", category: "Seguros", amount: 1042.84, dayOfMonth: 25, active: true },
  { id: "l", label: "Locaweb", category: "Site / sistemas", amount: 120, dayOfMonth: 25, active: true },
  { id: "m", label: "Desligada", category: "Outras", amount: 999, dayOfMonth: 1, active: false },
];

test("forecast of 26/11: rent on the 10th is the worst day, R$ 3.039 at the end", () => {
  const f = buildForecast({ startBalance: 4685.49, lines, recurring, horizonDays: 30, minimum: 5000, today });
  assert.equal(f.final, 3038.88);
  assert.equal(f.worst.date, "2026-12-10");
  assert.equal(f.worst.balance, 2259.72);
  assert.equal(f.firstBelow!.date, "2026-11-26");
  assert.equal(f.inflow, 8152);
  assert.equal(f.outflowRecurring, 9798.61);
  assert.equal(f.overdueReceivable, 2790);
  assert.deepEqual(f.alerts.map((a) => a.key), ["low", "overdue", "recurring"]);
  assert.equal(f.alerts[0]!.title.replace(/\s/g, " "), "Dia 10/12 o caixa cai para R$ 2.260");
  assert.match(f.alerts[0]!.detail, /Aluguel/);
  assert.match(f.alerts[1]!.detail, /sobe de R\$\s?2\.260 para R\$\s?5\.050/);
  const rentWeek = f.weeks.find((w) => w.from <= "2026-12-10" && w.to >= "2026-12-10")!;
  assert.equal(rentWeek.outflow, 7991.13);
  assert.equal(rentWeek.low, true);
  assert.equal(f.weeks[0]!.from, "2026-11-26");
  assert.equal(f.weeks[0]!.to, "2026-11-29");
});

test("monthly occurrences respect short months and skip inactive", () => {
  assert.deepEqual(recurringOccurrences({ id: "x", label: "", category: "", amount: 1, dayOfMonth: 31, active: true }, "2026-01-15", "2026-03-31"), ["2026-01-31", "2026-02-28", "2026-03-31"]);
  assert.deepEqual(recurringOccurrences({ id: "x", label: "", category: "", amount: 1, dayOfMonth: 10, active: false }, "2026-01-15", "2026-03-31"), []);
  assert.deepEqual(recurringOccurrences({ id: "x", label: "", category: "", amount: 1, dayOfMonth: 26, active: true }, "2026-11-26", "2026-12-26"), ["2026-12-26"]);
});

test("cash buffer days (JPMorgan Chase Institute)", () => {
  assert.equal(cashBufferDays(4685.49, 37702.86), 4);
  assert.equal(cashBufferDays(1000, 0), null);
});

test("dias de caixa usam as saídas de 30 dias da API, não só os movimentos após o extrato", async () => {
  const { paidLast30Days, cashBufferDays } = await import("./cash-forecast");
  const now = Date.parse("2026-11-27T12:00:00Z");
  const onlyAfterStatement = { transactions: [{ type: "PAYMENT", occurredAt: "2026-11-26T12:00:00Z", amount: 15.1 }] };
  assert.equal(paidLast30Days(onlyAfterStatement, now), 15.1);
  assert.equal(paidLast30Days({ ...onlyAfterStatement, paidLast30Days: 37597.69 }, now), 37597.69);
  assert.equal(cashBufferDays(6740, 37597.69), 5);
});

test("previstos do dia mostram o nome do imposto, não a fórmula", async () => {
  const { plannedLabel, plannedTitle } = await import("./cash-forecast");
  const irpj = plannedTitle({ kind: "TAX", document: "IRPJ (estimativa mensal) 11/2026" });
  const csll = plannedTitle({ kind: "TAX", document: "CSLL (estimativa mensal) 11/2026" });
  assert.equal(irpj, "IRPJ");
  assert.equal(plannedLabel([{ title: irpj, detail: "15% sobre 8% das vendas" }, { title: csll, detail: "9% sobre 12% das vendas" }]), "IRPJ e CSLL");
  assert.equal(plannedLabel([{ detail: "Aluguel" }, { detail: "Internet" }, { detail: "Energia" }]), "Aluguel, Internet e Energia");
});

test("cenários, tabela por categoria e degraus do fluxo de caixa", async () => {
  const { applyAdjustments, bridgeSteps, cashScenarios, categoryMatrix, eventGroup } = await import("./cash-forecast");
  const pay = (dueDate: string, amount: number, group: string): CashFlowLine => ({ ...line("PAYABLE", dueDate, amount, "Fornecedor"), group });
  const all = [...lines, pay("2026-11-20T15:00:00Z", 500, "Café verde / matéria-prima"), pay("2026-12-01T15:00:00Z", 2000, "Café verde / matéria-prima")];
  const f = buildForecast({ startBalance: 4685.49, lines: all, recurring, horizonDays: 14, minimum: 5000, today });
  assert.equal(eventGroup({ kind: "PAYABLE", group: "Café verde / matéria-prima" }), "Café verde");
  assert.equal(eventGroup({ kind: "RECEIVABLE", group: "" }), "Clientes");

  const s = cashScenarios(f.days, 4685.49, f.overdueReceivable);
  assert.deepEqual(s.expected, f.days.map((d) => d.balance));
  assert.equal(s.collect.at(-1), round2(f.final + 2790));
  assert.equal(s.collect[2], s.expected[2]);
  assert.equal(s.collect[3], round2(s.expected[3]! + 2790));
  assert.equal(s.none.at(-1), round2(4685.49 - f.days.reduce((t, d) => t + d.outflow, 0)));

  const moved = applyAdjustments(f.days, 4685.49, [{ date: "2026-12-01", amount: 2000 }]);
  assert.equal(moved.at(-1), round2(f.final + 2000));

  const m = categoryMatrix(f.days, { inflow: f.overdueIn, outflow: f.overdueOut }, "week");
  assert.equal(m.columns[0]!.label, "26/11 a 29/11");
  const clients = m.inflow.find((r) => r.group === "Clientes")!;
  assert.equal(clients.overdue, 2790);
  assert.equal(clients.total, f.inflow);
  const green = m.outflow.find((r) => r.group === "Café verde")!;
  assert.equal(green.overdue, 500);
  assert.equal(green.total, 2000);
  assert.equal(m.ends.at(-1), f.final);

  const b = bridgeSteps(f.days, 4685.49, 2);
  assert.equal(b.inflow, f.inflow);
  assert.equal(b.end, f.final);
  assert.equal(round2(b.start + b.inflow - b.outflows.reduce((t, o) => t + o.value, 0)), f.final);
  assert.equal(b.outflows[0]!.group, "Aluguel");
});

const round2 = (v: number) => Math.round(v * 100) / 100;
