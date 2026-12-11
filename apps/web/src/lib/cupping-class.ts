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

export type StageKind = "tastes" | "mixes" | "aroma" | "acidity" | "sweetness" | "body" | "liking" | "howto" | "ranking";

export type StageContent = {
  key: string;
  kind: StageKind;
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
    key: "tastes", kind: "tastes", short: "Os 5 gostos", title: "Prove os copinhos", subtitle: "Etapa 1 · os 5 gostos",
    simple: "A língua sente só 5 gostos: doce, ácido, salgado, amargo e umami. Todo o resto do sabor vem do nariz.",
    steps: ["Prove um copinho de cada vez", "Tome um gole de água entre um e outro", "Marque cada copinho que provou"],
    scale: ["", ""], notesTitle: "", notes: [],
    fact: "A língua inteira sente os 5 gostos. Aquele “mapa da língua” dos livros antigos é um mito.",
    practice: "Monte os 4 copinhos em casa (açúcar, limão, sal e chá preto forte) e prove de olhos fechados. Peça para alguém trocar a ordem.",
    hostTip: "Um copinho por vez, com água entre eles. O umami a gente só explica: parmesão, tomate maduro, cogumelo.",
  },
  {
    key: "mixes", kind: "mixes", short: "Modulação dos sabores", title: "Um gosto muda o outro", subtitle: "Etapa 2 · modulação dos sabores",
    simple: "Os gostos conversam entre si: o sal diminui o amargo e realça o doce; o açúcar suaviza o ácido e disfarça o amargo.",
    steps: ["Faça os 3 experimentos com os sachês", "Prove e conte o que mudou", "Brinque com os cartões: o que acontece se...?"],
    scale: ["", ""], notesTitle: "", notes: [],
    fact: "Cozinheiros usam isso o tempo todo: pitada de sal no doce, açúcar no molho de tomate, limão na salada.",
    practice: "Prove um pedaço de melancia, depois outro com uma pitadinha de sal. Faça uma limonada sem açúcar e adoce aos poucos.",
    hostTip: "Faça os experimentos junto com a turma, um por vez. Depois revele os cartões no telão e pergunte quem já sabia.",
  },
  {
    key: "fragrance", kind: "aroma", short: "Cheiro do pó", title: "Cheire o café antes da água", subtitle: "Etapa 3 · cheiro do pó", image: `${S}/aroma/stages/fragrancia-seca.webp`,
    simple: "É o cheiro do café ainda em pó, antes de passar. Os provadores chamam de fragrância.",
    steps: ["Aproxime o nariz do pó", "Dê 3 cheiradas curtas", "Pense: isso me lembra o quê?"],
    scale: ["fraco", "forte"], notesTitle: "Me lembra...", notes: AROMA_NOTES,
    fact: "Boa parte do que chamamos de sabor, na verdade, é cheiro. Por isso, gripado, tudo fica sem graça.",
    practice: "Abra o armário e cheire de olhos fechados: canela, chocolate, castanha, mel. Depois cheire o pó de café e compare.",
    hostTip: "Aqui não existe certo ou errado: vale a sua memória.",
  },
  {
    key: "aroma", kind: "aroma", short: "Cheiro da xícara", title: "Agora cheire a xícara", subtitle: "Etapa 4 · cheiro da xícara", image: `${S}/aroma/stages/aroma-crosta.webp`,
    simple: "É o cheiro do café já passado, quente na xícara. A água quente solta cheiros novos.",
    steps: ["Segure a xícara perto do nariz", "Cheire o vapor com calma", "Mudou em relação ao pó?"],
    scale: ["fraco", "forte"], notesTitle: "Agora me lembra...", notes: AROMA_NOTES,
    fact: "A água quente libera cheiros que não aparecem no pó seco.",
    practice: "Cheire o pó e, logo depois, o café passado. Anote uma coisa que apareceu só na xícara.",
    hostTip: "Peça para comparar com o cheiro do pó: o que mudou?",
  },
  {
    key: "flavor", kind: "aroma", short: "Sabor", title: "Tome um gole com barulho", subtitle: "Etapa 5 · sabor",
    simple: "Sabor é o gosto na língua (os copinhos!) somado ao cheiro que sobe da boca para o nariz.",
    steps: ["Espere amornar um pouco", "Puxe um gole com barulho, como sopa quente", "Solte o ar pelo nariz depois de engolir"],
    scale: ["fraco", "forte"], notesTitle: "O gosto lembra...", notes: AROMA_NOTES,
    fact: "O gole com barulho espalha o café pela boca e leva o cheiro até o nariz por dentro.",
    practice: "Tape o nariz e coma uma bala de fruta: quase não tem sabor. Solte o nariz: o sabor aparece. Isso é o nariz de dentro.",
    hostTip: "Lembre: sabor = gosto na língua + cheiro pelo nariz.",
  },
  {
    key: "acidity", kind: "acidity", short: "Dá água na boca?", title: "Dá água na boca?", subtitle: "Etapa 6 · acidez",
    simple: "Lembra do copinho 2, do limão? No café, esse ácido aparece mais suave, como fruta, e dá água na boca.",
    steps: ["Tome um gole e espere 2 segundos", "Encheu a boca de saliva, como no copinho 2?", "Escolha a fruta que mais parece"],
    scale: ["pouca", "muita"], notesTitle: "Parece com qual fruta?", notes: ACID_TYPES,
    fact: "Acidez boa é brilho, não azedo. Cafés de torra mais clara guardam mais dessa acidez de fruta.",
    practice: "Prove, um depois do outro, um gole de suco de laranja, um pedaço de maçã verde, uma uva e uma colher de iogurte. Cada um tem um tipo de acidez.",
    hostTip: "Compare com o copinho 2: o café tem um ácido bem mais suave e frutado.",
  },
  {
    key: "sweetness", kind: "sweetness", short: "Doçura", title: "Onde está o doce?", subtitle: "Etapa 7 · doçura",
    simple: "Lembra do copinho 1? Mesmo sem açúcar, um bom café parece um pouco doce. Esse doce vem do próprio grão.",
    steps: ["Deixe o café esfriar mais um pouco", "Tome um gole devagar", "Pense: que doce isso lembra?"],
    scale: ["pouca", "muita"], notesTitle: "Lembra qual doce?", notes: SWEET_NOTES,
    fact: "O café não tem açúcar adicionado: o doce vem dos açúcares do grão que viram caramelo na torra.",
    practice: "Prove o café quente e depois morno. Na maioria das vezes, morno parece mais doce.",
    hostTip: "Doçura costuma aparecer mais quando o café esfria um pouco.",
  },
  {
    key: "body", kind: "body", short: "Corpo", title: "É leve ou encorpado?", subtitle: "Etapa 8 · corpo",
    simple: "Corpo é o peso do café na boca: leve como água ou cheio como leite integral.",
    steps: ["Segure o gole na boca por 2 segundos", "Passe a língua no céu da boca", "Parece água, leite ou creme?"],
    scale: ["leve", "encorpado"], notesTitle: "Na boca parece...", notes: BODY_TEXTURES,
    fact: "Corpo é sensação, não gosto: os óleos naturais do café dão a impressão de peso.",
    practice: "Tome um gole de água, depois de leite desnatado e de leite integral. Sinta a diferença de peso na língua.",
    hostTip: "Use a comparação: água do copo → leite → creme.",
  },
  {
    key: "aftertaste", kind: "aroma", short: "O que fica", title: "O que fica depois de engolir?", subtitle: "Etapa 9 · o que fica",
    simple: "É o gosto que fica na boca depois de engolir. Lembra do copinho 4? Aqui o amargo, se aparecer, deve ser gostoso, como chocolate.",
    steps: ["Engula o gole", "Respire pelo nariz", "Conte quantos segundos o gosto fica"],
    scale: ["curto", "longo"], notesTitle: "O que ficou na boca?", notes: AROMA_NOTES,
    fact: "Um gosto que fica muito tempo e é agradável é um dos sinais de café de qualidade.",
    practice: "Depois do café, conte os segundos até o gosto sumir. Faça o mesmo com outro café e compare.",
    hostTip: "Peça para contarem os segundos em voz alta.",
  },
  {
    key: "liking", kind: "liking", short: "Gostou?", title: "Você gostou?", subtitle: "Etapa 10 · gostou?",
    simple: "Agora vale só o seu gosto. Escolha uma carinha para cada café.",
    steps: ["Prove cada café mais uma vez", "Escolha a carinha", "Sem pensar demais"],
    scale: ["", ""], notesTitle: "", notes: [],
    fact: "Gosto pessoal e qualidade técnica são coisas diferentes, e as duas importam.",
    practice: "Ofereça dois cafés para alguém de casa e pergunte qual a pessoa prefere, e por quê.",
    hostTip: "Mostre no telão a carinha mais escolhida de cada café.",
  },
  {
    key: "howto", kind: "howto", short: "Como eu tomaria", title: "Como você tomaria?", subtitle: "Etapa 11 · como eu tomaria",
    simple: "Cada café combina com um momento. Escolha quando, como e com o que você tomaria.",
    steps: ["Pense no seu dia a dia", "Marque quantas opções quiser", "Faça para cada café"],
    scale: ["", ""], notesTitle: "", notes: [],
    fact: "Cafés com mais acidez costumam ir bem gelados ou com fruta; os de chocolate, com leite e bolo.",
    practice: "Prepare seu café favorito do jeito que você marcou e veja se combina mesmo.",
    hostTip: "Pergunte: alguém colocaria leite? Quem tomaria gelado?",
  },
  {
    key: "favorite", kind: "ranking", short: "Qual levaria", title: "Qual você levaria para casa?", subtitle: "Etapa 12 · qual levaria",
    simple: "Coloque os cafés em ordem, do que você mais levaria para casa ao que menos levaria.",
    steps: ["Prove mais uma vez, se quiser", "Toque do favorito ao menos preferido", "Sem pensar demais"],
    scale: ["", ""], notesTitle: "", notes: [],
    fact: "Não há resposta errada: o melhor café é o que você gosta de tomar.",
    practice: "Sirva seu favorito para alguém de casa e conte o que você aprendeu hoje.",
    hostTip: "Antes de revelar, pergunte: alguém mudou de ideia durante a aula?",
  },
];

/** Etapas de prova sensorial (força 1-5 + notas). */
export const SENSORY_STAGES = STAGES.filter((s) => ["aroma", "acidity", "sweetness", "body"].includes(s.kind));

/* ---------- Kit, copinhos e escolhas da apreciação ---------- */

/** Os 4 copinhos numerados do kit. O umami só é explicado. */
export const CUPS = [
  { n: 1, taste: "doce", label: "Água + açúcar", emoji: "🍯", color: "#e9a23b", feel: "Gostoso logo de cara. É o gosto de energia." },
  { n: 2, taste: "acido", label: "Água + limão", emoji: "🍋", color: "#c9b400", feel: "Dá água na boca e refresca." },
  { n: 3, taste: "salgado", label: "Água + sal", emoji: "🧂", color: "#5b6b7a", feel: "Pouquinho realça os outros gostos." },
  { n: 4, taste: "amargo", label: "Chá preto forte", emoji: "🫖", color: "#6b4a3a", feel: "Estranho no começo; em equilíbrio, dá estrutura." },
] as const;

export const TASTE_LABEL: Record<string, string> = { doce: "Doce", acido: "Ácido", salgado: "Salgado", amargo: "Amargo", umami: "Umami" };
export const TASTE_EMOJI: Record<string, string> = { doce: "🍯", acido: "🍋", salgado: "🧂", amargo: "🫖", umami: "🍅" };

/** Boas-vindas: quem conduz a aula (texto da página Sobre a Bispo). */
export const FOUNDERS = [
  { name: "Suzi Ninov", photo: "/brand/founders/suzi-ninov.jpg", role: "Cofundadora · no campo desde 2007", text: "Lê a planta, o solo e o manejo. Um café acompanhado por ela foi 1º lugar nacional em 2017." },
  { name: "José Rezende", photo: "/brand/founders/jose-rezende.jpg", role: "Cofundador · Q-Grader desde 2010", text: "Filho de produtores, prova café desde 2004 e leva cafés do Brasil para o mundo." },
];
export const WELCOME = {
  kicker: "Antes de começar · quem somos",
  title: "A Bispo é o encontro de Suzi e José.",
  text: "Suzi cuida do campo. José cuida da prova, da torra e do mercado. Um café só entra na Bispo quando os dois concordam.",
  invite: "Hoje você vai provar café do jeito que eles provam: com calma, com atenção e sem resposta errada.",
};

export const UMAMI_EXAMPLES = [
  { emoji: "🧀", label: "Parmesão" },
  { emoji: "🍅", label: "Tomate maduro" },
  { emoji: "🍄", label: "Cogumelo" },
  { emoji: "🍲", label: "Caldo" },
];

export const KIT_ITEMS = [
  { key: "cafes", emoji: "☕", label: "4 cafés com nome" },
  { key: "copinhos", emoji: "🥤", label: "4 copinhos numerados (1 a 4)" },
  { key: "saches", emoji: "🧂", label: "2 sachês de sal e 1 de açúcar" },
  { key: "agua", emoji: "💧", label: "1 copo de água" },
  { key: "xicara", emoji: "🍵", label: "1 xícara" },
];

export const MIX_EXPERIMENTS = [
  {
    key: "saltBitter" as const, title: "Experimento 1 · sal no amargo", emojis: "🧂+🫖",
    doIt: "Coloque uma pitada de sal (1º sachê) no copinho 4, o chá preto, e prove.",
    question: "O amargo ficou…",
    options: [{ key: "weaker", label: "Mais fraco" }, { key: "same", label: "Igual" }, { key: "stronger", label: "Mais forte" }],
    expected: "weaker", explain: "O sal “desliga” parte do amargo. É o truque da pitada de sal no café amargo.",
  },
  {
    key: "saltSweet" as const, title: "Experimento 2 · sal no doce", emojis: "🧂+🍯",
    doIt: "Coloque uma pitadinha de sal (2º sachê) no copinho 1, a água com açúcar, e prove.",
    question: "O doce ficou…",
    options: [{ key: "sweeter", label: "Mais gostoso" }, { key: "same", label: "Igual" }, { key: "less", label: "Menos doce" }],
    expected: "sweeter", explain: "Um pouquinho de sal realça o doce: é o segredo do caramelo salgado e da melancia com sal.",
  },
  {
    key: "sugarAcid" as const, title: "Experimento 3 · açúcar no ácido", emojis: "🍯+🍋",
    doIt: "Coloque o sachê de açúcar no copinho 2, a água com limão, e prove.",
    question: "O ácido ficou…",
    options: [{ key: "softer", label: "Mais suave" }, { key: "same", label: "Igual" }, { key: "stronger", label: "Mais forte" }],
    expected: "softer", explain: "O açúcar suaviza o ácido. Por isso o açúcar no café esconde a acidez de fruta.",
  },
];

/** Cartões lúdicos da modulação: pergunta na frente, resposta ao tocar. */
export const MODULATION_CARDS = [
  { emoji: "🍉🧂", question: "Pitada de sal na melancia?", answer: "Fica mais doce! O sal realça o doce.", rule: "sal realça o doce" },
  { emoji: "🍫", question: "Chocolate 70% ou ao leite: qual parece mais amargo?", answer: "O 70%. No ao leite, o açúcar e o leite disfarçam o amargo.", rule: "doce disfarça o amargo" },
  { emoji: "🍮🧂", question: "Por que todo mundo ama caramelo salgado?", answer: "O sal realça o doce e tira o enjoativo.", rule: "sal equilibra o doce" },
  { emoji: "☕🧂", question: "Café amargo demais + uma pitadinha de sal?", answer: "O amargo diminui. Truque antigo de cozinheiro (e de vó).", rule: "sal diminui o amargo" },
  { emoji: "🍋🍯", question: "Limonada sem açúcar ou com açúcar?", answer: "Com açúcar o ácido fica suave e equilibrado.", rule: "doce suaviza o ácido" },
  { emoji: "🍅🍬", question: "Por que se coloca uma pitada de açúcar no molho de tomate?", answer: "Para quebrar a acidez do tomate.", rule: "doce suaviza o ácido" },
];

/** Gostou? 4 = amei ... 1 = não é pra mim. */
export const FACES = [
  { value: 4, emoji: "😍", label: "Amei" },
  { value: 3, emoji: "🙂", label: "Gostei" },
  { value: 2, emoji: "😐", label: "Tanto faz" },
  { value: 1, emoji: "🙁", label: "Não é pra mim" },
] as const;
export const faceOf = (value?: number | null) => FACES.find((f) => f.value === value) ?? null;

export const HOWTO_GROUPS = [
  { key: "when" as const, title: "Quando?", options: [{ key: "manha", label: "Café da manhã", emoji: "🌅" }, { key: "almoco", label: "Depois do almoço", emoji: "🍽️" }, { key: "tarde", label: "Tarde", emoji: "☀️" }, { key: "visitas", label: "Com visitas", emoji: "👥" }] },
  { key: "how" as const, title: "Como?", options: [{ key: "puro", label: "Puro", emoji: "☕" }, { key: "leite", label: "Com leite", emoji: "🥛" }, { key: "acucar", label: "Com açúcar", emoji: "🍬" }, { key: "gelado", label: "Gelado", emoji: "🧊" }] },
  { key: "pairs" as const, title: "Combina com…", options: [{ key: "pao-de-queijo", label: "Pão de queijo", emoji: "🧀" }, { key: "bolo", label: "Bolo", emoji: "🍰" }, { key: "chocolate", label: "Chocolate", emoji: "🍫" }, { key: "fruta", label: "Fruta", emoji: "🍓" }, { key: "sozinho", label: "Sozinho", emoji: "✨" }] },
];
export const howtoLabel = (key: string) => HOWTO_GROUPS.flatMap((g) => g.options).find((o) => o.key === key);

/** Dica de preparo conforme o jeito escolhido. */
export const HOWTO_TIP: Record<string, string> = {
  puro: "Puro: 1 colher de sopa cheia (≈10 g) para 150 ml de água quase fervendo. Prove morno.",
  leite: "Com leite: passe o café um pouco mais forte (12 g para 150 ml) para o sabor não sumir no leite.",
  acucar: "Com açúcar: comece com metade do que você costuma colocar. Vai sentir mais o café.",
  gelado: "Gelado: passe com metade da água e complete com gelo na hora. Fica forte e refrescante.",
};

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
