/**
 * Arte da Entrega Bispo: uma única linha fina que conta o caminho do café. Sai do grão
 * torrado na Bispo, dá uma volta no ar (a pressa), atravessa Londrina (prédios, a torre
 * da Catedral, as ondas do Lago Igapó), corre pela rua e termina na porta do cliente,
 * marcada em cobre com um coração. Inspirada nas embalagens de cafés especiais que usam
 * desenho em linha contínua para mostrar a jornada "do grão à xícara".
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
  "L 212 31",
  // A casa do cliente.
  "L 212 19 L 221.5 11 L 231 19 L 231 31 L 255 31",
].join(" ");

export const DELIVERY_ART: ArtShape[] = [
  // Riscos de velocidade sobre a rua.
  { d: "M 172 24 L 192 24", stroke: SOFT, width: 0.8 },
  { d: "M 178 27.5 L 204 27.5", stroke: SOFT, width: 0.8 },
  { d: "M 168 20.5 L 184 20.5", stroke: SOFT, width: 0.8 },
  // Cruz no alto da torre.
  { d: "M 92 0 L 92 2.5 M 91 1 L 93 1", stroke: INK, width: 0.6 },
  { d: JOURNEY, stroke: INK, width: 0.9 },
  // Grão torrado no começo do caminho.
  { d: "M 9.5 18.5 C 13.6 17.3 16.6 20.6 15.9 24.2 C 15.3 27.4 12.3 29.2 9.6 28.7 C 6.4 28.1 4.9 25.1 5.5 22.3 C 5.9 20.3 7.4 19.1 9.5 18.5 Z", fill: COPPER },
  { d: "M 9.6 19.6 C 12.2 21.4 8.4 24.3 11.2 26.4 C 11.9 26.9 11.7 27.6 11.3 28.1", stroke: PAPER, width: 0.7 },
  // Porta da casa, em cobre, e o coração em cima.
  { d: "M 219 31 L 219 23.2 C 219 22 219.9 21.2 221.5 21.2 C 223.1 21.2 224 22 224 23.2 L 224 31 Z", fill: COPPER },
  { d: "M 218.6 4.8 C 218.6 3.2 220.9 2.8 221.5 4.4 C 222.1 2.8 224.4 3.2 224.4 4.8 C 224.4 6.4 221.9 7.6 221.5 8.6 C 221.1 7.6 218.6 6.4 218.6 4.8 Z", fill: COPPER },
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
