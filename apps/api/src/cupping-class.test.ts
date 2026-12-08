import assert from "node:assert/strict";
import { test } from "node:test";
import { aggregateRanking, aggregateStage, calibration, cityCounts, cleanAnswers, cleanCoffees, confidenceInsight, learningCurve, personalSummary, type ClassAnswers } from "./cupping-class";

test("cafés da aula recebem códigos A, B, C... e referência validada", () => {
  const coffees = cleanCoffees([{ name: "Café 1", reference: { acidity: { intensity: 4, descriptors: ["citrica"] } } }, { name: "Café 2" }]);
  assert.deepEqual(coffees.map((c) => c.code), ["A", "B"]);
  assert.deepEqual(coffees[0]!.reference?.acidity, { intensity: 4, descriptors: ["citrica"] });
  assert.throws(() => cleanCoffees([{ name: "só um" }]));
  assert.throws(() => cleanCoffees([{ reference: { acidity: { intensity: 9 } } }, {}]));
});

test("respostas: ignora café fora da aula, valida escala e ranking", () => {
  const answers = cleanAnswers({ fragrance: { A: { intensity: 3, descriptors: ["chocolate", "chocolate"] }, Z: { intensity: 2 } }, favorite: ["B", "A"] }, ["A", "B"]);
  assert.deepEqual(answers, { fragrance: { A: { intensity: 3, descriptors: ["chocolate"] } }, favorite: ["B", "A"] });
  assert.throws(() => cleanAnswers({ acidity: { A: { intensity: 7 } } }, ["A"]));
  assert.throws(() => cleanAnswers({ favorite: ["A", "A"] }, ["A", "B"]));
  assert.throws(() => cleanAnswers({ flavor: { A: { descriptors: ["<script>"] } } }, ["A"]));
});

test("resultado da turma por etapa: histograma, notas mais marcadas e turma dividida", () => {
  const all: ClassAnswers[] = [1, 1, 5, 5, 3, 5].map((intensity, i) => ({ acidity: { A: { intensity, descriptors: i < 4 ? ["citrica"] : ["malica"] } } }));
  const r = aggregateStage(all, "acidity", ["A", "B"]);
  assert.equal(r.answered, 6);
  const a = r.coffees[0]!;
  assert.deepEqual(a.histogram, [2, 0, 1, 0, 3]);
  assert.equal(a.mean, 3.3);
  assert.equal(a.divided, true);
  assert.deepEqual(a.descriptors[0], { key: "citrica", count: 4, pct: 67 });
  assert.equal(r.coffees[1]!.n, 0);
  const fav = aggregateRanking([{ favorite: ["B", "A"] }, { favorite: ["B", "A"] }, { favorite: ["A", "B"] }], ["A", "B"]);
  assert.deepEqual(fav.coffees.map((c) => [c.code, c.firsts, c.meanRank]), [["A", 1, 1.7], ["B", 2, 1.3]]);
});

test("calibração e resumo pessoal", () => {
  const coffees = cleanCoffees([{ reference: { acidity: { intensity: 4, descriptors: ["citrica", "malica"] } } }, {}]);
  const mine: ClassAnswers = { acidity: { A: { intensity: 5, descriptors: ["citrica", "frutas-vermelhas"] } }, flavor: { A: { descriptors: ["frutas-vermelhas", "chocolate"] }, B: { descriptors: ["citrico"] } }, favorite: ["A", "B"] };
  assert.deepEqual(calibration(mine, coffees), { earned: 15, possible: 25, pct: 60 });
  const summary = personalSummary(mine, [mine, { favorite: ["A", "B"] }], coffees);
  assert.equal(summary.family, "frutas");
  assert.equal(summary.myFavorite, "A");
  assert.equal(summary.classFavorite, "A");
  assert.equal(summary.profile[0]!.mine[1], 5);
});

test("curva de aprendizado, confiança e cidades da turma", () => {
  const coffees = cleanCoffees([{ reference: { fragrance: { descriptors: ["chocolate"] }, acidity: { descriptors: ["citrica"] } } }, {}]);
  const a: ClassAnswers = { fragrance: { A: { descriptors: ["nozes"] } }, acidity: { A: { descriptors: ["citrica"] } }, confidence: { fragrance: 1, acidity: 3 } };
  const b: ClassAnswers = { fragrance: { A: { descriptors: ["chocolate"] } }, acidity: { A: { descriptors: ["citrica"] } } };
  const curve = learningCurve([a, b], coffees);
  assert.deepEqual(curve.find((c) => c.stage === "fragrance"), { stage: "fragrance", n: 2, pct: 50 });
  assert.deepEqual(curve.find((c) => c.stage === "acidity"), { stage: "acidity", n: 2, pct: 100 });
  assert.equal(curve.find((c) => c.stage === "body")!.pct, null);
  const insight = confidenceInsight(a, coffees);
  assert.deepEqual(insight.levels.map((l) => l.pct), [0, null, 100]);
  assert.equal(insight.verdict, "calibrado");
  assert.throws(() => cleanAnswers({ confidence: { fragrance: 5 } }, ["A"]));
  assert.deepEqual(cityCounts(["Londrina", "londrina ", "Maringá", "maringa", "Curitiba", ""]), [{ label: "Londrina", count: 2 }, { label: "Maringá", count: 2 }, { label: "Curitiba", count: 1 }]);
});

test("anotação livre, selos e você × turma", () => {
  const answers = cleanAnswers({ aroma: { A: { text: "  lembra bolo\n de laranja\u0007 " } }, body: { A: { text: "" } } }, ["A"]);
  assert.deepEqual(answers, { aroma: { A: { text: "lembra bolo de laranja" } } });
  assert.equal(cleanAnswers({ aroma: { A: { text: "x".repeat(500) } } }, ["A"]).aroma!.A!.text!.length, 280);
  assert.throws(() => cleanAnswers({ aroma: { A: { text: 5 } } }, ["A"]));

  const coffees = cleanCoffees([
    { name: "Clássico", reference: { fragrance: { descriptors: ["chocolate", "nozes"] }, acidity: { intensity: 2, descriptors: ["malica"] } } },
    { name: "Frutado", reference: { acidity: { intensity: 4, descriptors: ["citrica"] } } },
  ]);
  const mine: ClassAnswers = {
    fragrance: { A: { descriptors: ["chocolate", "nozes"], text: "cheiro de bolo" } },
    acidity: { A: { intensity: 2, descriptors: ["citrica"] }, B: { intensity: 4, descriptors: ["citrica"] } },
    favorite: ["B", "A"],
  };
  const other: ClassAnswers = { acidity: { A: { intensity: 5, descriptors: ["latica"] }, B: { intensity: 1 } }, favorite: ["B", "A"] };
  const s = personalSummary(mine, [mine, other], coffees);
  assert.deepEqual(s.hits, { hit: 3, total: 4 });
  assert.deepEqual(s.badges.map((b) => b.key), ["nariz-afiado", "cacador-acidez", "mesmo-gosto"]);
  assert.equal(s.badges[1]!.coffee, "B");
  const acidity = s.myLearning.find((p) => p.stage === "acidity")!;
  assert.equal(acidity.pct, 67);
  assert.equal(acidity.classPct, 33);
});
