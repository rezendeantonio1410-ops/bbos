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

export type StageKind = "slide" | "tastes" | "mixes" | "notes";

export type StageContent = {
  key: string;
  kind: StageKind;
  title: string;
  short: string;
  subtitle: string;
  /** Slide aprovado (1920×1080) mostrado inteiro no telão e no celular. */
  slide?: string;
  /** Quem conduz esta parte (aparece no roteiro do instrutor). */
  host?: string;
  /** O que é, em uma frase, para quem nunca provou café com atenção. */
  simple: string;
  steps: [string, string, string];
  fact: string;
  /** Exercício para repetir em casa, com coisas da cozinha (vai no guia do relatório). */
  practice: string;
  hostTip: string;
};

const NOTES_STEPS: [string, string, string] = ["Prove um café de cada vez, com água entre eles", "Marque o sabor, a acidez e o que fica no final", "Sem nota e sem certo ou errado: é o que você sentiu"];

/** Roteiro da aula. As chaves precisam bater com CLASS_STAGES em apps/api/src/cupping-class.ts. */
export const STAGES: StageContent[] = [
  {
    key: "brain", kind: "slide", short: "Como o cérebro monta o sabor", title: "Como o cérebro monta o sabor", subtitle: "Parte 1 · o sabor", slide: "/aula/cerebro.jpg", host: "José",
    simple: "Sabor é o gosto da língua somado ao cheiro que sobe pelo nariz. Quem junta tudo é o cérebro.",
    steps: ["Língua: 5 gostos", "Nariz: milhares de cheiros", "Cérebro: junta e dá nome"],
    fact: "Boa parte do que chamamos de sabor, na verdade, é cheiro. Por isso, gripado, tudo fica sem graça.",
    practice: "Tape o nariz e coma uma bala de fruta: quase não tem sabor. Solte o nariz: o sabor aparece.",
    hostTip: "Faça a turma tapar o nariz com um gole de água com açúcar e depois soltar. No telão, clique em cada quadro ou nome do cérebro para abrir os detalhes.",
  },
  {
    key: "tastes", kind: "tastes", short: "Os 5 gostos", title: "Prove os copinhos", subtitle: "Parte 2 · os 5 gostos",
    simple: "A língua sente só 5 gostos: doce, ácido, salgado, amargo e umami. Todo o resto do sabor vem do nariz.",
    steps: ["Prove um copinho de cada vez", "Tome um gole de água entre um e outro", "Marque cada copinho que provou"],
    fact: "A língua inteira sente os 5 gostos. Aquele “mapa da língua” dos livros antigos é um mito.",
    practice: "Monte os 4 copinhos em casa (açúcar, limão, sal e chá preto forte) e prove de olhos fechados. Peça para alguém trocar a ordem.",
    hostTip: "Um copinho por vez, com água entre eles. O umami a gente só explica: parmesão, tomate maduro, cogumelo.",
  },
  {
    key: "mixes", kind: "mixes", short: "Um gosto muda o outro", title: "Um gosto muda o outro", subtitle: "Parte 3 · modulação dos sabores",
    simple: "Os gostos conversam entre si: o sal diminui o amargo e realça o doce; o açúcar suaviza o ácido e disfarça o amargo.",
    steps: ["Faça os 3 experimentos com os sachês", "Prove e conte o que mudou", "Brinque com os cartões: o que acontece se...?"],
    fact: "Cozinheiros usam isso o tempo todo: pitada de sal no doce, açúcar no molho de tomate, limão na salada.",
    practice: "Prove um pedaço de melancia, depois outro com uma pitadinha de sal. Faça uma limonada sem açúcar e adoce aos poucos.",
    hostTip: "Faça os experimentos junto com a turma, um por vez. Depois revele os cartões no telão e pergunte quem já sabia.",
  },
  {
    key: "acids", kind: "slide", short: "Os ácidos do café", title: "Os ácidos do café", subtitle: "Parte 4 · acidez", slide: "/aula/acidos.jpg", host: "José",
    simple: "No café, o ácido aparece suave, como fruta, e dá água na boca. Cada ácido lembra uma fruta diferente.",
    steps: ["Cítrica: laranja", "Málica: maçã verde", "Tartárica, lática e fosfórica"],
    fact: "Acidez boa é brilho, não azedo. Cafés de torra mais clara guardam mais dessa acidez de fruta.",
    practice: "Prove, um depois do outro, suco de laranja, maçã verde, uva e iogurte. Cada um tem um tipo de acidez.",
    hostTip: "Compare com o copinho 2: o café tem um ácido bem mais suave e frutado. Clique em cada ácido no telão para descrever a sensação.",
  },
  {
    key: "history", kind: "slide", short: "A história do café", title: "A história do café", subtitle: "Parte 5 · história", slide: "/aula/historia.jpg", host: "José",
    simple: "Da Etiópia ao Norte do Paraná: como o café viajou o mundo até chegar à sua xícara.",
    steps: ["Origem na Etiópia", "Viagem pelo mundo", "Norte do Paraná, a nossa casa"],
    fact: "O Brasil produz cerca de um terço de todo o café do mundo.",
    practice: "Leia o pacote do seu café: de que região ele vem? Procure no mapa.",
    hostTip: "Conte em 3 minutos; a turma já está com os cafés na mesa. Clique num período ou num ponto do mapa para abrir os detalhes; o Norte do Paraná merece uma pausa.",
  },
  {
    key: "extraction", kind: "slide", short: "Passar café é extrair", title: "Passar café é extrair", subtitle: "Parte 6 · extração · com Maikon", slide: "/aula/extracao.jpg", host: "Maikon",
    simple: "A água quente tira do pó o sabor do café. Pouco tempo deixa ácido e fraco; tempo demais deixa amargo.",
    steps: ["Moagem certa", "10 g de pó para 150 ml", "Água de 90 a 96 °C, cerca de 3 min"],
    fact: "Primeiro saem os ácidos, depois os doces e por último os amargos. Por isso o ponto certo é o equilíbrio.",
    practice: "Passe o mesmo café com a água fervendo e com a água 30 segundos depois de ferver. Compare.",
    hostTip: "Maikon conduz. Mostre a escala da extração e apresente os métodos: V60, Chemex, prensa francesa e espresso. Clique em cada método para abrir vantagens e o passo a passo.",
  },
  {
    key: "drip", kind: "slide", short: "Preparando os drips", title: "Vamos passar os cafés", subtitle: "Parte 7 · preparo · com Maikon", slide: "/aula/drip.jpg", host: "Maikon",
    simple: "Dois cafés de cada vez: primeiro A e B, depois C e D.",
    steps: ["Abra o drip e encaixe na caneca", "Despeje a água em 3 vezes", "Espere escorrer e retire"],
    fact: "Água demais de uma vez transborda o drip e o café sai fraco.",
    practice: "Use o mesmo passo a passo com o seu coador em casa.",
    hostTip: "Maikon conduz. Prepare A e B junto com a turma; C e D vêm depois da 1ª rodada.",
  },
  {
    key: "notes1", kind: "notes", short: "Rodada 1: cafés A e B", title: "Prove e anote: cafés A e B", subtitle: "Parte 8 · rodada 1", host: "José",
    simple: "Agora é com você: prove e marque o sabor, a acidez e o que fica no final de cada café.",
    steps: NOTES_STEPS,
    fact: "Ninguém nasce provador: o cérebro aprende a dar nome aos sabores com repetição.",
    practice: "Prove dois cafés lado a lado em casa e anote uma diferença entre eles.",
    hostTip: "José retoma. Deixe a turma anotar em silêncio. Depois revele o que a turma sentiu.",
  },
  {
    key: "notes2", kind: "notes", short: "Rodada 2: cafés C e D", title: "Prove e anote: cafés C e D", subtitle: "Parte 9 · rodada 2", host: "José",
    simple: "Mesma coisa com os outros dois cafés. Compare com o que você sentiu na rodada 1.",
    steps: NOTES_STEPS,
    fact: "Comparar é o melhor jeito de aprender: um café ajuda a entender o outro.",
    practice: "Sirva dois cafés para alguém de casa e pergunte qual parece mais doce.",
    hostTip: "José conduz. Antes de encerrar, pergunte: qual café surpreendeu?",
  },
];

/** Cafés de cada rodada: a 1ª metade na rodada 1, o resto na rodada 2 (igual à API). */
export function roundCodes(key: string, codes: string[]) {
  const half = Math.ceil(codes.length / 2);
  return key === "notes1" ? codes.slice(0, half) : key === "notes2" ? codes.slice(half) : [];
}

/** Anotações de cada café no celular. */
export const NOTE_ACIDS: Descriptor[] = [
  ...ACID_TYPES.filter((a) => a.key !== "acetica").map((a) => ({ ...a, label: a.label.replace(/ \(.*\)$/, "") })),
  { key: "nao-senti", label: "Não senti" },
];
export const FINAL_NOTES: Descriptor[] = [
  { key: "doce", label: "Doce" }, { key: "limpo", label: "Limpo" }, { key: "longo", label: "Longo" },
  { key: "curto", label: "Curto" }, { key: "amargo", label: "Amargo" }, { key: "seco", label: "Seco" },
];
/**
 * Os 4 cafés da Signa servidos na aula, com o que está no rótulo de cada pacote.
 * O perfil usa só as notas da lista do celular que o rótulo confirma.
 */
export const SIGNA_CLASS_COFFEES: Array<{ name: string; notes: string; profile: Partial<Record<"flavor" | "acidity" | "aftertaste", string[]>> }> = [
  {
    name: "Clássico",
    notes: "Chocolate ao leite, castanhas e caramelo. Acidez delicada, corpo médio. Doçura 7 · Acidez 4 · Corpo 7 · Complexidade 4.",
    profile: { flavor: ["chocolate", "nozes", "caramelo"] },
  },
  {
    name: "Seleção Caramelo",
    notes: "Caramelo, doce de leite e baunilha. Acidez redonda, corpo cremoso. Doçura 8 · Acidez 4 · Corpo 8 · Complexidade 6.",
    profile: { flavor: ["caramelo"] },
  },
  {
    name: "Seleção Frutado",
    notes: "Maçã vermelha, pera e ameixa. Acidez suculenta, corpo macio. Doçura 7 · Acidez 7 · Corpo 6 · Complexidade 7.",
    profile: { flavor: ["frutas-vermelhas"], acidity: ["malica"] },
  },
  {
    name: "Reserva",
    notes: "Manga, mel e frutas vermelhas. Acidez estruturada, corpo aveludado. Doçura 8 · Acidez 8 · Corpo 7 · Complexidade 9.",
    profile: { flavor: ["frutas-amarelas", "mel", "frutas-vermelhas"] },
  },
];

export const NOTE_GROUPS = [
  { key: "flavor" as const, title: "Sabor", hint: "escolha quantos quiser", notes: AROMA_NOTES, color: "#d9902f" },
  { key: "acidity" as const, title: "Acidez", hint: "lembra de qual fruta?", notes: NOTE_ACIDS, color: "#e9b949" },
  { key: "aftertaste" as const, title: "Final", hint: "o que fica depois de engolir", notes: FINAL_NOTES, color: "#1d2d3e" },
];

/** Roda dos sabores: famílias no anel de dentro, sabores no de fora (sentido horário a partir do topo). */
export const WHEEL = [
  { family: "Doce", color: "#d9902f", notes: ["caramelo", "mel", "chocolate"] },
  { family: "Tostado", color: "#8a5a3b", notes: ["nozes", "tostado"] },
  { family: "Frutado", color: "#c9443a", notes: ["frutas-vermelhas", "citrico", "frutas-amarelas"] },
  { family: "Floral", color: "#9b6fb0", notes: ["floral", "cha"] },
  { family: "Especiarias", color: "#b07a4f", notes: ["especiarias"] },
  { family: "Outros", color: "#8a9a7a", notes: ["fermentado", "vegetal"] },
];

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

const ALL_NOTES = [...AROMA_NOTES, ...NOTE_ACIDS, ...ACID_TYPES, ...FINAL_NOTES, ...SWEET_NOTES, ...BODY_TEXTURES];
export const noteOf = (key: string) => ALL_NOTES.find((n) => n.key === key) ?? { key, label: (key.charAt(0).toUpperCase() + key.slice(1)).replace(/-/g, " ") };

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
