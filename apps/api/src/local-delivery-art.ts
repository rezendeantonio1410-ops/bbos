/**
 * Ilustração da Entrega Bispo: entregador numa scooter clássica, cachecol ao vento,
 * baú com café fumegando e grãos de café voando no rastro. Desenhada em coordenadas
 * de SVG (viewBox 0 0 240 100, y para baixo), só com M, L, C e Z absolutos, para
 * virar PDF vetorial sem biblioteca e também poder ser vista como SVG.
 */
export type ArtShape = {
  d?: string;
  circle?: [number, number, number];
  fill?: string;
  stroke?: string;
  width?: number;
};

export const ART_VIEWBOX = { width: 240, height: 100 };

const INK = "#0E191D";
const COPPER = "#B5651D";
const SOFT = "#C9BBAE";
const PAPER = "#FFFFFF";

const bean = (x: number, y: number, angle: number, size = 1): ArtShape[] => {
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const p = (px: number, py: number) => `${(x + (px * cos - py * sin) * size).toFixed(2)} ${(y + (px * sin + py * cos) * size).toFixed(2)}`;
  return [
    { d: `M ${p(0, -4)} C ${p(3.2, -4)} ${p(3.2, 4)} ${p(0, 4)} C ${p(-3.2, 4)} ${p(-3.2, -4)} ${p(0, -4)} Z`, fill: COPPER },
    { d: `M ${p(0, -3.2)} C ${p(1.2, -1.2)} ${p(-1.2, 1.2)} ${p(0, 3.2)}`, stroke: PAPER, width: 0.8 },
  ];
};

export const DELIVERY_ART: ArtShape[] = [
  // Chão e rastro.
  { d: "M 52 99.5 L 222 99.5", stroke: SOFT, width: 1 },
  { d: "M 30 99.5 L 44 99.5", stroke: SOFT, width: 1 },
  { d: "M 14 99.5 L 22 99.5", stroke: SOFT, width: 1 },
  // Linhas de vento.
  { d: "M 6 44 C 18 42 28 42 40 44", stroke: SOFT, width: 1.2 },
  { d: "M 14 60 C 24 58.5 32 58.5 42 60", stroke: SOFT, width: 1.2 },
  { d: "M 0 76 C 14 74 26 74 40 76", stroke: SOFT, width: 1.2 },
  // Grãos de café voando no rastro.
  ...bean(26, 51, -35, 1),
  ...bean(12, 67, 20, 0.85),
  ...bean(32, 85, -10, 0.75),

  // Roda traseira e dianteira (pneu cheio, aro branco).
  { circle: [70, 87, 12.5], fill: INK },
  { circle: [70, 87, 6.8], fill: PAPER },
  { circle: [70, 87, 2.6], fill: INK },
  { circle: [180, 87, 12.5], fill: INK },
  { circle: [180, 87, 6.8], fill: PAPER },
  { circle: [180, 87, 2.6], fill: INK },

  // Garfo dianteiro.
  { d: "M 168 46 L 180 87", stroke: INK, width: 2.4 },

  // Bagageiro e baú da Bispo.
  { d: "M 52 57 L 84 57", stroke: INK, width: 2 },
  { d: "M 56 57 L 60 64", stroke: INK, width: 1.6 },
  { d: "M 46 31 C 46 27.5 48 26 51.5 26 L 82.5 26 C 86 26 88 27.5 88 31 L 88 51 C 88 54.5 86 56 82.5 56 L 51.5 56 C 48 56 46 54.5 46 51 Z", fill: PAPER, stroke: INK, width: 2.2 },
  { d: "M 46 33 L 88 33", stroke: INK, width: 1 },
  // Xícara no baú.
  { d: "M 58 38 L 72 38 L 71 47 C 70.6 49.2 69.4 50 67.5 50 L 62.5 50 C 60.6 50 59.4 49.2 59 47 Z", fill: COPPER },
  { d: "M 71.6 40.5 C 76.5 40 76.5 46 71 45.6", stroke: COPPER, width: 1.6 },
  { d: "M 56 51.8 L 74 51.8", stroke: COPPER, width: 1.4 },
  // Vapor em espiral saindo do baú.
  { d: "M 62 22 C 58 18 66 15 62 10 C 59 6.5 63 4 64 3", stroke: COPPER, width: 1.4 },
  { d: "M 69 22 C 65 18 73 15 69 11", stroke: COPPER, width: 1.4 },
  // Um coraçãozinho no vapor: café feito com carinho.
  { d: "M 76 9.2 C 76 7.4 78.6 7 79 8.8 C 79.4 7 82 7.4 82 9.2 C 82 11 79 12.6 79 13.6 C 79 12.6 76 11 76 9.2 Z", fill: COPPER },

  // Carenagem traseira arredondada (cobre o topo da roda).
  { d: "M 46 83 C 44 68 56 58.5 78 58 C 100 57.5 116 64 124 80 L 126 84 L 92 84 C 90 75.5 84 71 76 71 C 66 71 60 76 58 83 Z", fill: PAPER, stroke: INK, width: 2.2 },
  // Friso da carenagem.
  { d: "M 92 64 C 104 64 112 70 116 77", stroke: INK, width: 1 },
  // Assoalho.
  { d: "M 124 80.5 L 156 80.5 L 158 84 L 126 84", fill: PAPER, stroke: INK, width: 2 },
  // Escudo frontal.
  { d: "M 152 84 C 162 80 166 64 165 44 L 171.5 43 C 174 64 170 80 160 88 Z", fill: PAPER, stroke: INK, width: 2.2 },
  // Para-lama dianteiro.
  { d: "M 164 85 C 166 71 194 70 197 84 L 192.5 84.5 C 189 76.5 172 76.5 169.5 86 Z", fill: PAPER, stroke: INK, width: 2 },
  // Guidão, farol e retrovisor.
  { d: "M 156 40 C 162 35.5 176 35 184 39.5 L 184 44 C 176 41 166 41 160 43.5 Z", fill: PAPER, stroke: INK, width: 2 },
  { circle: [186, 41.5, 4.2], fill: PAPER, stroke: INK, width: 1.8 },
  { circle: [186, 41.5, 1.6], fill: COPPER },
  { d: "M 168 36.5 L 165 27", stroke: INK, width: 1.4 },
  { circle: [164.5, 25.5, 2.6], fill: PAPER, stroke: INK, width: 1.4 },

  // Banco.
  { d: "M 82 58 C 84 51 112 50.5 116 57.5 Z", fill: INK },

  // Entregador: perna (calça) e sapato.
  { d: "M 98 54 C 110 50 124 48 134 50 C 137 51 138 53 137.5 56 L 140 78 L 133 78.5 L 129 58.5 C 120 58.5 108 60.5 100 61 Z", fill: INK },
  { d: "M 131 78 C 132 75 140 75 146 77 C 148 77.6 149 79 148.5 80.5 L 131 80.5 Z", fill: INK },
  // Jaqueta (tronco inclinado para frente).
  { d: "M 94 56 C 92 44 98 31 108 23.5 C 112 21 118 21.5 121 25 C 124 29 122 34 120 38 C 116 45 113 50 112 57 Z", fill: INK },
  // Braço até o guidão e luva.
  { d: "M 114 29 C 124 32 132 37 140 40 L 154 39.5", stroke: INK, width: 5.2 },
  { circle: [156, 40.2, 3.2], fill: INK },
  // Pescoço, rosto, capacete e óculos de piloto.
  { d: "M 117 19 L 116 25 L 122 25 L 122 20 Z", fill: PAPER, stroke: INK, width: 1.4 },
  { circle: [122, 14, 7.6], fill: PAPER, stroke: INK, width: 1.8 },
  { d: "M 113.6 15.5 C 112.5 6.5 118 2.5 124 3 C 128.5 3.4 131 6.5 131.4 10 L 121 10.6 C 118.5 10.8 117.5 12.5 117.6 15.5 Z", fill: INK },
  { d: "M 116 8.6 C 120 7.6 124 7.4 128 8", stroke: COPPER, width: 1.4 },
  { circle: [128.6, 7.9, 2.5], fill: PAPER, stroke: COPPER, width: 1.4 },
  { d: "M 129.4 13.6 L 131.8 16.2 L 129.6 17", stroke: INK, width: 1.2 },
  { d: "M 124.6 13.4 C 125.4 12.2 127 12.2 127.8 13.4", stroke: INK, width: 1.1 },
  { circle: [124.6, 17.4, 1.5], fill: "#EBC7A4" },
  { d: "M 125.6 19 C 127 20.2 128.8 19.9 129.6 18.6", stroke: INK, width: 1.1 },
  // Cachecol ao vento.
  { d: "M 114 21 C 117 23.6 122 23.4 125 21.6 L 124.4 25 C 120 27 116 26.6 113 24.6 Z", fill: COPPER },
  { d: "M 114.5 23 C 106 20 100 26 92 22.5 C 86 20 82 23.5 76 21.5 C 82 26 88 25.5 94 28 C 101 31 106 26.5 113.5 26 Z", fill: COPPER },
  { d: "M 100 26.5 C 95 30.5 88 30.5 83 33", stroke: COPPER, width: 1.6 },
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
