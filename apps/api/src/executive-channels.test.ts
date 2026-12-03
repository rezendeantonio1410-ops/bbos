import assert from "node:assert/strict";
import test from "node:test";
import { buildChannels, channelWindows } from "./executive-channels";

const row = (day: string, revenue: number, extra: Partial<{ marketplace: boolean; segment: string | null }> = {}) =>
  ({ day, partnerB2B: false, webStore: false, marketplace: false, segment: "Cafeteria", revenue, orders: 1, ...extra });

test("mês compara com o mês passado até o mesmo dia e soma o Mercado Livre", () => {
  const rows = [row("2026-12-01", 100), row("2026-12-03", 50, { marketplace: true, segment: null }), row("2026-11-02", 40), row("2026-11-20", 999)];
  const c = buildChannels(rows, "month", "2026-12-03");
  assert.equal(c.revenue, 150);
  assert.equal(c.previousRevenue, 40);
  assert.equal(c.orders, 2);
  assert.deepEqual(c.cumulative.map((p) => p.current), [100, 100, 150]);
  assert.deepEqual(c.cumulative.map((p) => p.previous), [0, 40, 40]);
  assert.equal(c.groups.find((g) => g.name === "Mercado Livre")?.revenue, 50);
});

test("janelas: 31 de março compara com 28 de fevereiro; ano compara até a mesma data", () => {
  assert.deepEqual(channelWindows("month", "2026-03-31"), { from: "2026-03-01", to: "2026-03-31", prevFrom: "2026-02-01", prevTo: "2026-02-28" });
  assert.deepEqual(channelWindows("year", "2026-12-03"), { from: "2026-01-01", to: "2026-12-03", prevFrom: "2025-01-01", prevTo: "2025-12-03" });
  assert.deepEqual(channelWindows("week", "2026-12-03"), { from: "2026-11-27", to: "2026-12-03", prevFrom: "2026-11-20", prevTo: "2026-11-26" });
  const y = buildChannels([row("2026-01-10", 10), row("2026-03-05", 5)], "year", "2026-03-31");
  assert.deepEqual(y.cumulative.map((p) => p.current), [10, 10, 15]);
  assert.equal(y.unit, "mês");
});
