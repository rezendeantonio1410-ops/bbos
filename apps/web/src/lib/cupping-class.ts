/**
 * Conteúdo da Aula guiada de prova (textos, etapas e notas com imagem).
 * As chaves das notas precisam bater com DESCRIPTOR_FAMILY em
 * apps/api/src/cupping-class.ts.
 */

export const COFFEE_COLORS: Record<string, string> = { A: "#0a6ed1", B: "#e9a23b", C: "#2a9d8f", D: "#8e5ea2", E: "#b5651d", F: "#5b6b7a" };

export type Descriptor = { key: string; label: string; image?: string; icon?: "bubbles" | "sharp" | "drop" | "wave"; hint?: string };

const S = "/sensory";
export const AROMA_NOTES: Descriptor[] = [
  { key: "chocolate", label: "Chocolate", image: `${S}/aroma/tostado/cacau-chocolate/chocolate-amargo.webp` },
  { key: "caramelo", label: "Caramelo", image: `${S}/aroma/doce/acucares-caramelizados/caramelo.webp` },
  { key: "nozes", label: "Nozes", image: `${S}/aroma/tostado/nozes/avela-torrada.webp` },
  { key: "frutas-vermelhas", label: "Frutas vermelhas", image: `${S}/aroma/frutado/frutas-vermelhas/morango.webp` },
  { key: "citrico", label: "Cítrico", image: `${S}/aroma/frutado/citricos/limao.webp` },
  { key: "frutas-amarelas", label: "Frutas amarelas", image: `${S}/aroma/frutado/tropicais/manga.png` },
  { key: "floral", label: "Floral", image: `${S}/aroma/floral/flores-brancas/jasmim.webp` },
  { key: "mel", label: "Mel", image: `${S}/aroma/doce/acucares-caramelizados/mel.webp` },
  { key: "especiarias", label: "Especiarias", image: `${S}/aroma/descriptors/especiarias/canela.png` },
  { key: "tostado", label: "Pão torrado", image: `${S}/aroma/tostado/cereais/pao-torrado.png` },
  { key: "cha", label: "Chá", image: `${S}/flavor/generated/cha-preto.webp` },
  { key: "fermentado", label: "Fermentado", image: `${S}/aroma/families/fermentado.png` },
  { key: "vegetal", label: "Vegetal / verde", image: `${S}/aroma/families/vegetal.png` },
];

/** Tipos de acidez (o que dá para reconhecer na xícara). */
export const ACID_TYPES: Descriptor[] = [
  { key: "citrica", label: "Cítrica (laranja)", image: `${S}/flavor/generated/laranja.webp`, hint: "Viva e refrescante, como limão e laranja." },
  { key: "malica", label: "Málica (maçã verde)", image: `${S}/flavor/generated/maca-verde.webp`, hint: "Suculenta e crocante, como maçã verde e pera." },
  { key: "tartarica", label: "Tartárica (uva)", image: `${S}/flavor/generated/uva.webp`, hint: "Vinosa, como uva e vinho; seca um pouco a boca." },
  { key: "latica", label: "Lática (iogurte)", image: `${S}/aroma/descriptors/fermentado/iogurte-natural.webp`, hint: "Suave e cremosa, como iogurte." },
  { key: "fosforica", label: "Fosfórica (refrigerante)", icon: "bubbles", hint: "Brilhante e “faiscante” na língua, lembra refrigerante." },
  { key: "acetica", label: "Acética (vinagre)", icon: "sharp", hint: "Pungente, como vinagre. Em excesso é defeito." },
];

export const SWEET_NOTES: Descriptor[] = [
  { key: "mel", label: "Mel", image: `${S}/aroma/doce/acucares-caramelizados/mel.webp` },
  { key: "caramelo", label: "Caramelo", image: `${S}/aroma/doce/acucares-caramelizados/caramelo.webp` },
  { key: "mascavo", label: "Açúcar mascavo", image: `${S}/aroma/doce/acucares-caramelizados/acucar-mascavo.png` },
  { key: "frutas-secas", label: "Frutas maduras", image: `${S}/aroma/frutado/frutas-secas/uva-passa.png` },
  { key: "baunilha", label: "Baunilha", image: `${S}/aroma/doce/confeitaria/baunilha.png` },
  { key: "chocolate", label: "Chocolate ao leite", image: `${S}/aroma/tostado/cacau-chocolate/chocolate-ao-leite.png` },
];

export const BODY_TEXTURES: Descriptor[] = [
  { key: "leve", label: "Leve, como chá", icon: "wave" },
  { key: "sedoso", label: "Sedoso, como leite", icon: "wave" },
  { key: "cremoso", label: "Cremoso, como leite integral", icon: "drop" },
  { key: "aveludado", label: "Aveludado", icon: "drop" },
  { key: "xaroposo", label: "Grosso, como xarope", icon: "drop" },
  { key: "aspero", label: "Áspero / seco", icon: "sharp" },
];

export type StageContent = {
  key: string;
  title: string;
  short: string;
  subtitle: string;
  image?: string;
  /** O que é, em uma frase, para quem nunca provou café com atenção. */
  simple: string;
  steps: [string, string, string];
  scale: [string, string];
  notesTitle: string;
  notes: Descriptor[];
  fact: string;
  /** Exercício para repetir em casa, com coisas da cozinha (vai no guia do relatório). */
  practice: string;
  hostTip: string;
};

export const STAGES: StageContent[] = [
  {
    key: "fragrance", short: "Cheiro do pó", title: "Cheire o café antes da água", subtitle: "Etapa 1 · fragrância", image: `${S}/aroma/stages/fragrancia-seca.webp`,
    simple: "É o cheiro do café ainda em pó, antes de passar. Os provadores chamam de fragrância.",
    steps: ["Abra o pacote ou ponha uma colher de pó num copo", "Aproxime o nariz e dê 3 cheiradas curtas", "Pense: isso me lembra o quê?"],
    scale: ["fraco", "forte"], notesTitle: "Me lembra...", notes: AROMA_NOTES,
    fact: "Boa parte do que chamamos de sabor, na verdade, é cheiro. Por isso, gripado, tudo fica sem graça.",
    practice: "Abra o armário e cheire de olhos fechados: canela, chocolate, castanha, mel. Depois cheire o pó de café e compare.",
    hostTip: "Aqui não existe certo ou errado: só intensidade e memória.",
  },
  {
    key: "aroma", short: "Cheiro da xícara", title: "Agora cheire a xícara", subtitle: "Etapa 2 · aroma", image: `${S}/aroma/stages/aroma-crosta.webp`,
    simple: "É o cheiro do café já passado, quente na xícara. A água quente solta cheiros novos.",
    steps: ["Segure a xícara perto do nariz", "Cheire o vapor com calma", "Compare com o cheiro do pó: mudou?"],
    scale: ["fraco", "forte"], notesTitle: "Agora me lembra...", notes: AROMA_NOTES,
    fact: "A água quente libera cheiros que não aparecem no pó seco.",
    practice: "Cheire o pó e, logo depois, o café passado. Anote uma coisa que apareceu só na xícara.",
    hostTip: "Peça para comparar com o cheiro do pó: o que mudou?",
  },
  {
    key: "flavor", short: "Sabor", title: "Tome um gole com barulho", subtitle: "Etapa 3 · sabor",
    simple: "Sabor é o gosto na boca somado ao cheiro que sobe da boca para o nariz.",
    steps: ["Espere amornar (quente demais esconde o sabor)", "Puxe um gole com barulho, como sopa quente", "Solte o ar pelo nariz depois de engolir"],
    scale: ["fraco", "forte"], notesTitle: "O gosto lembra...", notes: AROMA_NOTES,
    fact: "O gole com barulho espalha o café pela boca e leva o cheiro até o nariz por dentro.",
    practice: "Tape o nariz e coma uma bala de fruta: quase não tem sabor. Solte o nariz: o sabor aparece. Isso é o nariz de dentro.",
    hostTip: "Lembre: sabor = gosto na língua + cheiro pelo nariz.",
  },
  {
    key: "acidity", short: "Acidez", title: "Dá água na boca?", subtitle: "Etapa 4 · acidez",
    simple: "Acidez boa é aquela sensação de fruta que dá água na boca. Não é azedo nem queimação no estômago.",
    steps: ["Tome um gole e espere 2 segundos", "Sinta as laterais da língua: encheu de saliva?", "Escolha a fruta que mais parece"],
    scale: ["pouca", "muita"], notesTitle: "Parece com qual?", notes: ACID_TYPES,
    fact: "Acidez boa é brilho, não azedo. Cafés de torra mais clara guardam mais dessa acidez de fruta.",
    practice: "Prove, um depois do outro, um gole de suco de laranja, um pedaço de maçã verde, uma uva e uma colher de iogurte. Cada um tem um tipo de acidez.",
    hostTip: "Mostre os 6 tipos com exemplos: limão, maçã verde, uva, iogurte, refrigerante, vinagre.",
  },
  {
    key: "sweetness", short: "Doçura", title: "Onde está o doce?", subtitle: "Etapa 5 · doçura",
    simple: "Mesmo sem açúcar, um bom café parece um pouco doce. Esse doce vem do próprio grão.",
    steps: ["Deixe o café esfriar mais um pouco", "Tome um gole devagar", "Pense: que doce isso lembra?"],
    scale: ["pouca", "muita"], notesTitle: "Lembra qual doce?", notes: SWEET_NOTES,
    fact: "O café não tem açúcar adicionado: o doce vem dos açúcares do grão que viram caramelo na torra.",
    practice: "Prove o café quente e depois morno. Na maioria das vezes, morno parece mais doce.",
    hostTip: "Doçura costuma aparecer mais quando o café esfria um pouco.",
  },
  {
    key: "body", short: "Corpo", title: "É leve ou encorpado?", subtitle: "Etapa 6 · corpo",
    simple: "Corpo é o peso do café na boca: leve como água ou cheio como leite integral.",
    steps: ["Segure o gole na boca por 2 segundos", "Passe a língua no céu da boca", "Parece água, leite ou creme?"],
    scale: ["leve", "encorpado"], notesTitle: "Na boca parece...", notes: BODY_TEXTURES,
    fact: "Corpo é sensação, não gosto: os óleos naturais do café dão a impressão de peso.",
    practice: "Tome um gole de água, depois de leite desnatado e de leite integral. Sinta a diferença de peso na língua.",
    hostTip: "Use a comparação água → leite desnatado → leite integral → creme.",
  },
  {
    key: "aftertaste", short: "Finalização", title: "O que fica depois de engolir?", subtitle: "Etapa 7 · finalização",
    simple: "É o gosto que fica na boca depois de engolir. Quanto mais tempo fica (e agradável), melhor.",
    steps: ["Engula o gole", "Respire pelo nariz", "Conte quantos segundos o gosto fica"],
    scale: ["curta", "longa"], notesTitle: "O que ficou na boca?", notes: AROMA_NOTES,
    fact: "Um gosto que fica muito tempo e é agradável é um dos sinais de café de qualidade.",
    practice: "Depois do café, conte os segundos até o gosto sumir. Faça o mesmo com outro café e compare.",
    hostTip: "Peça para contarem os segundos em voz alta (ou no chat).",
  },
  {
    key: "favorite", short: "Preferido", title: "Qual você levaria para casa?", subtitle: "Etapa 8 · preferido",
    simple: "Agora vale só o seu gosto. Não há resposta errada.",
    steps: ["Prove os 4 mais uma vez", "Toque do favorito ao menos preferido", "Sem pensar demais"],
    scale: ["", ""], notesTitle: "", notes: [],
    fact: "Gosto pessoal e qualidade técnica são coisas diferentes, e as duas importam.",
    practice: "Sirva seu favorito para alguém de casa e conte o que você aprendeu hoje.",
    hostTip: "Antes de revelar, pergunte: alguém mudou de ideia durante a aula?",
  },
];

/** Nome que a pessoa conhece (o do pacote) ou "Café A". */
export const coffeeLabel = (coffees: Array<{ code: string; name?: string }>, code: string) => coffees.find((c) => c.code === code)?.name || `Café ${code}`;

export const FAMILY_LABEL: Record<string, string> = {
  frutas: "frutas", flores: "flores", chocolate: "chocolate e nozes", doces: "doces", especiarias: "especiarias", fermentados: "fermentados",
};

const ALL_NOTES = [...AROMA_NOTES, ...ACID_TYPES, ...SWEET_NOTES, ...BODY_TEXTURES];
export const noteOf = (key: string) => ALL_NOTES.find((n) => n.key === key) ?? { key, label: key };

/* ---------- Introdução: como o sabor funciona (para leigos) ---------- */

export type BasicTaste = { key: string; label: string; emoji: string; color: string; what: string; where: string; inCoffee: string; tryIt: string };

/** Os 5 gostos básicos, um a um. A língua inteira sente todos (o "mapa da língua" é mito). */
export const BASIC_TASTES: BasicTaste[] = [
  { key: "doce", label: "Doce", emoji: "🍯", color: "#e9a23b", what: "Vem dos açúcares. O corpo entende como energia, por isso a gente gosta logo de cara.", where: "mel, fruta madura, caramelo", inCoffee: "Vem do próprio grão, que carameliza na torra. Aparece mais quando o café amorna.", tryIt: "Água com 1 colher de chá de açúcar." },
  { key: "acido", label: "Ácido", emoji: "🍋", color: "#c9b400", what: "Faz a boca salivar e dá frescor. É o “brilho” de frutas como laranja e maçã verde.", where: "limão, laranja, maçã verde, iogurte", inCoffee: "A acidez boa lembra fruta e dá água na boca. Azedo de verdade (que incomoda) é defeito.", tryIt: "Água com umas gotas de limão." },
  { key: "amargo", label: "Amargo", emoji: "🍫", color: "#6b4a3a", what: "É o gosto de alerta do corpo, por isso estranhamos no começo. Em equilíbrio, dá estrutura.", where: "chocolate amargo, jiló, chá preto, cerveja", inCoffee: "Vem da cafeína e da torra. Torra muito escura ou café passado demais deixam mais amargo.", tryIt: "Um gole de chá preto forte, sem açúcar." },
  { key: "salgado", label: "Salgado", emoji: "🧂", color: "#5b6b7a", what: "Vem do sal. Em pouca quantidade, realça os outros gostos.", where: "sal, azeitona, queijo", inCoffee: "Quase não aparece. Mas uma pitada de sal diminui o amargo, e é por isso que alguns cozinheiros fazem esse truque.", tryIt: "Água com uma pitada de sal." },
  { key: "umami", label: "Umami", emoji: "🍅", color: "#bb4a2a", what: "Palavra japonesa para “saboroso”. É o gosto de caldo, de comida que “enche a boca”.", where: "tomate maduro, queijo parmesão, cogumelo, caldo de carne", inCoffee: "Quase não aparece no café. Ajuda a entender por que café combina com pão de queijo.", tryIt: "Um pedacinho de parmesão ou de tomate maduro." },
];

export type TasteMix = { a: string; b: string; effect: string; example: string };

/** Quando os gostos se juntam (interações bem conhecidas na ciência dos alimentos). */
export const TASTE_MIXES: TasteMix[] = [
  { a: "doce", b: "acido", effect: "O açúcar suaviza a acidez.", example: "Limonada: sem açúcar é ácida demais; com açúcar fica equilibrada." },
  { a: "doce", b: "amargo", effect: "O doce disfarça o amargo.", example: "Chocolate ao leite parece bem menos amargo que o 70%." },
  { a: "salgado", b: "amargo", effect: "Um pouco de sal diminui o amargo.", example: "Uma pitada de sal deixa o jiló e o café amargo mais suaves." },
  { a: "salgado", b: "doce", effect: "Pouco sal realça o doce.", example: "Caramelo salgado parece mais doce que o caramelo comum." },
  { a: "acido", b: "salgado", effect: "A acidez aumenta a sensação de sal.", example: "Limão na salada: dá para usar menos sal." },
];

/** A fórmula do sabor, em três partes. */
export const FLAVOR_PARTS = [
  { emoji: "👅", label: "Gosto", detail: "Na língua: só 5 gostos (doce, ácido, amargo, salgado, umami)." },
  { emoji: "👃", label: "Cheiro", detail: "No nariz, por fora e por dentro da boca: milhares de cheiros. É a maior parte do sabor." },
  { emoji: "🤲", label: "Sensação", detail: "O toque na boca: peso (corpo), temperatura, se “seca” a boca." },
];
