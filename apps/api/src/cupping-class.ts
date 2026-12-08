/**
 * Aula guiada de prova: o instrutor conduz a turma por etapas (fragrância,
 * aroma, sabor, acidez...) com 4 cafés lado a lado. Guarda tudo em tabelas que
 * já existem (CuppingPublicSession.referenceProfile e
 * CuppingParticipantEvaluation.attributes), sem migração. Funções puras,
 * testadas em cupping-class.test.ts.
 */

export const CLASS_FORMAT = "GUIDED_V1";

export const CLASS_STAGES = [
  { key: "fragrance", kind: "aroma" },
  { key: "aroma", kind: "aroma" },
  { key: "flavor", kind: "aroma" },
  { key: "acidity", kind: "acidity" },
  { key: "sweetness", kind: "sweetness" },
  { key: "body", kind: "body" },
  { key: "aftertaste", kind: "aroma" },
  { key: "favorite", kind: "ranking" },
] as const;
export type StageKey = (typeof CLASS_STAGES)[number]["key"];
export const STAGE_KEYS = CLASS_STAGES.map((stage) => stage.key) as StageKey[];
/** -1 = sala de espera; 0..7 = etapas; 8 = encerramento com o resumo pessoal. */
export const LOBBY = -1;
export const FINAL = CLASS_STAGES.length;

export type ClassCoffee = { code: string; name?: string; origin?: string; process?: string; notes?: string; reference?: Partial<Record<StageKey, { intensity?: number; descriptors?: string[] }>> };
export type ClassLive = { stage: number; reveal: boolean; revealCoffees: boolean; stageStartedAt?: string };
export type ClassProfile = { format: typeof CLASS_FORMAT; title: string; coffees: ClassCoffee[]; live: ClassLive; hostToken?: string };

/** text: anotação livre da pessoa, com as próprias palavras (até 280 caracteres). */
export type CoffeeAnswer = { intensity?: number; descriptors?: string[]; text?: string };
export type ClassAnswers = Partial<Record<Exclude<StageKey, "favorite">, Record<string, CoffeeAnswer>>> & {
  favorite?: string[];
  /** Confiança em cada etapa: 1 = chutei, 2 = acho, 3 = tenho certeza (metacognição). */
  confidence?: Partial<Record<Exclude<StageKey, "favorite">, number>>;
};

const CODE = /^[A-H]$/;
const DESCRIPTOR = /^[a-z0-9-]{1,40}$/;

export function isClassProfile(value: unknown): value is ClassProfile {
  return Boolean(value && typeof value === "object" && (value as { format?: unknown }).format === CLASS_FORMAT);
}

export function stageKeyOf(index: number): StageKey | null {
  return CLASS_STAGES[index]?.key ?? null;
}

/** Normaliza os cafés que o instrutor cadastra (2 a 6, códigos A, B, C...). */
export function cleanCoffees(input: unknown): ClassCoffee[] {
  if (!Array.isArray(input)) throw new Error("Informe os cafés da aula.");
  if (input.length < 2 || input.length > 6) throw new Error("A aula precisa ter de 2 a 6 cafés.");
  const text = (value: unknown, max = 160) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined);
  return input.map((raw, index) => {
    const item = (raw ?? {}) as Record<string, unknown>;
    const reference: ClassCoffee["reference"] = {};
    const ref = (item.reference ?? {}) as Record<string, unknown>;
    for (const key of STAGE_KEYS) {
      if (key === "favorite" || !ref[key]) continue;
      const answer = cleanCoffeeAnswer(ref[key]);
      if (answer) reference[key] = answer;
    }
    return { code: String.fromCharCode(65 + index), name: text(item.name, 80), origin: text(item.origin), process: text(item.process, 80), notes: text(item.notes, 400), reference };
  });
}

function cleanCoffeeAnswer(raw: unknown): CoffeeAnswer | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const out: CoffeeAnswer = {};
  if (value.intensity !== undefined && value.intensity !== null && value.intensity !== "") {
    const n = Number(value.intensity);
    if (!Number.isInteger(n) || n < 1 || n > 5) throw new Error("A intensidade vai de 1 a 5.");
    out.intensity = n;
  }
  if (value.descriptors !== undefined) {
    if (!Array.isArray(value.descriptors) || value.descriptors.length > 8 || value.descriptors.some((d) => typeof d !== "string" || !DESCRIPTOR.test(d))) throw new Error("Escolha até 8 notas por café.");
    out.descriptors = [...new Set(value.descriptors as string[])];
  }
  if (value.text !== undefined && value.text !== null) {
    if (typeof value.text !== "string") throw new Error("Anotação inválida.");
    // Sem caracteres de controle; quebras de linha viram espaço.
    const text = [...value.text].map((ch) => { const c = ch.charCodeAt(0); return c < 32 || c === 127 ? " " : ch; }).join("").replace(/\s+/g, " ").trim().slice(0, 280);
    if (text) out.text = text;
  }
  return out.intensity !== undefined || out.descriptors?.length || out.text ? out : null;
}

/** Valida as respostas que chegam do celular do participante. */
export function cleanAnswers(input: unknown, codes: string[]): ClassAnswers {
  if (!input || typeof input !== "object") throw new Error("Respostas inválidas.");
  if (JSON.stringify(input).length > 20_000) throw new Error("Respostas grandes demais.");
  const raw = input as Record<string, unknown>;
  const out: ClassAnswers = {};
  for (const key of STAGE_KEYS) {
    if (key === "favorite") continue;
    const byCoffee = raw[key];
    if (!byCoffee || typeof byCoffee !== "object") continue;
    const stage: Record<string, CoffeeAnswer> = {};
    for (const [code, answer] of Object.entries(byCoffee as Record<string, unknown>)) {
      if (!CODE.test(code) || !codes.includes(code)) continue;
      const clean = cleanCoffeeAnswer(answer);
      if (clean) stage[code] = clean;
    }
    if (Object.keys(stage).length) out[key] = stage;
  }
  if (raw.confidence && typeof raw.confidence === "object") {
    const confidence: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw.confidence as Record<string, unknown>)) {
      if (!STAGE_KEYS.includes(key as StageKey) || key === "favorite") continue;
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > 3) throw new Error("Confiança vai de 1 a 3.");
      confidence[key] = n;
    }
    if (Object.keys(confidence).length) out.confidence = confidence;
  }
  if (Array.isArray(raw.favorite)) {
    const ranking = raw.favorite.filter((code): code is string => typeof code === "string" && codes.includes(code));
    if (new Set(ranking).size !== ranking.length) throw new Error("Cada café aparece uma vez no ranking.");
    if (ranking.length) out.favorite = ranking;
  }
  return out;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export type TasteStage = Exclude<StageKey, "favorite">;

/** Ranking de preferência da turma: quantos puseram cada café em 1º e a posição média. */
export function aggregateRanking(all: ClassAnswers[], codes: string[]) {
  const voters = all.filter((a) => a.favorite?.length);
  return {
    stage: "favorite" as const,
    answered: voters.length,
    coffees: codes.map((code) => {
      const firsts = voters.filter((a) => a.favorite![0] === code).length;
      const ranks = voters.map((a) => a.favorite!.indexOf(code)).filter((i) => i >= 0).map((i) => i + 1);
      return { code, firsts, firstPct: voters.length ? Math.round((100 * firsts) / voters.length) : 0, meanRank: ranks.length ? round1(ranks.reduce((s, r) => s + r, 0) / ranks.length) : null };
    }),
  };
}

/** Qualquer etapa: sensorial (histograma + notas) ou o ranking final. */
export function aggregateAny(all: ClassAnswers[], stage: StageKey, codes: string[]) {
  return stage === "favorite" ? aggregateRanking(all, codes) : aggregateStage(all, stage, codes);
}

/** Resultado da turma numa etapa: para cada café, histograma da intensidade e notas mais marcadas. */
export function aggregateStage(all: ClassAnswers[], stage: TasteStage, codes: string[]) {
  const answered = all.filter((a) => a[stage] && Object.keys(a[stage]!).length).length;
  return {
    stage,
    answered,
    coffees: codes.map((code) => {
      const answers = all.map((a) => a[stage]?.[code]).filter((x): x is CoffeeAnswer => Boolean(x));
      const histogram = [0, 0, 0, 0, 0];
      const values: number[] = [];
      for (const a of answers) if (a.intensity) { histogram[a.intensity - 1]! += 1; values.push(a.intensity); }
      const mean = values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
      const sd = mean !== null && values.length > 1 ? Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length) : 0;
      const counts = new Map<string, number>();
      for (const a of answers) for (const d of a.descriptors ?? []) counts.set(d, (counts.get(d) ?? 0) + 1);
      const descriptors = [...counts].map(([key, count]) => ({ key, count, pct: answers.length ? Math.round((100 * count) / answers.length) : 0 })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)).slice(0, 6);
      // Turma dividida: respostas espalhadas (desvio padrão alto) com gente suficiente para valer a conversa.
      return { code, n: answers.length, mean: mean === null ? null : round1(mean), histogram, divided: values.length >= 5 && sd >= 1.1, descriptors };
    }),
  };
}

/**
 * Calibração: quanto o participante chegou perto da referência do instrutor.
 * Cada nota da referência marcada vale 10; intensidade a até 1 ponto vale 5.
 */
export function calibration(answers: ClassAnswers, coffees: ClassCoffee[]) {
  let earned = 0;
  let possible = 0;
  for (const coffee of coffees) {
    for (const [stage, ref] of Object.entries(coffee.reference ?? {}) as Array<[TasteStage, CoffeeAnswer]>) {
      const mine = answers[stage]?.[coffee.code];
      for (const d of ref.descriptors ?? []) { possible += 10; if (mine?.descriptors?.includes(d)) earned += 10; }
      if (ref.intensity) { possible += 5; if (mine?.intensity && Math.abs(mine.intensity - ref.intensity) <= 1) earned += 5; }
    }
  }
  return { earned, possible, pct: possible ? Math.round((100 * earned) / possible) : null };
}

/** Acerto de uma pessoa numa etapa: notas da referência marcadas + intensidade a até 1 ponto. */
export function stageAccuracy(answers: ClassAnswers, coffees: ClassCoffee[], stage: TasteStage) {
  let earned = 0;
  let possible = 0;
  for (const coffee of coffees) {
    const ref = coffee.reference?.[stage];
    if (!ref) continue;
    const mine = answers[stage]?.[coffee.code];
    if (!mine) continue;
    for (const d of ref.descriptors ?? []) { possible += 10; if (mine.descriptors?.includes(d)) earned += 10; }
    if (ref.intensity) { possible += 5; if (mine.intensity && Math.abs(mine.intensity - ref.intensity) <= 1) earned += 5; }
  }
  return possible ? earned / possible : null;
}

/**
 * Curva de aprendizado da turma: em cada etapa com referência, a concordância
 * média da turma com o instrutor (0-100). Mostra, em dados, a turma calibrando.
 */
export function learningCurve(all: ClassAnswers[], coffees: ClassCoffee[]) {
  return STAGE_KEYS.filter((k): k is TasteStage => k !== "favorite").map((stage) => {
    const values = all.map((a) => stageAccuracy(a, coffees, stage)).filter((v): v is number => v !== null);
    return { stage, n: values.length, pct: values.length ? Math.round((100 * values.reduce((s, v) => s + v, 0)) / values.length) : null };
  });
}

/** Metacognição: o acerto da pessoa quando disse "chutei", "acho" ou "tenho certeza". */
export function confidenceInsight(mine: ClassAnswers, coffees: ClassCoffee[]) {
  const levels = [1, 2, 3].map((level) => {
    const accs = (Object.entries(mine.confidence ?? {}) as Array<[TasteStage, number]>)
      .filter(([, value]) => value === level)
      .map(([stage]) => stageAccuracy(mine, coffees, stage))
      .filter((v): v is number => v !== null);
    return { level, stages: accs.length, pct: accs.length ? Math.round((100 * accs.reduce((s, v) => s + v, 0)) / accs.length) : null };
  });
  const sure = levels[2]!.pct;
  const unsure = levels[0]!.pct ?? levels[1]!.pct;
  const verdict = sure === null || unsure === null ? null : sure > unsure + 10 ? "calibrado" : sure + 10 < unsure ? "humilde-demais" : "equilibrado";
  return { levels, verdict };
}

/** Cidades de onde a turma prova (para o mapa da sala de espera). */
export function cityCounts(cities: Array<string | null | undefined>, top = 12) {
  const counts = new Map<string, { label: string; count: number }>();
  for (const raw of cities) {
    const label = raw?.trim().replace(/\s+/g, " ");
    if (!label) continue;
    const key = label.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const cur = counts.get(key) ?? { label, count: 0 };
    counts.set(key, { label: cur.label, count: cur.count + 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR")).slice(0, top);
}

/** Famílias usadas no perfil "Você é um provador de..." (chaves dos descritores do app). */
export const DESCRIPTOR_FAMILY: Record<string, string> = {
  "frutas-vermelhas": "frutas", citrico: "frutas", citrica: "frutas", malica: "frutas", tartarica: "frutas", "frutas-amarelas": "frutas", tropical: "frutas", "frutas-secas": "frutas",
  floral: "flores", cha: "flores",
  chocolate: "chocolate", nozes: "chocolate", tostado: "chocolate", cereal: "chocolate",
  caramelo: "doces", mel: "doces", mascavo: "doces", baunilha: "doces",
  especiarias: "especiarias", fermentado: "fermentados", vinho: "fermentados",
};

/** Resumo pessoal do encerramento: família que mais apareceu nas suas notas e onde você ficou acima da turma. */
export function personalSummary(mine: ClassAnswers, all: ClassAnswers[], coffees: ClassCoffee[]) {
  const families = new Map<string, number>();
  for (const key of STAGE_KEYS) {
    if (key === "favorite") continue;
    for (const answer of Object.values(mine[key] ?? {})) for (const d of answer.descriptors ?? []) {
      const family = DESCRIPTOR_FAMILY[d];
      if (family) families.set(family, (families.get(family) ?? 0) + 1);
    }
  }
  const family = [...families].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const codes = coffees.map((c) => c.code);
  // Perfil por café e por etapa (intensidade 1-5), seu e da turma, para o gráfico final.
  const radarStages = ["fragrance", "acidity", "sweetness", "body", "aftertaste"] as const;
  const byStage = radarStages.map((s) => aggregateStage(all, s, codes));
  const profile = codes.map((code) => ({
    code,
    mine: radarStages.map((s) => mine[s]?.[code]?.intensity ?? null),
    class: byStage.map((agg) => agg.coffees.find((c) => c.code === code)?.mean ?? null),
  }));
  const ranking = aggregateRanking(all, codes);
  const classFavorite = [...ranking.coffees].sort((a, b) => b.firsts - a.firsts)[0];
  const confidence = confidenceInsight(mine, coffees);
  const myFavorite = mine.favorite?.[0] ?? null;
  const classFav = classFavorite?.firsts ? classFavorite.code : null;
  // Você × turma, etapa por etapa (só onde há referência do instrutor).
  const classCurve = learningCurve(all, coffees);
  const myLearning = classCurve.map((point) => {
    const value = stageAccuracy(mine, coffees, point.stage);
    return { stage: point.stage, pct: value === null ? null : Math.round(100 * value), classPct: point.pct };
  });
  const hits = referenceHits(mine, coffees);
  return { family, calibration: calibration(mine, coffees), confidence, radarStages, profile, myFavorite, classFavorite: classFav, myLearning, hits, badges: badgesOf(mine, coffees, { verdict: confidence.verdict, myFavorite, classFavorite: classFav }) };
}

/** Quantas notas da referência a pessoa marcou (no total). */
export function referenceHits(mine: ClassAnswers, coffees: ClassCoffee[]) {
  let hit = 0;
  let total = 0;
  for (const coffee of coffees) {
    for (const [stage, ref] of Object.entries(coffee.reference ?? {}) as Array<[TasteStage, CoffeeAnswer]>) {
      for (const d of ref.descriptors ?? []) { total += 1; if (mine[stage]?.[coffee.code]?.descriptors?.includes(d)) hit += 1; }
    }
  }
  return { hit, total };
}

export type Badge = { key: "nariz-afiado" | "cacador-acidez" | "radar-calibrado" | "mesmo-gosto" | "explorador" | "escritor" | "maratona"; coffee?: string; count?: number };

/**
 * Selos do relatório (reforço positivo). Cada um vem de um comportamento
 * concreto, para a pessoa saber o que fez bem e repetir.
 */
export function badgesOf(mine: ClassAnswers, coffees: ClassCoffee[], ctx: { verdict: string | null; myFavorite: string | null; classFavorite: string | null }): Badge[] {
  const out: Badge[] = [];
  let noseHits = 0;
  for (const stage of ["fragrance", "aroma"] as const) {
    for (const coffee of coffees) for (const d of coffee.reference?.[stage]?.descriptors ?? []) if (mine[stage]?.[coffee.code]?.descriptors?.includes(d)) noseHits += 1;
  }
  if (noseHits >= 2) out.push({ key: "nariz-afiado", count: noseHits });
  const acid = coffees.find((coffee) => (coffee.reference?.acidity?.descriptors ?? []).some((d) => mine.acidity?.[coffee.code]?.descriptors?.includes(d)));
  if (acid) out.push({ key: "cacador-acidez", coffee: acid.code });
  if (ctx.verdict === "calibrado") out.push({ key: "radar-calibrado" });
  if (ctx.myFavorite && ctx.myFavorite === ctx.classFavorite) out.push({ key: "mesmo-gosto", coffee: ctx.myFavorite });
  const tasteStages = STAGE_KEYS.filter((k): k is TasteStage => k !== "favorite");
  const distinct = new Set(tasteStages.flatMap((s) => Object.values(mine[s] ?? {}).flatMap((a) => a.descriptors ?? [])));
  if (distinct.size >= 10) out.push({ key: "explorador", count: distinct.size });
  const texts = tasteStages.reduce((n, s) => n + Object.values(mine[s] ?? {}).filter((a) => a.text).length, 0);
  if (texts >= 3) out.push({ key: "escritor", count: texts });
  if (tasteStages.every((s) => mine[s] && Object.keys(mine[s]!).length) && mine.favorite?.length) out.push({ key: "maratona" });
  return out;
}
