/**
 * Emblema da Entrega Bispo: um grão de café com asas de mensageiro, em traço fino,
 * no centro de um selo redondo (o texto em volta é escrito pelo PDF). As asas são a
 * alusão à entrega rápida, no tom das casas tradicionais que usam selos e brasões.
 * Coordenadas de SVG (viewBox 0 0 100 100, y para baixo), só com M, L, C e Z
 * absolutos, para virar PDF vetorial sem biblioteca e também poder ser visto como SVG.
 */
export type ArtShape = {
  d?: string;
  circle?: [number, number, number];
  fill?: string;
  stroke?: string;
  width?: number;
};

export const ART_VIEWBOX = { width: 100, height: 100 };

const INK = "#0E191D";
const COPPER = "#A8662B";
const PAPER = "#FFFFFF";

/** Asa esquerda (contorno com três penas e os vincos); a direita é o espelho. */
const LEFT_FEATHERS = [
  "M 41 45 C 33 37 24 33 12 33 C 15 37 18 39.5 21.5 41 C 18 42 16 43 15 44.5 C 19 46 22 47.5 25.5 48.5 C 23 49.5 21.5 50.5 20.5 52 C 24 53 27 54 30.5 54.5 C 29 55.5 27.5 56.5 27 58 C 31 58.5 36 58 40.5 56",
  "M 21.5 41 C 28 43 33 45.5 39 49",
  "M 25.5 48.5 C 30 50 34 51.5 39.5 53",
];

const mirror = (d: string) =>
  d.replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (_, x: string, y: string) => `${(100 - Number(x)).toFixed(2)} ${y}`);

export const DELIVERY_ART: ArtShape[] = [
  ...LEFT_FEATHERS.map((d, i) => ({ d, stroke: INK, width: i ? 0.9 : 1.4 })),
  ...LEFT_FEATHERS.map((d, i) => ({ d: mirror(d), stroke: INK, width: i ? 0.9 : 1.4 })),
  // Grão de café.
  { d: "M 50 36 C 57.5 36 60.5 43.5 60.5 50.5 C 60.5 57.5 57 64 50 64 C 43 64 39.5 57.5 39.5 50.5 C 39.5 43.5 42.5 36 50 36 Z", fill: COPPER },
  { d: "M 49 38.5 C 53.5 43 46 49 50.5 53.5 C 53 56 51.5 59.5 50 61.5", stroke: PAPER, width: 1.5 },
];

/** Gera o SVG do emblema (para conferência visual). */
export function deliveryArtSvg() {
  const body = DELIVERY_ART.map((shape) => {
    const paint = `fill="${shape.fill ?? "none"}" stroke="${shape.stroke ?? "none"}" stroke-width="${shape.width ?? 0}" stroke-linecap="round" stroke-linejoin="round"`;
    if (shape.circle) return `<circle cx="${shape.circle[0]}" cy="${shape.circle[1]}" r="${shape.circle[2]}" ${paint}/>`;
    return `<path d="${shape.d}" ${paint}/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ART_VIEWBOX.width} ${ART_VIEWBOX.height}">${body}</svg>`;
}
