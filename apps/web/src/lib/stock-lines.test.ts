import assert from "node:assert/strict";
import test from "node:test";
import { greenByLine, roastWeeks, weekStart } from "./stock-lines";

test("café verde por linha separa o que é só da linha do que é dividido", () => {
  const result = greenByLine([
    { id: "a", kg: 30, lines: ["RAROS"] },
    { id: "b", kg: 20, lines: ["RAROS", "EPICOS"] },
    { id: "c", kg: 10, lines: [] },
    { id: "d", kg: 0, lines: ["GOURMET"] },
  ]);
  const raros = result.lines.find((line) => line.code === "RAROS")!;
  const epicos = result.lines.find((line) => line.code === "EPICOS")!;
  assert.equal(raros.exclusiveKg, 30);
  assert.equal(raros.sharedKg, 20);
  assert.equal(raros.totalKg, 50);
  assert.equal(raros.lotCount, 2);
  assert.deepEqual(raros.sharesWith, ["Épicos"]);
  assert.equal(epicos.exclusiveKg, 0);
  assert.equal(epicos.totalKg, 20);
  assert.equal(result.lines.find((line) => line.code === "GOURMET")!.lotCount, 0);
  assert.equal(result.totalKg, 60);
  assert.equal(result.withoutLineKg, 10);
});

test("semana começa na segunda", () => {
  assert.equal(weekStart("2026-12-16"), "2026-12-14");
  assert.equal(weekStart("2026-12-14"), "2026-12-14");
  assert.equal(weekStart("2026-12-13"), "2026-12-07");
});

test("torra por semana inclui semanas vazias e calcula a perda", () => {
  const weeks = roastWeeks([
    { startedAt: "2026-12-15T20:00:00Z", inputKg: 100, outputKg: 85 },
    { startedAt: "2026-12-01T20:00:00Z", inputKg: 10, outputKg: 9 },
    { startedAt: "2026-12-15T20:00:00Z", inputKg: 5, outputKg: 0 },
  ], "2026-12-16", 3);
  assert.deepEqual(weeks.map((week) => week.label), ["30/11", "07/12", "14/12"]);
  assert.equal(weeks[2]!.outputKg, 85);
  assert.equal(weeks[2]!.lossPercent, 15);
  assert.equal(weeks[2]!.count, 1);
  assert.equal(weeks[1]!.lossPercent, null);
  assert.equal(weeks[0]!.lossPercent, 10);
});
