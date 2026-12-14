/**
 * Arte da Entrega Bispo: uma única linha fina que conta o caminho do café. Sai do grão
 * torrado na Bispo, dá uma volta no ar (a pressa), atravessa Londrina (prédios, a torre
 * da Catedral, as ondas do Lago Igapó); na rua, o pacote da Bispo passa voando com o
 * rastro de velocidade e chega à casa do cliente, de porta cobre e coração na chaminé.
 * Inspirada nas embalagens de cafés especiais que usam desenho em linha contínua para mostrar a jornada "do grão à xícara".
 * Coordenadas de SVG (y para baixo), só com M, L, C e Z absolutos, para virar PDF
 * vetorial sem biblioteca e também poder ser vista como SVG.
 */
export type ArtShape = {
  d?: string;
  circle?: [number, number, number];
  fill?: string;
  stroke?: string;
  width?: number;
};

export const ART_VIEWBOX = { width: 255, height: 36 };

const INK = "#0E191D";
const COPPER = "#A8662B";
const SOFT = "#C9BBAE";
const PAPER = "#FFFFFF";

/** O caminho inteiro, num traço só. */
const JOURNEY = [
  "M 0 31 L 22 31",
  // Volta no ar: a pressa de quem acabou de torrar.
  "C 32 31 37 25 35 19.5 C 33 14.5 25.5 15.5 26.5 20.5 C 27.5 26 35 29.5 46 31",
  "L 60 31",
  // Prédios do centro.
  "L 60 21 L 67 21 L 67 31 L 69 31 L 69 15 L 77 15 L 77 31 L 81 31",
  // Catedral de Londrina: nave baixa e a torre pontiaguda.
  "L 81 24 C 84 22 87 21.5 89 21.5 L 92 2.5 L 95 21.5 C 97 21.5 100 22 103 24 L 103 31",
  "L 107 31 L 107 18 L 113 18 L 113 31 L 116 31 L 116 25 L 122 25 L 122 31",
  // Lago Igapó.
  "L 128 31 C 131 28.5 134 28.5 137 31 C 140 33.5 143 33.5 146 31 C 149 28.5 152 28.5 155 31 C 158 33.5 161 33.5 164 31",
  // A rua, reta e rápida.
  "L 210 31",
  // A casa do cliente: paredes e telhado com beiral.
  "L 210 19.5 L 207 19.5 L 222 7.5 L 237 19.5 L 234 19.5 L 234 31 L 255 31",
].join(" ");

export const DELIVERY_ART: ArtShape[] = [
  // Cruz no alto da torre.
  { d: "M 92 0 L 92 2.5 M 91 1 L 93 1", stroke: INK, width: 0.6 },
  { d: JOURNEY, stroke: INK, width: 0.9 },
  // Grão torrado no começo do caminho.
  { d: "M 9.5 18.5 C 13.6 17.3 16.6 20.6 15.9 24.2 C 15.3 27.4 12.3 29.2 9.6 28.7 C 6.4 28.1 4.9 25.1 5.5 22.3 C 5.9 20.3 7.4 19.1 9.5 18.5 Z", fill: COPPER },
  { d: "M 9.6 19.6 C 12.2 21.4 8.4 24.3 11.2 26.4 C 11.9 26.9 11.7 27.6 11.3 28.1", stroke: PAPER, width: 0.7 },

  // Entrega rápida: o pacote da Bispo "voando" baixo pela rua, inclinado para frente,
  // com o rastro de velocidade saindo de trás e poeirinha no chão.
  { d: "M 166 20.5 L 184.5 20.5", stroke: INK, width: 0.7 },
  { d: "M 158 24 L 183.5 24", stroke: INK, width: 0.7 },
  { d: "M 170 27.5 L 182.5 27.5", stroke: INK, width: 0.7 },
  { d: "M 150 24 L 154 24", stroke: SOFT, width: 0.7 },
  { d: "M 160 20.5 L 162.5 20.5", stroke: SOFT, width: 0.7 },
  { d: "M 179 31 C 179 29.2 181.2 28.8 182 30 C 182.6 28.6 185 29 185 31", stroke: SOFT, width: 0.6 },
  { d: "M 186.5 29.5 L 199.5 29.5 L 202.5 17.5 L 189.5 17.5 Z", fill: PAPER, stroke: INK, width: 0.9 },
  { d: "M 193 29.5 L 196 17.5", stroke: COPPER, width: 1.3 },
  { d: "M 195.9 17.4 C 194 15 191.8 15.6 192.6 17.4 M 196 17.4 C 197.4 14.8 199.8 15.4 198.8 17.4", stroke: COPPER, width: 0.8 },

  // Detalhes da casa: chaminé, janela, porta em cobre com maçaneta e degrau.
  { d: "M 228.3 12.2 L 228.3 7.8 L 231.8 7.8 L 231.8 15", stroke: INK, width: 0.9 },
  { d: "M 213.5 21 L 219 21 L 219 26 L 213.5 26 Z M 216.25 21 L 216.25 26 M 213.5 23.5 L 219 23.5", stroke: INK, width: 0.7 },
  { d: "M 223.5 31 L 223.5 23.5 C 223.5 21.8 224.8 20.8 226.5 20.8 C 228.2 20.8 229.5 21.8 229.5 23.5 L 229.5 31 Z", fill: COPPER },
  { circle: [228.2, 26.6, 0.45], fill: PAPER },
  { d: "M 222.5 31.9 L 230.5 31.9", stroke: INK, width: 0.7 },
  // Da chaminé sobe um fio que vira coração: chegou, e com carinho.
  { d: "M 230 7 C 228.6 5.6 231.2 4.6 229.8 3.2", stroke: COPPER, width: 0.6 },
  { d: "M 232.2 2.3 C 232.2 1.2 233.8 0.9 234.2 2 C 234.6 0.9 236.2 1.2 236.2 2.3 C 236.2 3.4 234.5 4.2 234.2 4.9 C 233.9 4.2 232.2 3.4 232.2 2.3 Z", fill: COPPER },
];

/** Gera o SVG da arte (para conferência visual). */
export function deliveryArtSvg() {
  const body = DELIVERY_ART.map((shape) => {
    const paint = `fill="${shape.fill ?? "none"}" stroke="${shape.stroke ?? "none"}" stroke-width="${shape.width ?? 0}" stroke-linecap="round" stroke-linejoin="round"`;
    if (shape.circle) return `<circle cx="${shape.circle[0]}" cy="${shape.circle[1]}" r="${shape.circle[2]}" ${paint}/>`;
    return `<path d="${shape.d}" ${paint}/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ART_VIEWBOX.width} ${ART_VIEWBOX.height}">${body}</svg>`;
}
