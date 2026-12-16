import type { ProductStory } from "./ProductDetails";
import { realProductImages } from "./real-product-images";
import { storefrontCommerce } from "./storefront-catalog";

/**
 * Geisha · Fazenda Santa Mônica: lote de poucos quilos da linha Raros.
 * A história é contada em sete paradas, da floresta etíope até Londrina.
 */
export const geishaProduct = {
  name: "Geisha",
  line: "RAROS",
  notes: "Floral · Jasmim · Frutas vermelhas · Corpo sedoso",
  ...storefrontCommerce("geisha"),
  tone: "#2F4A3A",
  image: realProductImages.Geisha ?? null,
  tag: "edição limitada",
  story: {
    promise:
      "Nasceu numa floresta da Etiópia, virou o café mais desejado do mundo no Panamá e criou raízes em Minas Gerais. Poucos quilos chegaram à Bispo.",
    description:
      "Geisha da Fazenda Santa Mônica, em Ibiraci (MG), a cerca de 1.200 metros, de sementes da linhagem da Finca La Esmeralda, no Panamá, semeadas no Brasil em 2022. Torra clara, para preservar as flores e o açúcar natural do grão.",
    founderNote:
      "Recebemos este lote em 4 de dezembro de 2026 e o tratamos como visita ilustre: torra clara e cada pacote fechado à mão.",
    bestFor: "degustar sem pressa, presentear e celebrar ocasiões especiais",
    brew: "coado (V60, Kalita ou Chemex), com água a cerca de 92 °C",
    sensoryDescription:
      "Floral do primeiro ao último gole: o jasmim abre a xícara, acompanha as frutas vermelhas e permanece no final. Corpo sedoso, leve e elegante.",
    sensory: [
      { label: "Floral", value: 95 },
      { label: "Frutas vermelhas", value: 80 },
      { label: "Corpo sedoso", value: 65 },
      { label: "Persistência", value: 90 },
    ],
  } satisfies ProductStory,
};

export const geishaFacts = [
  { label: "Fazenda", value: "Santa Mônica" },
  { label: "Origem", value: "Ibiraci, MG" },
  { label: "Altitude", value: "≈ 1.200 m" },
];

export type GeishaStop = {
  place: string;
  title: string;
  paragraphs: string[];
  steps?: string[];
  quote?: string;
  note?: string;
};

export const geishaStops: GeishaStop[] = [
  {
    place: "Etiópia · anos 1930",
    title: "Era uma vez uma floresta",
    paragraphs: [
      "Era uma vez, no sudoeste da Etiópia, uma floresta úmida e cheia de névoa chamada Gori Gesha. Ali, à sombra de árvores gigantes, cresciam cafeeiros selvagens que ninguém tinha plantado — já estavam lá antes de qualquer fazenda.",
      "Um deles era diferente: mais alto, mais esguio, com folhas compridas e frutos alongados, como quem se estica para alcançar a luz. Não tinha pressa e dava poucos frutos. Mas cada um guardava um perfume escondido.",
      "Nos anos 1930, viajantes estrangeiros levaram algumas sementes e batizaram a planta com o nome do lugar: Gesha. Do outro lado do oceano, ganhou uma letra a mais e virou Geisha.",
    ],
    note: "Apesar do nome, o Geisha não tem nada a ver com o Japão. É etíope de nascença.",
  },
  {
    place: "Costa Rica e Panamá · 1953 a 1960",
    title: "A longa espera",
    paragraphs: [
      "A sementinha começou a viajar. Passou por estações de pesquisa na África e, em 1953, chegou a um centro de estudos na Costa Rica. Os cientistas plantaram, observaram, anotaram — e concluíram: “produz pouco, os galhos são frágeis, não serve para fazenda grande”.",
      "Nos anos 1960, algumas mudas foram levadas para o Panamá, porque se dizia que a planta resistia bem à ferrugem dos cafezais. Plantaram o Geisha no meio dos outros cafés… e ele ficou ali, quieto, por quase 40 anos. Ninguém sabia o tesouro que estava misturado no saco.",
    ],
  },
  {
    place: "Boquete, Panamá",
    title: "O dia em que alguém provou sozinho",
    paragraphs: [
      "Em Boquete, cidadezinha de montanha aos pés do vulcão Barú, as manhãs são frias, as tardes têm neblina e os ventos vêm de dois oceanos. Ali fica a Hacienda La Esmeralda, da família Peterson.",
      "Um dia eles se perguntaram: “e se a gente provar aqueles pés altos e esquisitos separados dos outros?” Separaram, torraram, prepararam. Quando provaram, a sala ficou em silêncio.",
    ],
    quote:
      "Jasmim, bergamota, mel, pêssego, chá-preto. Leve como um chá, perfumado como um jardim.",
  },
  {
    place: "Best of Panama · 2004",
    title: "O concurso que mudou tudo",
    paragraphs: [
      "Em 2004, os Peterson levaram esse café ao concurso Best of Panama. Os jurados provaram, olharam uns para os outros e provaram de novo.",
      "No leilão, o lote foi vendido por US$ 21 a libra — um recorde mundial na época. Naquele dia, a planta esquecida virou estrela, e compradores do mundo inteiro começaram a subir as montanhas do Panamá atrás do Geisha.",
    ],
  },
  {
    place: "Hacienda La Esmeralda · 2025",
    title: "O café mais premiado do mundo",
    paragraphs: [
      "Desde então, a La Esmeralda virou uma lenda viva. Todos os anos seus lotes disputam — e quase sempre vencem — os primeiros lugares.",
      "Em 2025 veio o ponto mais alto da história: um Geisha da fazenda recebeu 98 pontos, a maior nota já dada no concurso, e foi vendido por mais de US$ 30 mil o quilo — mais de 600 vezes o recorde de 2004.",
    ],
    note: "Uma única xícara desse lote custaria mais do que um jantar em restaurante estrelado.",
  },
  {
    place: "Fazenda Santa Mônica · Ibiraci, MG · 2022",
    title: "A semente que aprendeu a falar mineirês",
    paragraphs: [
      "Em 2022, a história ganhou um capítulo brasileiro. Sementes dessa linhagem saíram da Finca La Esmeralda, no Panamá, e chegaram ao Brasil pelas mãos de Jean Faleiros. O destino: a Fazenda Santa Mônica, do Grupo Eldorado, na Alta Mogiana, a cerca de 1.200 metros de altitude, onde as noites são frescas e o café amadurece devagar.",
      "Não vieram mudas prontas. Vieram sementes. E semente pede paciência:",
    ],
    steps: [
      "germinar, uma a uma;",
      "crescer no viveiro até virar muda forte;",
      "ir para a terra e aprender um clima, um solo e um sol diferentes do Panamá;",
      "esperar alguns anos pela primeira florada branca e pelos primeiros frutos vermelhos.",
    ],
  },
  {
    place: "Londrina · 4 de dezembro de 2026",
    title: "Poucos quilos, uma cidade",
    paragraphs: [
      "No dia 4 de dezembro de 2026, um lote de apenas alguns quilos desse Geisha desceu de Minas e chegou a Londrina, na Bispo Coffees.",
      "Na nossa torrefação, ele foi tratado como visita ilustre: torra clara e cuidadosa, para não apagar as flores nem o açúcar natural do grão. Cada pacote foi fechado à mão.",
      "Na xícara, o perfume da floresta continua lá: floral, com jasmim do começo ao fim, frutas vermelhas e um corpo sedoso que desliza devagar.",
      "A sementinha que nasceu numa floresta da Etiópia, ficou esquecida na Costa Rica, virou estrela no Panamá e criou raízes em Minas Gerais agora termina a viagem na sua cozinha.",
    ],
    note: "Quando acabar, acabou. Este lote só volta na próxima safra — e talvez nunca volte igual.",
  },
];

export const geishaRoute = [
  { place: "Etiópia", when: "anos 1930" },
  { place: "Costa Rica", when: "1953" },
  { place: "Panamá", when: "2004 · 2025" },
  { place: "Santa Mônica, MG", when: "2022" },
  { place: "Londrina", when: "4 dez 2026" },
];
