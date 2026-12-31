import test from "node:test";
import assert from "node:assert/strict";
import { cashFreshness, cautiousProjection, closedAverage, dayReference, marginTrust, pctChange, periodChange, cashScenario, founderPhotos, goalProgress, groupBars, journeyStations, monthProjection, monthReading, productPhoto, stuckStation, trendLine, type DayGroups } from "./central-clean";

test("foto do produto pelo nome; sem foto quando não reconhece", () => {
  assert.equal(productPhoto("2× Caramelo Chocolate"), "/brand/products/frontal/caramelo.jpg");
  assert.equal(productPhoto("1× Singular Frutado e mais 1"), "/brand/products/frontal/singular.jpg");
  assert.equal(productPhoto("3× Espresso Clássico"), null);
  assert.equal(productPhoto(null), null);
});

test("jornada: expedição soma a fila online e leva para onde o pedido está", () => {
  const online = journeyStations({ greenDays: 60, roastBehindKg: 0, toShip: 0, late: 0, online: 13 });
  assert.equal(online[2]!.status, "13 pedidos para sair");
  assert.equal(online[2]!.href, "/vendas/online");
  const both = journeyStations({ greenDays: 60, roastBehindKg: 0, toShip: 2, late: 0, online: 13, onlineLate: 1 });
  assert.equal(both[2]!.status, "15 pedidos para sair");
  assert.equal(both[2]!.href, "/pedidos");
  assert.equal(both[2]!.tone, "bad");
});

test("jornada: só o estado; vermelho onde o café parou", () => {
  const ok = journeyStations({ greenDays: 60, roastBehindKg: 0, toShip: 0, late: 0 });
  assert.deepEqual(ok.map((s) => s.tone), ["ok", "ok", "ok", "ok"]);
  assert.equal(stuckStation(ok), -1);
  const s = journeyStations({ greenDays: 28, roastBehindKg: 56, toShip: 8, late: 0 });
  assert.deepEqual(s.map((x) => x.status), ["comprar logo", "atrasada", "8 pedidos para sair", "entregas em dia"]);
  assert.equal(stuckStation(s), 0);
  // 14 dias de café verde é atenção (âmbar); vermelho só quando trava a torra.
  assert.equal(journeyStations({ greenDays: 14, roastBehindKg: 0, toShip: 0, late: 0 })[0]!.tone, "warn");
  assert.equal(journeyStations({ greenDays: 3, roastBehindKg: 0, toShip: 0, late: 0 })[0]!.tone, "bad");
  const late = journeyStations({ greenDays: 28, roastBehindKg: 0, toShip: 1, late: 1 });
  assert.equal(late[2]!.status, "1 pedido para sair");
  assert.equal(late[3]!.status, "1 entrega atrasada");
  assert.equal(stuckStation(late), 2);
});

test("meta: % feito contra onde deveria estar hoje", () => {
  assert.equal(goalProgress(20000, null, 28, 30), null);
  const g = goalProgress(18400, 20000, 28, 30)!;
  assert.equal(g.percent, 92);
  assert.equal(g.expected, 93);
  assert.equal(g.onTrack, false);
  assert.equal(g.missing, 1600);
  assert.equal(g.daysLeft, 2);
});

test("barras: semanas de segunda a domingo e os últimos 14 dias", () => {
  const days: DayGroups[] = [
    { day: "2026-10-05", groups: { "Mercado Livre": 100 } },
    { day: "2026-11-27", groups: { "Mercado Livre": 1200, Distribuidores: 1300 } },
    { day: "2026-11-28", groups: { "Loja online": 50 } },
  ];
  const weeks = groupBars(days, "weeks", "2026-10-05", "2026-11-28");
  assert.equal(weeks.length, 8);
  assert.equal(weeks[0]!.label, "05/10");
  assert.equal(weeks[0]!.total, 100);
  assert.equal(weeks[7]!.label, "23/11");
  assert.equal(weeks[7]!.total, 2550);
  const d = groupBars(days, "days", "2026-10-05", "2026-11-28");
  assert.equal(d.length, 14);
  assert.equal(d[13]!.label, "28/11");
  assert.equal(d[12]!.values.Distribuidores, 1300);
  // A semana de 23/11 só tem 6 dias até 28/11: fica marcada como parcial; as outras, fechadas.
  assert.equal(weeks[7]!.partial, true);
  assert.equal(weeks[7]!.days, 6);
  assert.equal(weeks[6]!.partial, false);
  assert.equal(d[13]!.partial, true);
  assert.equal(d[12]!.partial, false);
});

test("média de referência: só períodos fechados, o atual fica de fora", () => {
  const bar = (total: number, partial = false) => ({ label: "", title: "", values: {}, total, days: partial ? 3 : 7, partial });
  assert.deepEqual(closedAverage([bar(336), bar(13200), bar(11500), bar(18200), bar(10000), bar(17100, true)], 4), { average: 13225, count: 4 });
  assert.equal(closedAverage([bar(500, true)], 4), null);
});

test("selo da margem: confiável com 100% de custo de torra; estimada quando falta algo", () => {
  assert.equal(marginTrust(59, 100).label, "Confiável");
  assert.equal(marginTrust(59, 100).text, "100% das vendas com custo de torra");
  assert.equal(marginTrust(59, 80).label, "Estimada");
  assert.equal(marginTrust(59, 100, ["Frete"]).text, "falta frete");
  assert.equal(marginTrust(null, 0).label, "Sem dado");
});

test("variação em %: sinal e sem base", () => {
  assert.equal(pctChange(22800, 7800), "+192%");
  assert.equal(pctChange(77, 100), "−23%");
  assert.equal(pctChange(10, 0), null);
});

test("leitura do mês e fotos de quem está logado", () => {
  const text = monthReading([
    { name: "Distribuidores", revenue: 3000 }, { name: "Signa · parceira B2B", revenue: 2900 },
    { name: "White Label (Bispo)", revenue: 2000 }, { name: "Pontos de consumo", revenue: 1500 },
    { name: "Mercado Livre", revenue: 600 }, { name: "Loja online", revenue: 0 },
  ])!;
  assert.match(text, /Distribuidores e Signa somam 59% do mês/);
  assert.match(text, /R\$ 1,5 mil/);
  assert.equal(monthReading([]), null);
  assert.equal(founderPhotos("Suzi").me?.name, "Suzi");
  assert.equal(founderPhotos("José").partner?.name, "Suzi");
  assert.equal(founderPhotos("Maikon").me, null);
});

test("tendência, cenário de caixa e projeção do mês", () => {
  const t = trendLine([100, 200, 300]);
  assert.equal(t.slope, 100);
  assert.equal(t.at(3), 400);
  assert.equal(trendLine([]).slope, 0);
  const sc = cashScenario([1000, 900, 800, -100], 2000, 50)!;
  assert.equal(sc.perWeek, 1000);
  assert.deepEqual(sc.values, [1000, 900, 1800, 1900]);
  assert.equal(cashScenario([1], 2000, null), null);
  assert.equal(monthProjection(2800, 28, 30), 3000);
});

test("previsão cautelosa soma os pedidos grandes uma vez só", () => {
  // 42.700 feitos até o dia 15, 19.900 em pedidos grandes: ritmo normal 1.520/dia por mais 16 dias.
  assert.equal(Math.round(cautiousProjection(42_700, 19_900, 15, 31)), 67_020);
  assert.equal(Math.round(cautiousProjection(30_000, 0, 15, 30)), 60_000);
  assert.equal(cautiousProjection(10_000, 20_000, 10, 30), 10_000);
  assert.equal(cautiousProjection(5_000, 0, 0, 30), 5_000);
});

test("saldo de caixa fica desatualizado com extrato de mais de 3 dias", () => {
  assert.deepEqual(cashFreshness("2026-12-15", "2026-12-15"), { tone: "ok", days: 0 });
  assert.deepEqual(cashFreshness("2026-12-12", "2026-12-15"), { tone: "ok", days: 3 });
  assert.deepEqual(cashFreshness("2026-12-10", "2026-12-15"), { tone: "stale", days: 5 });
  assert.deepEqual(cashFreshness(null, "2026-12-15"), { tone: "missing", days: null });
});

test("comparação do mesmo período", () => {
  assert.deepEqual(periodChange(341, 137), { up: true, text: "2,5×" });
  assert.deepEqual(periodChange(110, 100), { up: true, text: "▲ 10%" });
  assert.deepEqual(periodChange(77, 100), { up: false, text: "▼ 23%" });
  assert.equal(periodChange(10, 0), null);
});

test("vendas de hoje sem venda: ontem e a média do mesmo dia da semana", () => {
  const days: DayGroups[] = [
    { day: "2026-11-18", groups: { Cafeterias: 1000 } },
    { day: "2026-11-25", groups: { Cafeterias: 2000 } },
    { day: "2026-12-02", groups: { Cafeterias: 1500, "Mercado Livre": 500 } },
    { day: "2026-12-09", groups: { Cafeterias: 3000 } },
    { day: "2026-12-15", groups: { Cafeterias: 2310 } },
  ];
  const ref = dayReference(days, "2026-12-16")!;
  assert.equal(ref.yesterday, 2310);
  assert.equal(ref.yesterdayLabel, "terça");
  assert.equal(ref.weekdayName, "quartas");
  assert.equal(ref.weeks, 4);
  assert.equal(ref.weekdayAverage, 2000);
  // Sem histórico das semanas anteriores, sem referência.
  assert.equal(dayReference([{ day: "2026-12-15", groups: { A: 1 } }], "2026-12-16"), null);
});
