import assert from "node:assert/strict";
import test from "node:test";
import {
  deliverySpeed, monthlyTotals, nextOrderEstimate, nextSignaPage, paymentDelay, paymentSummary, purchasePace,
  reportInsights, signaPageFromHash, weekOf, weeklyByLine, weeklyVolume,
} from "./signa-portal-insights";

test("página vem do endereço, com atalhos antigos e início como padrão", () => {
  assert.equal(signaPageFromHash("#pagamentos-signa"), "pagamentos-signa");
  assert.equal(signaPageFromHash("#pedidos-em-andamento"), "pedidos-signa");
  assert.equal(signaPageFromHash(""), "inicio");
  assert.equal(signaPageFromHash("#qualquer"), "inicio");
  assert.equal(nextSignaPage("inicio")?.id, "pedidos-signa");
  assert.equal(nextSignaPage("catalogo-signa"), null);
});

test("semana começa na segunda-feira", () => {
  assert.equal(weekOf("2030-01-06"), "2029-12-31"); // domingo
  assert.equal(weekOf("2030-01-07"), "2030-01-07"); // segunda
});

const points = [
  { day: "2030-01-07", kg: 10 },
  { day: "2030-01-21", kg: 6 },
  { day: "2030-02-04", kg: 40 },
  { day: "2030-02-12", kg: 20 },
  { day: "2030-02-20", kg: 30 },
];

test("semanas sem compra entram como zero e o ritmo compara 3 contra 4 semanas", () => {
  const weeks = weeklyVolume(points, "2030-02-21");
  assert.equal(weeks.length, 7);
  assert.deepEqual(weeks.map((week) => week.kg), [10, 0, 6, 0, 40, 20, 30]);
  const pace = purchasePace(points, "2030-02-21")!;
  assert.equal(pace.recentWeeklyKg, 30);
  assert.equal(pace.previousWeeklyKg, 4);
  assert.equal(pace.ratio, 7.5);
  assert.equal(purchasePace(points.slice(0, 1), "2030-01-08"), null);
});

test("próximo pedido estimado pelo ritmo recente", () => {
  const estimate = nextOrderEstimate(points, "2030-02-21")!;
  assert.equal(estimate.day, "2030-02-27"); // 30 kg a 30 kg/semana = 7 dias
  assert.equal(estimate.daysFromToday, 6);
});

const titles = [
  { code: "A", orderedAt: "2030-03-01T15:00:00Z", receivableStatus: "PAID", receivableAmount: 100, openAmount: 0, dueDate: "2030-03-01", paymentDate: "2030-03-01" },
  { code: "B", orderedAt: "2030-03-02T15:00:00Z", receivableStatus: "PAID", receivableAmount: 50, openAmount: 0, dueDate: "2030-03-02", paymentDate: "2030-03-04" },
  { code: "C", orderedAt: "2030-03-05T15:00:00Z", receivableStatus: "OPEN", receivableAmount: 30, openAmount: 30, dueDate: "2030-03-06", paymentDate: null },
  { code: "D", orderedAt: "2030-03-09T15:00:00Z", receivableStatus: "OPEN", receivableAmount: 20, openAmount: 20, dueDate: "2030-03-09", paymentDate: null },
  { code: "E", orderedAt: "2030-03-09T15:00:00Z", receivableStatus: null },
];

test("resumo de pagamentos: aberto por prazo, pago e pontualidade", () => {
  const s = paymentSummary(titles, "2030-03-09");
  assert.equal(s.titles, 4);
  assert.equal(s.total, 200);
  assert.equal(s.open, 50);
  assert.equal(s.paid, 150);
  assert.equal(s.paidPct, 75);
  assert.equal(s.overdue, 30);
  assert.equal(s.overdueCount, 1);
  assert.equal(s.dueToday, 20);
  assert.equal(s.onTime, 1);
  assert.equal(s.late, 1);
  assert.equal(s.maxLateDays, 2);
  assert.equal(s.lateAllOnWeekend, true); // 02/03/2030 é sábado
});

test("título sem status nunca vira pago", () => {
  assert.equal(paymentDelay(titles[4]!, "2030-03-09"), null);
  assert.deepEqual(paymentDelay(titles[1]!, "2030-03-09"), { kind: "late-paid", days: 2 });
  assert.deepEqual(paymentDelay(titles[2]!, "2030-03-09"), { kind: "overdue", days: 3 });
  assert.deepEqual(paymentDelay(titles[3]!, "2030-03-09"), { kind: "due-today", days: 0 });
});

test("entrega rápida conta só pedidos com previsão", () => {
  const speed = deliverySpeed([
    { code: "X1", orderedAt: "2030-04-01T14:00:00Z", expectedDeliveryDate: "2030-04-02T00:00:00Z", status: "DELIVERED" },
    { code: "X2", orderedAt: "2030-04-01T14:00:00Z", expectedDeliveryDate: "2030-04-04T00:00:00Z", status: "DELIVERED" },
    { code: "X3", orderedAt: "2030-04-01T14:00:00Z", expectedDeliveryDate: null, status: "DELIVERED" },
  ])!;
  assert.equal(speed.total, 2);
  assert.equal(speed.fast, 1);
  assert.deepEqual(speed.exceptions, [{ code: "X2", days: 3 }]);
});

const rows = [
  { day: "2030-01-07", line: "Clássicos", kilograms: 8, orderValue: 80 },
  { day: "2030-01-21", line: "Reserva", kilograms: 2, orderValue: 40 },
  { day: "2030-02-04", line: "Clássicos", kilograms: 10, orderValue: 100 },
  { day: "2030-02-12", line: "Reserva", kilograms: 10, orderValue: 200 },
  { day: "2030-02-20", line: "Outra", kilograms: 1, orderValue: 10 },
];

test("relatórios: semanas por linha, meses e leituras", () => {
  const weeks = weeklyByLine(rows, "2030-02-21");
  assert.equal(weeks.length, 7);
  assert.deepEqual(weeks[0]!.values, [8, 0, 0]); // Clássicos, Reserva, Outra
  const months = monthlyTotals(rows);
  assert.deepEqual(months.map((m) => [m.month, m.kg, m.value]), [["2030-01", 10, 120], ["2030-02", 21, 310]]);
  const insights = reportInsights(rows, "2030-02-21");
  assert.equal(insights.length, 3);
  assert.match(insights[0]!.title, /cresceu/);
  assert.equal(insights[1]!.title, "Reserva ganhou espaço.");
  assert.match(insights[1]!.detail, /de 20% para 48%/);
  assert.equal(insights[2]!.title, "Clássicos é a base.");
  assert.equal(reportInsights([], "2030-02-21").length, 0);
});
