import assert from "node:assert/strict";
import test from "node:test";
import { customerBrief, dayReview, lunchNudge, pickReminders, purchaseRhythm } from "./field-coach";

const NOW = new Date("2026-12-02T15:10:00Z"); // 12h10 em São Paulo
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

test("almoço: avisa depois de 4 h de GPS ligado, sem contar pausas, e só uma vez por dia", () => {
  const startedAt = new Date("2026-12-02T11:00:00Z"); // 8h00
  assert.equal(lunchNudge({ status: "ACTIVE", startedAt, pausedMinutes: 0, lunchAt: null, now: new Date("2026-12-02T14:59:00Z") }).due, false);
  const due = lunchNudge({ status: "ACTIVE", startedAt, pausedMinutes: 0, lunchAt: null, now: NOW });
  assert.equal(due.due, true);
  assert.equal(due.dueAt, "2026-12-02T15:00:00.000Z");
  assert.equal(lunchNudge({ status: "ACTIVE", startedAt, pausedMinutes: 20, lunchAt: null, now: NOW }).due, false);
  assert.equal(lunchNudge({ status: "ACTIVE", startedAt, pausedMinutes: 0, lunchAt: daysAgo(0), now: NOW }).due, false);
  assert.equal(lunchNudge({ status: "PAUSED", startedAt, pausedMinutes: 0, lunchAt: null, now: NOW }).due, false);
});

test("lembretes: atrasados primeiro, hoje, próximos 3 dias; ignora o que está longe", () => {
  const row = (name: string, at: Date) => ({ kind: "CUSTOMER" as const, id: name, name, nextAction: "Ligar", nextActionAt: at, district: null });
  const list = pickReminders([row("Futuro", daysAgo(-10)), row("Sexta", daysAgo(-3)), row("Hoje", new Date("2026-12-02T20:00:00Z")), row("Atrasado", daysAgo(2)), row("Velho", daysAgo(90))], NOW);
  assert.deepEqual(list.map((r) => r.name), ["Atrasado", "Hoje", "Sexta"]);
  assert.equal(list[0]!.status, "OVERDUE");
  assert.equal(list[0]!.daysLate, 2);
  assert.equal(list[1]!.status, "TODAY");
});

test("fim do dia: parabeniza acima da média, aponta ida e volta e sugere o bairro de amanhã", () => {
  const stop = (id: string, sold: number, i: number) => ({ place: { id, name: id, kind: "CUSTOMER" }, minutes: 20, sold, start: `2026-12-02T1${i}:00:00Z` });
  const review = dayReview({
    summary: { km: 40, visits: 4, visitsWithOrder: 2, revenue: 1000, kmPerVisit: 10, stoppedMinutes: 10, customerMinutes: 80, totalMinutes: 480, stops: [stop("a", 700, 1), stop("b", 0, 2), stop("c", 300, 3), stop("d", 0, 4)] },
    districtOf: { a: "Centro", b: "Gleba", c: "Centro", d: "Gleba" },
    averageConversion: 0.3,
    averageKmPerVisit: 6,
    overdue: [{ id: "x", name: "X", district: "Zona Leste", daysSince: 30, rhythm: 14 }, { id: "y", name: "Y", district: "Zona Leste", daysSince: 25, rhythm: 14 }, { id: "z", name: "Z", district: "Centro", daysSince: 20, rhythm: 14 }],
  });
  assert.match(review.congrats[0]!, /50%.*média de 30%/);
  assert.match(review.congrats.join(" "), /Centro rendeu 100%/);
  assert.match(review.kaizen.join(" "), /voltou a Centro, Gleba/);
  assert.match(review.kaizen.join(" "), /10 km por visita/);
  assert.equal(review.tomorrow?.district, "Zona Leste");
  assert.equal(review.districts[0]!.district, "Centro");
});

test("ritmo de compra é a mediana dos intervalos", () => {
  assert.equal(purchaseRhythm([daysAgo(42), daysAgo(28), daysAgo(14), daysAgo(0)]), 14);
  assert.equal(purchaseRhythm([daysAgo(1)]), null);
});

test("ficha do cliente: SWOT, Kanban, 5W2H e SPIN a partir dos dados", () => {
  const order = (d: number, total: number) => ({ date: daysAgo(d), total, products: [{ name: "Gourmet 1 kg", amount: total, kg: 5 }] });
  const brief = customerBrief({
    sellerName: "Vendedor",
    hasAddress: true,
    orders: [order(63, 500), order(49, 500), order(35, 500)],
    receivables: [
      { dueDate: daysAgo(40), paymentDate: daysAgo(30), status: "PAID", openAmount: 0 },
      { dueDate: daysAgo(30), paymentDate: daysAgo(30), status: "PAID", openAmount: 0 },
    ],
    visits: [{ visitAt: daysAgo(5), outcome: "INTERESSADO", facts: "Gostou do Gourmet e quer preço de 20 kg. Disse que o concorrente está mais barato.", nextAction: "Enviar proposta 20 kg", nextActionAt: daysAgo(-3), contactName: "Gerente" }],
    now: NOW,
  });
  assert.equal(brief.rhythm, 14);
  assert.equal(brief.daysSince, 35);
  assert.equal(brief.stage, "Inativo");
  assert.match(brief.swot.strengths[0]!, /Gourmet 1 kg em 2 meses|Gourmet 1 kg em 3 meses/);
  assert.match(brief.swot.weaknesses.join(" "), /Atrasou 1 de 2/);
  assert.match(brief.swot.opportunities[0]!, /Mostrou interesse/);
  assert.match(brief.swot.threats.join(" "), /Sem compra há 35 dias/);
  assert.match(brief.swot.threats.join(" "), /concorrente/);
  assert.equal(brief.plan.what, "Enviar proposta 20 kg");
  assert.equal(brief.plan.howMuch, "~R$ 500 (pedido médio)");
  assert.match(brief.spin.need, /a cada 14 dias/);
});

test("ficha de cliente sem pedidos sugere a primeira visita", () => {
  const brief = customerBrief({ sellerName: "V", hasAddress: false, orders: [], receivables: [], visits: [], now: NOW });
  assert.equal(brief.stage, "Novo");
  assert.equal(brief.plan.what, "Apresentar os cafés e deixar degustação");
  assert.equal(brief.plan.where, "WhatsApp ou ligação");
});
