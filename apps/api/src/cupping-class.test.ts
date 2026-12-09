import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASS_STAGES, FINAL, aggregateAny, aggregateHowto, aggregateLiking, aggregateMixes, aggregateRanking, aggregateStage, aggregateTastes, cityCounts, cleanAnswers, cleanCoffees, personalSummary, type ClassAnswers } from "./cupping-class";

test("cafés da aula recebem códigos A, B, C... sem referência do instrutor", () => {
  const coffees = cleanCoffees([{ name: "Café 1", reference: { acidity: { intensity: 4 } } }, { name: "Café 2" }]);
  assert.deepEqual(coffees.map((c) => c.code), ["A", "B"]);
  assert.equal(coffees[0]!.reference, undefined);
  assert.throws(() => cleanCoffees([{ name: "só um" }]));
});

test("roteiro da apreciação: 12 etapas, dos copinhos ao preferido", () => {
  assert.deepEqual(CLASS_STAGES.map((s) => s.key), ["tastes", "mixes", "fragrance", "aroma", "flavor", "acidity", "sweetness", "body", "aftertaste", "liking", "howto", "favorite"]);
  assert.equal(FINAL, 12);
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

test("copinhos, experimentos, carinhas e como eu tomaria", () => {
  const codes = ["A", "B"];
  const clean = cleanAnswers({
    tastes: { tried: ["doce", "acido", "doce", "umami", "x"], favorite: "acido" },
    mixes: { saltBitter: "weaker", saltSweet: "sweeter", sugarAcid: "nada" },
    liking: { A: 4, B: 2, Z: 3 },
    howto: { A: { when: ["manha", "noite"], how: ["puro"], pairs: ["pao-de-queijo", "bolo"] }, Z: { when: ["manha"] } },
    confidence: { fragrance: 3 },
  }, codes);
  assert.deepEqual(clean, {
    tastes: { tried: ["doce", "acido"], favorite: "acido" },
    mixes: { saltBitter: "weaker", saltSweet: "sweeter" },
    liking: { A: 4, B: 2 },
    howto: { A: { when: ["manha"], how: ["puro"], pairs: ["pao-de-queijo", "bolo"] } },
  });
  assert.throws(() => cleanAnswers({ liking: { A: 9 } }, codes));

  const all: ClassAnswers[] = [
    { tastes: { tried: ["doce", "amargo"], favorite: "doce" }, mixes: { saltBitter: "weaker", sugarAcid: "softer" }, liking: { A: 4, B: 1 }, howto: { A: { when: ["manha"], how: ["leite"] } } },
    { tastes: { favorite: "doce" }, mixes: { saltBitter: "weaker" }, liking: { A: 4, B: 3 }, howto: { A: { when: ["manha", "tarde"] } } },
    { tastes: { favorite: "acido" }, mixes: { saltBitter: "same" }, liking: { A: 3 } },
  ];
  const tastes = aggregateTastes(all);
  assert.equal(tastes.answered, 3);
  assert.deepEqual(tastes.tastes.find((t) => t.key === "doce"), { key: "doce", tried: 1, favorite: 2, favoritePct: 67 });
  const mixes = aggregateMixes(all);
  assert.deepEqual(mixes.saltBitter.options.map((o) => o.pct), [67, 33, 0]);
  assert.equal(mixes.sugarAcid.n, 1);
  assert.equal(mixes.saltSweet.n, 0);
  const liking = aggregateLiking(all, codes);
  assert.deepEqual(liking.coffees[0], { code: "A", n: 3, histogram: [0, 0, 1, 2], top: 4, lovedPct: 67 });
  assert.equal(liking.coffees[1]!.top, 3); // empate 1 × 1: fica a carinha mais alta
  const howto = aggregateHowto(all, codes);
  assert.deepEqual(howto.coffees[0]!.when[0], { key: "manha", count: 2, pct: 100 });
  assert.equal(aggregateAny(all, "liking", codes).answered, 3);
});

test("resumo pessoal: favorito, gosto preferido, momento e selos sem acerto", () => {
  const coffees = cleanCoffees([{ name: "Clássico" }, { name: "Frutado" }]);
  const mine: ClassAnswers = {
    tastes: { tried: ["doce", "acido", "salgado", "amargo"], favorite: "acido" },
    mixes: { saltBitter: "weaker", saltSweet: "sweeter", sugarAcid: "softer" },
    acidity: { A: { intensity: 5, descriptors: ["citrica"] } },
    flavor: { A: { descriptors: ["frutas-vermelhas", "chocolate"], text: "bolo" }, B: { descriptors: ["citrico"], text: "laranja" } },
    aroma: { A: { text: "mel" } },
    liking: { A: 2, B: 4 },
    howto: { A: { when: ["tarde"] }, B: { when: ["manha", "tarde"] } },
  };
  const s = personalSummary(mine, [mine, { favorite: ["B", "A"] }], coffees);
  assert.equal(s.family, "frutas");
  assert.equal(s.myFavorite, "B"); // sem ranking, vale a carinha mais alta
  assert.equal(s.myFavoriteLiking, 4);
  assert.equal(s.classFavorite, "B");
  assert.equal(s.favoriteTaste, "acido");
  assert.equal(s.moment, "tarde");
  assert.equal(s.profile[0]!.mine[1], 5);
  assert.deepEqual(s.badges.map((b) => b.key), ["primeiros-gostos", "cientista", "mesmo-gosto", "escritor"]);
  assert.deepEqual(personalSummary({ favorite: ["A", "B"], liking: { B: 4 } }, [], coffees).myFavorite, "A");
});

test("anotação livre e cidades da turma", () => {
  const answers = cleanAnswers({ aroma: { A: { text: "  lembra bolo\n de laranja\u0007 " } }, body: { A: { text: "" } } }, ["A"]);
  assert.deepEqual(answers, { aroma: { A: { text: "lembra bolo de laranja" } } });
  assert.equal(cleanAnswers({ aroma: { A: { text: "x".repeat(500) } } }, ["A"]).aroma!.A!.text!.length, 280);
  assert.throws(() => cleanAnswers({ aroma: { A: { text: 5 } } }, ["A"]));
  assert.deepEqual(cityCounts(["Londrina", "londrina ", "Maringá", "maringa", "Curitiba", ""]), [{ label: "Londrina", count: 2 }, { label: "Maringá", count: 2 }, { label: "Curitiba", count: 1 }]);
});
