/**
 * Aula guiada de prova: o instrutor conduz a turma por etapas (fragrância,
 * aroma, sabor, acidez...) com 4 cafés lado a lado. Guarda tudo em tabelas que
 * já existem (CuppingPublicSession.referenceProfile e
 * CuppingParticipantEvaluation.attributes), sem migração. Funções puras,
 * testadas em cupping-class.test.ts.
 */

export const CLASS_FORMAT = "GUIDED_V1";

/**
 * Roteiro da aula (dez/2026): teoria e demonstrações no telão (slides, sem
 * resposta), prática dos sabores básicos e, no fim, a prova dos cafés passados
 * no drip, 2 de cada vez, com anotações livres de sabor, acidez e final.
 * Sem notas e sem formato de cupping.
 */
export const CLASS_STAGES = [
  { key: "brain", kind: "slide" },
  { key: "tastes", kind: "tastes" },
  { key: "mixes", kind: "mixes" },
  { key: "acids", kind: "slide" },
  { key: "history", kind: "slide" },
  { key: "extraction", kind: "slide" },
  { key: "drip", kind: "slide" },
  { key: "notes1", kind: "notes" },
  { key: "notes2", kind: "notes" },
] as const;
export type StageKey = (typeof CLASS_STAGES)[number]["key"];
export const STAGE_KEYS = CLASS_STAGES.map((stage) => stage.key) as StageKey[];
/** Etapas de prova sensorial (força 1-5 + notas + anotação). */
export const SENSORY_KEYS = ["fragrance", "aroma", "flavor", "acidity", "sweetness", "body", "aftertaste"] as const;
export type TasteStage = (typeof SENSORY_KEYS)[number];
/** -1 = sala de espera; 0..FINAL-1 = etapas; FINAL = encerramento com o resumo pessoal. */
export const LOBBY = -1;
export const FINAL = CLASS_STAGES.length;

/** Aulas criadas com o roteiro antigo (mais etapas) não passam do encerramento. */
export function clampLive<T extends { stage: number }>(live: T): T {
  return live.stage > FINAL ? { ...live, stage: FINAL } : live;
}

/** Anotações: sabor, acidez e o que fica no final. */
export const NOTE_KEYS = ["flavor", "acidity", "aftertaste"] as const;
/** Cafés de cada rodada de anotação: a 1ª metade (A e B), depois a 2ª (C e D). */
export function roundCodes(stage: StageKey, codes: string[]): string[] {
  const half = Math.ceil(codes.length / 2);
  if (stage === "notes1") return codes.slice(0, half);
  if (stage === "notes2") return codes.slice(half);
  return codes;
}

/** Gostos provados nos copinhos (o umami é só explicado, com exemplos). */
export const CUP_TASTES = ["doce", "acido", "salgado", "amargo"] as const;
export const MIX_SALT_BITTER = ["weaker", "same", "stronger"] as const;
export const MIX_SUGAR_ACID = ["softer", "same", "stronger"] as const;
export const MIX_SALT_SWEET = ["sweeter", "same", "less"] as const;
export const HOWTO_OPTIONS = {
  when: ["manha", "almoco", "tarde", "visitas"],
  how: ["puro", "leite", "acucar", "gelado"],
  pairs: ["pao-de-queijo", "bolo", "chocolate", "fruta", "sozinho"],
} as const;
export type HowtoKey = keyof typeof HOWTO_OPTIONS;

/** reference: legado (aulas antigas); a aula nova não usa mais referência do instrutor. */
export type NoteKey = (typeof NOTE_KEYS)[number];
/** Perfil oficial do café (cadastrado antes da aula, escondido até a revelação): mesmas opções do celular. */
export type CoffeeProfile = Partial<Record<NoteKey, string[]>>;
export type ClassCoffee = { code: string; name?: string; origin?: string; process?: string; notes?: string; score?: number; profile?: CoffeeProfile; reference?: Record<string, unknown> };
export type ClassLive = { stage: number; reveal: boolean; revealCoffees: boolean; stageStartedAt?: string };
export type ClassProfile = { format: typeof CLASS_FORMAT; title: string; coffees: ClassCoffee[]; live: ClassLive; hostToken?: string };

/** text: anotação livre da pessoa, com as próprias palavras (até 280 caracteres). */
export type CoffeeAnswer = { intensity?: number; descriptors?: string[]; text?: string };
export type HowtoAnswer = Partial<Record<HowtoKey, string[]>>;
export type ClassAnswers = Partial<Record<TasteStage, Record<string, CoffeeAnswer>>> & {
  /** Copinhos provados e o gosto preferido. */
  tastes?: { tried?: string[]; favorite?: string };
  /** Modulação: sal no chá preto (amargo), sal na água com açúcar (doce) e açúcar no limão (ácido). */
  mixes?: { saltBitter?: (typeof MIX_SALT_BITTER)[number]; saltSweet?: (typeof MIX_SALT_SWEET)[number]; sugarAcid?: (typeof MIX_SUGAR_ACID)[number] };
  /** Gostou? 1 = não é pra mim, 2 = tanto faz, 3 = gostei, 4 = amei. */
  liking?: Record<string, number>;
  howto?: Record<string, HowtoAnswer>;
  favorite?: string[];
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
    const out: ClassCoffee = { code: String.fromCharCode(65 + index), name: text(item.name, 80), origin: text(item.origin), process: text(item.process, 80), notes: text(item.notes, 400) };
    if (item.score !== undefined && item.score !== null && item.score !== "") {
      const score = Number(item.score);
      if (!Number.isFinite(score) || score < 60 || score > 100) throw new Error("A pontuação vai de 60 a 100.");
      out.score = Math.round(score * 4) / 4;
    }
    if (item.profile && typeof item.profile === "object") {
      const raw = item.profile as Record<string, unknown>;
      const profile: CoffeeProfile = {};
      for (const key of NOTE_KEYS) {
        const list = raw[key];
        if (list === undefined || list === null) continue;
        if (!Array.isArray(list) || list.length > 6 || list.some((d) => typeof d !== "string" || !DESCRIPTOR.test(d) || d === "nao-senti")) throw new Error("Perfil do café: até 6 notas por grupo.");
        if (list.length) profile[key] = [...new Set(list as string[])];
      }
      if (Object.keys(profile).length) out.profile = profile;
    }
    return out;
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
  for (const key of SENSORY_KEYS) {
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
  // "confidence" (aulas antigas) é ignorada de propósito.
  if (raw.tastes && typeof raw.tastes === "object") {
    const t = raw.tastes as Record<string, unknown>;
    const tried = Array.isArray(t.tried) ? [...new Set(t.tried.filter((x): x is string => (CUP_TASTES as readonly string[]).includes(x as string)))] : [];
    const favorite = typeof t.favorite === "string" && (CUP_TASTES as readonly string[]).includes(t.favorite) ? t.favorite : undefined;
    if (tried.length || favorite) out.tastes = { ...(tried.length ? { tried } : {}), ...(favorite ? { favorite } : {}) };
  }
  if (raw.mixes && typeof raw.mixes === "object") {
    const m = raw.mixes as Record<string, unknown>;
    const mixes: NonNullable<ClassAnswers["mixes"]> = {};
    if ((MIX_SALT_BITTER as readonly unknown[]).includes(m.saltBitter)) mixes.saltBitter = m.saltBitter as (typeof MIX_SALT_BITTER)[number];
    if ((MIX_SALT_SWEET as readonly unknown[]).includes(m.saltSweet)) mixes.saltSweet = m.saltSweet as (typeof MIX_SALT_SWEET)[number];
    if ((MIX_SUGAR_ACID as readonly unknown[]).includes(m.sugarAcid)) mixes.sugarAcid = m.sugarAcid as (typeof MIX_SUGAR_ACID)[number];
    if (Object.keys(mixes).length) out.mixes = mixes;
  }
  if (raw.liking && typeof raw.liking === "object") {
    const liking: Record<string, number> = {};
    for (const [code, value] of Object.entries(raw.liking as Record<string, unknown>)) {
      if (!codes.includes(code)) continue;
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > 4) throw new Error("Escolha uma das 4 carinhas.");
      liking[code] = n;
    }
    if (Object.keys(liking).length) out.liking = liking;
  }
  if (raw.howto && typeof raw.howto === "object") {
    const howto: Record<string, HowtoAnswer> = {};
    for (const [code, value] of Object.entries(raw.howto as Record<string, unknown>)) {
      if (!codes.includes(code) || !value || typeof value !== "object") continue;
      const entry: HowtoAnswer = {};
      for (const group of Object.keys(HOWTO_OPTIONS) as HowtoKey[]) {
        const list = (value as Record<string, unknown>)[group];
        if (!Array.isArray(list)) continue;
        const allowed = HOWTO_OPTIONS[group] as readonly string[];
        const picked = [...new Set(list.filter((x): x is string => typeof x === "string" && allowed.includes(x)))];
        if (picked.length) entry[group] = picked;
      }
      if (Object.keys(entry).length) howto[code] = entry;
    }
    if (Object.keys(howto).length) out.howto = howto;
  }
  if (Array.isArray(raw.favorite)) {
    const ranking = raw.favorite.filter((code): code is string => typeof code === "string" && codes.includes(code));
    if (new Set(ranking).size !== ranking.length) throw new Error("Cada café aparece uma vez no ranking.");
    if (ranking.length) out.favorite = ranking;
  }
  return out;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (n: number, d: number) => (d ? Math.round((100 * n) / d) : 0);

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
export function aggregateAny(all: ClassAnswers[], stage: StageKey | "favorite" | "liking" | "howto" | TasteStage, codes: string[]) {
  switch (stage) {
    case "favorite": return aggregateRanking(all, codes);
    case "tastes": return aggregateTastes(all);
    case "mixes": return aggregateMixes(all);
    case "liking": return aggregateLiking(all, codes);
    case "howto": return aggregateHowto(all, codes);
    case "notes1":
    case "notes2": return aggregateNotes(all, stage, roundCodes(stage, codes));
    case "brain": case "acids": case "history": case "extraction": case "drip":
      return { stage, answered: 0 };
    default: return aggregateStage(all, stage, codes);
  }
}

/** Rodada de anotações: por café, o que a turma mais marcou em sabor, acidez e final. */
export function aggregateNotes(all: ClassAnswers[], stage: "notes1" | "notes2", codes: string[]) {
  const touched = (a: ClassAnswers) => codes.some((code) => NOTE_KEYS.some((k) => a[k]?.[code]?.descriptors?.length));
  const top = (key: (typeof NOTE_KEYS)[number], code: string) => {
    const answers = all.map((a) => a[key]?.[code]).filter((x): x is CoffeeAnswer => Boolean(x?.descriptors?.length));
    const counts = new Map<string, number>();
    for (const a of answers) for (const d of a.descriptors ?? []) counts.set(d, (counts.get(d) ?? 0) + 1);
    return [...counts].map(([k, count]) => ({ key: k, count, pct: pct(count, answers.length) })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)).slice(0, 5);
  };
  return {
    stage,
    answered: all.filter(touched).length,
    coffees: codes.map((code) => ({
      code,
      n: all.filter((a) => NOTE_KEYS.some((k) => a[k]?.[code]?.descriptors?.length)).length,
      flavor: top("flavor", code), acidity: top("acidity", code), aftertaste: top("aftertaste", code),
    })),
  };
}

/** Copinhos: quantos provaram cada gosto e qual gosto a turma mais curte. */
export function aggregateTastes(all: ClassAnswers[]) {
  const answered = all.filter((a) => a.tastes?.tried?.length || a.tastes?.favorite).length;
  const voters = all.filter((a) => a.tastes?.favorite).length;
  return {
    stage: "tastes" as const,
    answered,
    tastes: CUP_TASTES.map((key) => {
      const tried = all.filter((a) => a.tastes?.tried?.includes(key)).length;
      const favorite = all.filter((a) => a.tastes?.favorite === key).length;
      return { key, tried, favorite, favoritePct: pct(favorite, voters) };
    }),
  };
}

/** Experimentos: como a turma sentiu o sal no amargo e o açúcar no ácido. */
export function aggregateMixes(all: ClassAnswers[]) {
  const count = <T extends string>(field: "saltBitter" | "saltSweet" | "sugarAcid", options: readonly T[]) => {
    const n = all.filter((a) => a.mixes?.[field]).length;
    return { n, options: options.map((key) => { const c = all.filter((a) => a.mixes?.[field] === key).length; return { key, count: c, pct: pct(c, n) }; }) };
  };
  return { stage: "mixes" as const, answered: all.filter((a) => a.mixes && Object.keys(a.mixes).length).length, saltBitter: count("saltBitter", MIX_SALT_BITTER), saltSweet: count("saltSweet", MIX_SALT_SWEET), sugarAcid: count("sugarAcid", MIX_SUGAR_ACID) };
}

/** Gostou? Por café: quantas pessoas em cada carinha (índice 0 = "não é pra mim", 3 = "amei") e a mais escolhida. */
export function aggregateLiking(all: ClassAnswers[], codes: string[]) {
  return {
    stage: "liking" as const,
    answered: all.filter((a) => a.liking && Object.keys(a.liking).length).length,
    coffees: codes.map((code) => {
      const histogram = [0, 0, 0, 0];
      for (const a of all) { const v = a.liking?.[code]; if (v) histogram[v - 1]! += 1; }
      const n = histogram.reduce((s, v) => s + v, 0);
      let top: number | null = null;
      for (let i = 0; i < histogram.length; i += 1) if (histogram[i]! && (top === null || histogram[i]! >= histogram[top - 1]!)) top = i + 1;
      return { code, n, histogram, top, lovedPct: pct(histogram[3]!, n) };
    }),
  };
}

/** Como eu tomaria: por café, as escolhas mais comuns de quando, como e com o quê. */
export function aggregateHowto(all: ClassAnswers[], codes: string[]) {
  return {
    stage: "howto" as const,
    answered: all.filter((a) => a.howto && Object.keys(a.howto).length).length,
    coffees: codes.map((code) => {
      const answers = all.map((a) => a.howto?.[code]).filter((x): x is HowtoAnswer => Boolean(x));
      const groups = Object.fromEntries((Object.keys(HOWTO_OPTIONS) as HowtoKey[]).map((group) => [group, (HOWTO_OPTIONS[group] as readonly string[])
        .map((key) => { const c = answers.filter((a) => a[group]?.includes(key)).length; return { key, count: c, pct: pct(c, answers.length) }; })
        .sort((a, b) => b.count - a.count)])) as Record<HowtoKey, Array<{ key: string; count: number; pct: number }>>;
      return { code, n: answers.length, ...groups };
    }),
  };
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

/** Valor mais frequente de uma lista (empate: o primeiro na ordem das opções). */
function mostCommon(values: string[], order: readonly string[]) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | null = null;
  for (const key of order) if ((counts.get(key) ?? 0) > (best ? counts.get(best) ?? 0 : 0)) best = key;
  return best;
}

/** Resumo pessoal do encerramento e do relatório. */
export function personalSummary(mine: ClassAnswers, all: ClassAnswers[], coffees: ClassCoffee[]) {
  const families = new Map<string, number>();
  for (const key of SENSORY_KEYS) {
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
  // Favorito: o 1º do ranking; se não fez o ranking, o café com a carinha mais alta.
  const liked = Object.entries(mine.liking ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const myFavorite = mine.favorite?.[0] ?? liked?.[0] ?? null;
  const classFav = classFavorite?.firsts ? classFavorite.code : null;
  const moment = mostCommon(Object.values(mine.howto ?? {}).flatMap((h) => h.when ?? []), HOWTO_OPTIONS.when);
  const mixes = aggregateMixes(all);
  return {
    family, radarStages, profile, myFavorite, classFavorite: classFav,
    myFavoriteLiking: myFavorite ? mine.liking?.[myFavorite] ?? null : null,
    favoriteTaste: mine.tastes?.favorite ?? null,
    tried: mine.tastes?.tried ?? [],
    mixes: { mine: mine.mixes ?? {}, saltBitter: mixes.saltBitter, saltSweet: mixes.saltSweet, sugarAcid: mixes.sugarAcid },
    liking: mine.liking ?? {},
    howto: mine.howto ?? {},
    moment,
    badges: badgesOf(mine, { myFavorite, classFavorite: classFav }),
    wheel: flavorWheel(mine, codes),
    recommendations: recommendCoffees(mine, coffees),
  };
}

/** Roda dos sabores: em quais cafés a pessoa achou cada sabor, acidez e final. */
export function flavorWheel(mine: ClassAnswers, codes: string[]) {
  const collect = (key: (typeof NOTE_KEYS)[number]) => {
    const out: Record<string, string[]> = {};
    for (const code of codes) for (const d of mine[key]?.[code]?.descriptors ?? []) (out[d] ??= []).push(code);
    return out;
  };
  const flavor = collect("flavor");
  const families = new Map<string, number>();
  for (const [d, found] of Object.entries(flavor)) {
    const family = DESCRIPTOR_FAMILY[d];
    if (family) families.set(family, (families.get(family) ?? 0) + found.length);
  }
  return {
    flavor,
    acidity: collect("acidity"),
    aftertaste: collect("aftertaste"),
    families: [...families].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([family, count]) => ({ family, count })),
    total: Object.keys(flavor).length,
  };
}

/** Palavras que, nas notas do café cadastradas pelo instrutor, indicam cada família.
 *  Valem como começo de palavra ("frutad" pega "frutado"); com "=" no fim, só a palavra inteira. */
const FAMILY_WORDS: Record<string, string[]> = {
  frutas: ["fruta", "frutad", "citric", "cítric", "laranja", "limão", "limao", "maçã=", "maca=", "uva", "morango", "manga", "amarel", "vermelh", "tropical", "pêssego", "pessego"],
  flores: ["floral", "flor=", "flores", "jasmim", "chá=", "cha="],
  chocolate: ["chocolate", "cacau", "nozes", "castanha", "avelã", "avela", "amêndoa", "amendoa", "torrad", "cereal"],
  doces: ["caramel", "mel=", "melad", "rapadura", "mascavo", "baunilha", "doce", "açúcar", "acucar"],
  especiarias: ["especiaria", "canela", "cravo", "noz-moscada"],
  fermentados: ["ferment", "vinho", "licor", "vinhoso"],
};

/** Cafés da aula que combinam com o que a pessoa mais encontrou (pelas notas cadastradas). */
export function recommendCoffees(mine: ClassAnswers, coffees: ClassCoffee[]) {
  const families = flavorWheel(mine, coffees.map((c) => c.code)).families.slice(0, 2).map((f) => f.family);
  if (!families.length) return [];
  return coffees
    .map((coffee) => {
      const words = (coffee.notes ?? "").toLocaleLowerCase("pt-BR").split(/[^\p{L}-]+/u).filter(Boolean);
      const hit = (word: string) => word.endsWith("=") ? words.includes(word.slice(0, -1)) : words.some((w) => w.startsWith(word));
      const matched = families.filter((family) => (FAMILY_WORDS[family] ?? []).some(hit));
      return { code: coffee.code, name: coffee.name ?? null, matched };
    })
    .filter((r) => r.matched.length)
    .sort((a, b) => b.matched.length - a.matched.length || a.code.localeCompare(b.code))
    .slice(0, 2);
}

export type Badge = { key: "primeiros-gostos" | "cientista" | "mesmo-gosto" | "escritor" | "maratona"; coffee?: string; count?: number };

/**
 * Selos do relatório (reforço positivo). Cada um vem de um comportamento
 * concreto, para a pessoa saber o que fez bem e repetir. Nada de "acerto":
 * a aula é de apreciação, não de prova.
 */
export function badgesOf(mine: ClassAnswers, ctx: { myFavorite: string | null; classFavorite: string | null }): Badge[] {
  const out: Badge[] = [];
  if (CUP_TASTES.every((t) => mine.tastes?.tried?.includes(t))) out.push({ key: "primeiros-gostos" });
  if (mine.mixes?.saltBitter && mine.mixes?.saltSweet && mine.mixes?.sugarAcid) out.push({ key: "cientista" });
  if (ctx.myFavorite && ctx.myFavorite === ctx.classFavorite) out.push({ key: "mesmo-gosto", coffee: ctx.myFavorite });
  const texts = SENSORY_KEYS.reduce((n, s) => n + Object.values(mine[s] ?? {}).filter((a) => a.text).length, 0);
  if (texts >= 3) out.push({ key: "escritor", count: texts });
  if (SENSORY_KEYS.every((s) => mine[s] && Object.keys(mine[s]!).length) && mine.liking && Object.keys(mine.liking).length && mine.favorite?.length) out.push({ key: "maratona" });
  return out;
}

/* ---------- Resultado: o que a turma e cada pessoa encontraram do perfil oficial ---------- */

const profileNotes = (coffee: ClassCoffee) => NOTE_KEYS.flatMap((group) => (coffee.profile?.[group] ?? []).map((key) => ({ group, key })));
const marked = (a: ClassAnswers, code: string, group: NoteKey) => a[group]?.[code]?.descriptors ?? [];
const answeredCoffee = (a: ClassAnswers, code: string) => NOTE_KEYS.some((g) => marked(a, code, g).filter((d) => d !== "nao-senti").length);
/** Fração das notas do perfil que a pessoa marcou neste café (null se não anotou ou o café não tem perfil). */
function hitRate(a: ClassAnswers, coffee: ClassCoffee) {
  const notes = profileNotes(coffee);
  if (!notes.length || !answeredCoffee(a, coffee.code)) return null;
  return notes.filter((n) => marked(a, coffee.code, n.group).includes(n.key)).length / notes.length;
}
const mean = (values: number[]) => (values.length ? values.reduce((t, v) => t + v, 0) / values.length : null);
const pctOf = (value: number | null) => (value === null ? null : Math.round(value * 100));

/** Telão: para cada café, quanto da turma achou cada nota do perfil e o que sentiu fora dele. */
export function classProfileResult(all: ClassAnswers[], coffees: ClassCoffee[]) {
  const withProfile = coffees.filter((c) => profileNotes(c).length);
  const result = withProfile.map((coffee) => {
    const tasters = all.filter((a) => answeredCoffee(a, coffee.code));
    const share = (group: NoteKey, key: string) => pct(tasters.filter((a) => marked(a, coffee.code, group).includes(key)).length, tasters.length);
    const notes = profileNotes(coffee).map((n) => ({ ...n, pct: share(n.group, n.key) }));
    // Fora do perfil: só o que pelo menos 10% sentiu, até 2 por grupo.
    const extras = NOTE_KEYS.flatMap((group) => {
      const counts = new Map<string, number>();
      for (const a of tasters) for (const d of marked(a, coffee.code, group)) if (d !== "nao-senti" && !(coffee.profile?.[group] ?? []).includes(d)) counts.set(d, (counts.get(d) ?? 0) + 1);
      return [...counts].map(([key, count]) => ({ group, key, pct: pct(count, tasters.length) })).filter((e) => e.pct >= 10).sort((x, y) => y.pct - x.pct || x.key.localeCompare(y.key)).slice(0, 2);
    });
    return { code: coffee.code, tasters: tasters.length, notes, extras, hitPct: pctOf(mean(tasters.map((a) => hitRate(a, coffee)!))) };
  });
  const people = all.map((a) => personalRate(a, withProfile)).filter((r): r is number => r !== null);
  return { tasters: people.length, hitPct: pctOf(mean(people)), coffees: result };
}

/** Acertos da pessoa somando os cafés que ela anotou. */
function personalRate(a: ClassAnswers, coffees: ClassCoffee[]) {
  let found = 0;
  let total = 0;
  for (const coffee of coffees) {
    if (!answeredCoffee(a, coffee.code)) continue;
    const notes = profileNotes(coffee);
    total += notes.length;
    found += notes.filter((n) => marked(a, coffee.code, n.group).includes(n.key)).length;
  }
  return total ? found / total : null;
}

const STRENGTH_LABEL: Record<string, string> = {
  frutas: "sabores de frutas e acidez", flores: "notas florais e de chá", chocolate: "chocolate e nozes",
  doces: "doces, como caramelo e mel", especiarias: "especiarias", fermentados: "notas fermentadas",
};

/** Relatório: o que você acertou de cada café, comparado com a turma. */
export function personalProfileResult(mine: ClassAnswers, all: ClassAnswers[], coffees: ClassCoffee[]) {
  const classResult = classProfileResult(all, coffees);
  const families = new Map<string, number>();
  let found = 0;
  let total = 0;
  const result = classResult.coffees.map((agg) => {
    const coffee = coffees.find((c) => c.code === agg.code)!;
    const answered = answeredCoffee(mine, coffee.code);
    const rows = agg.notes.map((n) => {
      const hit = marked(mine, coffee.code, n.group).includes(n.key);
      if (hit && DESCRIPTOR_FAMILY[n.key]) families.set(DESCRIPTOR_FAMILY[n.key]!, (families.get(DESCRIPTOR_FAMILY[n.key]!) ?? 0) + 1);
      return { group: n.group, key: n.key, status: hit ? ("hit" as const) : ("missed" as const), classPct: n.pct };
    });
    const extras = NOTE_KEYS.flatMap((group) => marked(mine, coffee.code, group).filter((d) => d !== "nao-senti" && !(coffee.profile?.[group] ?? []).includes(d)).map((key) => ({ group, key, status: "extra" as const, classPct: null })));
    const hits = rows.filter((r) => r.status === "hit").length;
    if (answered) { found += hits; total += rows.length; }
    return { code: coffee.code, answered, found: hits, total: rows.length, pct: answered ? Math.round((hits / rows.length) * 100) : null, classPct: agg.hitPct, rows: [...rows.filter((r) => r.status === "hit"), ...rows.filter((r) => r.status === "missed"), ...extras] };
  });
  const strength = [...families].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  return { found, total, pct: total ? Math.round((found / total) * 100) : null, classPct: classResult.hitPct, strength: strength ? STRENGTH_LABEL[strength] ?? null : null, coffees: result };
}
