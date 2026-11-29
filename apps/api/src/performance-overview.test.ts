import { test } from "node:test";
import assert from "node:assert/strict";
import { channelPanel, dailySeries, lineCosts, lineMismatches, orderChannel, roastedCostPerKg, shipQueue, shortItem, weightedLoss } from "./performance-overview";

const now = new Date("2026-11-29T15:00:00Z");

test("shipQueue junta Mercado Livre e loja, tira entregues e cancelados, mais antigos primeiro", () => {
  const q = shipQueue(
    [
      { id: "a", number: "100", at: "2026-11-29T12:00:00Z", tags: ["paid", "not_delivered"], status: "paid", title: "Café Em Grãos Especial Bispo Caramelo Chocolate 500g", quantity: 2, gross: 10, city: "Cidade A" },
      { id: "b", number: "101", at: "2026-11-25T12:00:00Z", tags: ["paid", "delivered"], status: "paid", title: "x", quantity: 1, gross: 10, city: null },
      { id: "c", number: "102", at: "2026-11-26T12:00:00Z", tags: ["paid"], status: "cancelled", title: "x", quantity: 1, gross: 10, city: null },
      { id: "d", number: "103", at: "2026-11-24T15:00:00Z", tags: ["paid", "not_delivered"], status: "paid", title: "Café Moído 500g", quantity: 1, gross: 10, city: null },
    ],
    [
      { id: "w1", number: "WEB-1", at: "2026-11-26T15:00:00Z", status: "READY_TO_SHIP", item: "1× Singular", amount: 20, city: null },
      { id: "w2", number: "WEB-2", at: "2026-11-20T15:00:00Z", status: "DELIVERED", item: null, amount: 20, city: null },
    ],
    now,
  );
  assert.deepEqual(q.map((i) => [i.number, i.level, i.hours]), [["WEB-1", "late", 72], ["100", "today", 3], ["103", "check", 120]]);
  assert.equal(q[1]!.item, "2× Caramelo Chocolate");
  assert.equal(q[0]!.href, "/pedidos?pedido=w1");
});

test("shortItem limpa o título do anúncio", () => {
  assert.equal(shortItem("Café Moído Gourmet Bispo Intenso Encorpado 500g", 1), "1× Intenso Encorpado");
  assert.equal(shortItem("Café Em Grãos Bispo Coffees - Tangerina 500g", 3), "3× Tangerina");
});

test("perda ponderada e custo por kg torrado", () => {
  assert.equal(weightedLoss([{ green: 10, roasted: 8.5 }, { green: 30, roasted: 26.5 }]), 12.5);
  assert.equal(weightedLoss([]), null);
  assert.equal(roastedCostPerKg(25.5, 15), 30);
  assert.equal(roastedCostPerKg(null, 15), null);
});

test("dailySeries preenche os dias sem movimento", () => {
  assert.deepEqual(dailySeries([{ day: "2026-11-02", kg: 3 }, { day: "2026-11-02", kg: 2 }], "2026-11-01", "2026-11-03", (r) => r.kg).map((d) => d.value), [0, 5, 0]);
});

test("orderChannel separa marketplace, loja, Signa e equipe", () => {
  assert.equal(orderChannel({ platform: "MERCADO_LIVRE", web: false, partner: false }), "mercadoLivre");
  assert.equal(orderChannel({ platform: "AMAZON", web: false, partner: false }), "amazon");
  assert.equal(orderChannel({ platform: "BISPO_STORE", web: true, partner: false }), "loja");
  assert.equal(orderChannel({ platform: "BISPO_STORE", web: false, partner: false }), "equipe");
  assert.equal(orderChannel({ platform: null, web: false, partner: true }), "signa");
});

test("channelPanel soma o mês, compara com o mesmo período e separa a equipe por vendedor", () => {
  const p = channelPanel([
    { channel: "equipe", day: "2026-11-10", amount: 100, seller: "Vendedor A" },
    { channel: "equipe", day: "2026-11-12", amount: 50, seller: null },
    { channel: "equipe", day: "2026-10-05", amount: 80, seller: null },
    { channel: "equipe", day: "2026-10-30", amount: 999, seller: null },
    { channel: "mercadoLivre", day: "2026-11-28", amount: 40, seller: null },
  ], { today: "2026-11-29", monthKey: "2026-11", prevKey: "2026-10", prevUntil: "2026-10-29" });
  assert.deepEqual([p.total.gross, p.total.orders, p.total.previousGross], [190, 3, 80]);
  const eq = p.channels.find((c) => c.key === "equipe") as { sellers: Array<{ name: string; gross: number }> };
  assert.deepEqual(eq.sellers.map((s) => [s.name, s.gross]), [["Vendedor A", 100], ["Direto (diretoria)", 50]]);
  assert.equal(p.channels.find((c) => c.key === "amazon")!.orders, 0);
  assert.equal(p.total.days.length, 14);
});

test("lineCosts: custo por linha ponderado pelo kg livre, lote em duas linhas conta nas duas", () => {
  const r = lineCosts([
    { status: "APPROVED", current: 60, reserved: 0, initial: 60, cost: 1500, lines: ["GOURMET"] },
    { status: "APPROVED", current: 30, reserved: 10, initial: 60, cost: 1800, lines: ["GOURMET", "CLASSICOS"] },
    { status: "APPROVED", current: 40, reserved: 0, initial: 40, cost: 1000, lines: [] },
    { status: "QUARANTINE", current: 50, reserved: 0, initial: 50, cost: 2000, lines: ["RAROS"] },
  ], 15);
  const g = r.lines.find((l) => l.key === "GOURMET")!;
  assert.deepEqual([g.lots, g.kg, g.greenCostPerKg, g.shared], [2, 80, 26.25, 1]);
  assert.equal(g.roastedCostPerKg, 30.88);
  assert.equal(r.lines.find((l) => l.key === "CLASSICOS")!.greenCostPerKg, 30);
  assert.equal(r.lines.find((l) => l.key === "RAROS")!.lots, 0);
  assert.deepEqual(r.unclassified, { lots: 1, kg: 40 });
});

test("lineMismatches: avisa prejuízo, qualidade ou sem referência; lote sem linha passa", () => {
  const m = lineMismatches("GOURMET", [
    { code: "L-RARO", lines: ["RAROS"], costPerKg: 40 },
    { code: "L-CLASS", lines: ["CLASSICOS"], costPerKg: 20 },
    { code: "L-GOUR", lines: ["GOURMET", "EPICOS"], costPerKg: 30 },
    { code: "L-SEM", lines: [], costPerKg: 30 },
  ], 28);
  assert.deepEqual(m.map((x) => [x.lotCode, x.impact]), [["L-RARO", "PROFIT"], ["L-CLASS", "QUALITY"]]);
  assert.match(m[0]!.message, /prejuízo/);
  assert.match(m[0]!.message, /R\$ 12,00\/kg acima/);
  assert.equal(lineMismatches("GOURMET", [{ code: "X", lines: ["RAROS"], costPerKg: null }], null)[0]!.impact, "UNKNOWN");
});
