import assert from "node:assert/strict";
import { test } from "node:test";
import { cashWeeks, monthlyMix, monthlyTrend, pareto, receivableAging, rentByCompetence, weekdays, type FiscalSale } from "./executive-trends";

const sale = (day: string, amount: number, name = "Cliente A", extra: Partial<FiscalSale> = {}): FiscalSale => ({
  day, amount, customerKey: name, customerName: name, segment: null, partnerB2B: false, webStore: false, ...extra,
});

test("aluguel pago no mês seguinte vira competência do mês anterior; excedente é juros", () => {
  const r = rentByCompetence([{ day: "2026-03-16", amount: 1100 }], 1000, "2026-05");
  assert.equal(r.rent.get("2026-02"), 1000);
  assert.equal(r.interest.get("2026-03"), 100);
  // Meses seguintes sem pagamento entram com o valor fixo previsto.
  assert.equal(r.rent.get("2026-03"), 1000);
  assert.equal(r.rent.get("2026-05"), 1000);
  assert.ok(r.expected.has("2026-04"));
  assert.ok(!r.expected.has("2026-02"));
});

test("resultado mensal: receita por nota, compra de café fora, aluguel e juros separados", () => {
  const months = monthlyTrend({
    sales: [sale("2026-01-10", 500), sale("2026-02-05", 2000), sale("2026-03-02", 3000)],
    payables: [
      { day: "2026-02-03", category: "Embalagens", amount: 200 },
      { day: "2026-03-16", category: "Aluguel", amount: 1100 },
      { day: "2026-03-05", category: "COMPRA_CAFE_VERDE", amount: 5000 },
      { day: "2026-03-06", category: "Tarifas bancárias", amount: 10 },
    ],
    monthlyRent: 1000,
    currentMonth: "2026-03",
    today: "2026-03-20",
  });
  assert.deepEqual(months.map((m) => m.month), ["2026-01", "2026-02", "2026-03"]);
  const feb = months[1]!;
  assert.equal(feb.revenue, 2000);
  assert.equal(feb.rent, 1000);
  assert.equal(feb.operating, 200);
  assert.equal(feb.result, 800);
  const mar = months[2]!;
  assert.equal(mar.finance, 110); // juros 100 + tarifa 10
  assert.equal(mar.rent, 1000);
  assert.equal(mar.rentExpected, true);
  assert.equal(mar.operating, 0); // café verde é estoque
  assert.equal(mar.partial, true);
});

test("mix, curva ABC, dia da semana", () => {
  const sales = [sale("2026-03-02", 800, "Parceira", { partnerB2B: true }), sale("2026-03-03", 150, "Loja", { segment: "Distribuidor" }), sale("2026-03-09", 50, "Outro")];
  const mix = monthlyMix(sales, ["2026-03"]);
  assert.equal(mix[0]!.total, 1000);
  assert.equal(mix[0]!.groups[0]!.name, "Signa · parceira B2B");
  const abc = pareto(sales, 2);
  assert.equal(abc.rows[0]!.cumulative, 80);
  assert.equal(abc.for80, 1);
  assert.equal(abc.rest?.value, 50);
  assert.ok(abc.hhi > 0.6);
  assert.deepEqual(weekdays(sales), [2, 1, 0, 0, 0, 0, 0]);
});

test("a receber por faixa e caixa das próximas semanas", () => {
  const aging = receivableAging([{ due: "2026-03-01", open: 100 }, { due: "2026-03-10", open: 50 }, { due: "2026-03-15", open: 30 }, { due: "2026-04-30", open: 20 }], "2026-03-10");
  assert.deepEqual(aging, { overdue: 100, today: 50, next7: 30, later: 20, overdueCount: 1 });
  const weeks = cashWeeks({
    cash: 1000,
    today: "2026-03-10",
    receivables: [{ due: "2026-03-12", open: 300 }],
    payables: [{ due: "2026-03-01", open: 100 }, { due: "2026-03-18", open: 200 }],
    recurring: [{ dayOfMonth: 25, amount: 50, label: "Seguro" }],
    recurringCovered: () => false,
  });
  assert.deepEqual(weeks.map((w) => [w.inflow, w.outflow, w.balance]), [[300, 100, 1200], [0, 200, 1000], [0, 50, 950], [0, 0, 950]]);
});
