import { storefrontCommerce } from "./storefront-catalog";
import type { ProductStory } from "./ProductDetails";

export const geishaProduct = {
  ...storefrontCommerce("geisha"),
  name: "Geisha",
  line: "RAROS",
  notes: "Fazenda Santa Mônica · Ibiraci, MG · Edição especial",
  tone: "#8E2721",
  image: null,
  tag: "edição especial",
  story: {
    promise: "Do Panamá a Ibiraci. De Ibiraci a Londrina. Uma trajetória que continua na sua xícara.",
    description: "Em 2022, este Geisha saiu da Finca Esmeralda, no Panamá, e chegou à Fazenda Santa Mônica, em Ibiraci, Minas Gerais. Em dezembro de 2026, chegou a Londrina e à Bispo como uma raridade da linha Raros. Torra desenvolvida em nossa unidade em Londrina, com cuidado para preservar as melhores características deste café.",
    founderNote: "Uma edição especial da linha Raros, com uma história que atravessa fronteiras.",
    bestFor: "conhecer a trajetória desta edição especial",
    brew: "em grãos, para moer no momento do preparo",
    sensory: [],
  } satisfies ProductStory,
};
