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
  { key: "citrica", label: "Cítrica", image: `${S}/flavor/generated/laranja.webp`, hint: "Viva e refrescante, como limão e laranja." },
  { key: "malica", label: "Málica", image: `${S}/flavor/generated/maca-verde.webp`, hint: "Suculenta e crocante, como maçã verde e pera." },
  { key: "tartarica", label: "Tartárica", image: `${S}/flavor/generated/uva.webp`, hint: "Vinosa, como uva e vinho; seca um pouco a boca." },
  { key: "latica", label: "Lática", image: `${S}/aroma/descriptors/fermentado/iogurte-natural.webp`, hint: "Suave e cremosa, como iogurte." },
  { key: "fosforica", label: "Fosfórica", icon: "bubbles", hint: "Brilhante e “faiscante” na língua, lembra refrigerante." },
  { key: "acetica", label: "Acética", icon: "sharp", hint: "Pungente, como vinagre. Em excesso é defeito." },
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
  { key: "sedoso", label: "Sedoso", icon: "wave" },
  { key: "cremoso", label: "Cremoso", icon: "drop" },
  { key: "aveludado", label: "Aveludado", icon: "drop" },
  { key: "xaroposo", label: "Xaroposo", icon: "drop" },
  { key: "aspero", label: "Áspero / seco", icon: "sharp" },
];

export type StageContent = {
  key: string;
  title: string;
  short: string;
  subtitle: string;
  image?: string;
  steps: [string, string, string];
  scale: [string, string];
  notesTitle: string;
  notes: Descriptor[];
  fact: string;
  hostTip: string;
};

export const STAGES: StageContent[] = [
  {
    key: "fragrance", short: "Fragrância", title: "Cheire antes da água", subtitle: "Fragrância · café moído seco", image: `${S}/aroma/stages/fragrancia-seca.webp`,
    steps: ["Tampe o copo e agite o pó", "3 inspirações curtas, perto da borda", "Compare A, B, C e D"],
    scale: ["fraca", "intensa"], notesTitle: "O que lembra?", notes: AROMA_NOTES,
    fact: "Boa parte do que chamamos de sabor, na verdade, é cheiro.",
    hostTip: "Aqui não existe certo ou errado: só intensidade e memória.",
  },
  {
    key: "aroma", short: "Aroma", title: "Agora com água quente", subtitle: "Aroma · café molhado", image: `${S}/aroma/stages/aroma-crosta.webp`,
    steps: ["Despeje a água e espere ~4 minutos", "Quebre a crosta com a colher", "Cheire o vapor logo que quebrar"],
    scale: ["fraco", "intenso"], notesTitle: "O que apareceu agora?", notes: AROMA_NOTES,
    fact: "A água quente libera aromas que não aparecem no pó seco.",
    hostTip: "Peça para comparar com a fragrância: o que mudou?",
  },
  {
    key: "flavor", short: "Sabor", title: "Prove com um gole aspirado", subtitle: "Sabor · boca + nariz",
    steps: ["Espere esfriar um pouco", "Sorva rápido, espalhando pela boca", "Respire pelo nariz depois do gole"],
    scale: ["fraco", "intenso"], notesTitle: "Que sabores você sentiu?", notes: AROMA_NOTES,
    fact: "Sorver forte espalha o café e leva o aroma até o nariz por dentro da boca.",
    hostTip: "Lembre: sabor = gosto na língua + aroma pelo nariz.",
  },
  {
    key: "acidity", short: "Acidez", title: "Que acidez é essa?", subtitle: "Acidez · brilho e tipo",
    steps: ["Sinta a lateral da língua", "Perceba se dá água na boca", "Escolha o tipo que mais lembra"],
    scale: ["baixa", "alta"], notesTitle: "Tipo de acidez", notes: ACID_TYPES,
    fact: "Acidez boa é brilho, não azedo. Torras mais claras preservam mais ácidos do grão.",
    hostTip: "Mostre os 6 tipos com exemplos: limão, maçã verde, uva, iogurte, refrigerante, vinagre.",
  },
  {
    key: "sweetness", short: "Doçura", title: "Onde está o doce?", subtitle: "Doçura · sem açúcar",
    steps: ["Prove de novo, com calma", "Sinta a ponta da língua", "Pense em que doce lembra"],
    scale: ["pouca", "muita"], notesTitle: "Lembra qual doce?", notes: SWEET_NOTES,
    fact: "O café não tem açúcar adicionado: a doçura vem dos açúcares do grão que caramelizam na torra.",
    hostTip: "Doçura costuma aparecer mais quando o café esfria um pouco.",
  },
  {
    key: "body", short: "Corpo", title: "Sinta o peso na boca", subtitle: "Corpo · textura",
    steps: ["Segure o café na boca por 2 segundos", "Passe a língua no céu da boca", "Compare: água, leite, creme?"],
    scale: ["leve", "encorpado"], notesTitle: "Que textura?", notes: BODY_TEXTURES,
    fact: "Corpo é tato, não gosto: óleos e partículas finas dão a sensação de peso.",
    hostTip: "Use a comparação água → leite desnatado → leite integral → creme.",
  },
  {
    key: "aftertaste", short: "Finalização", title: "O que fica depois", subtitle: "Finalização · retrogosto",
    steps: ["Engula ou cuspa", "Respire pelo nariz", "Conte quantos segundos o sabor dura"],
    scale: ["curta", "longa"], notesTitle: "O que ficou?", notes: AROMA_NOTES,
    fact: "Uma finalização longa e agradável é uma das marcas de um café de qualidade.",
    hostTip: "Peça para contarem os segundos em voz alta (ou no chat).",
  },
  {
    key: "favorite", short: "Preferido", title: "Qual você levaria para casa?", subtitle: "Preferência · ranking",
    steps: ["Prove os 4 mais uma vez", "Toque do favorito ao menos preferido", "Sem pensar demais"],
    scale: ["", ""], notesTitle: "", notes: [],
    fact: "Gosto pessoal e qualidade técnica são coisas diferentes, e as duas importam.",
    hostTip: "Antes de revelar, pergunte: alguém mudou de ideia durante a aula?",
  },
];

export const FAMILY_LABEL: Record<string, string> = {
  frutas: "frutas", flores: "flores", chocolate: "chocolate e nozes", doces: "doces", especiarias: "especiarias", fermentados: "fermentados",
};

const ALL_NOTES = [...AROMA_NOTES, ...ACID_TYPES, ...SWEET_NOTES, ...BODY_TEXTURES];
export const noteOf = (key: string) => ALL_NOTES.find((n) => n.key === key) ?? { key, label: key };
