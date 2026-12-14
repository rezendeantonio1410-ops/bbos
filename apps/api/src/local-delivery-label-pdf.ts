import { billingPdfDrawing as draw } from "./customer-order-pdf";

/**
 * Etiqueta da entrega própria da Bispo (Londrina), 10 × 15 cm, para a
 * mesma impressora das etiquetas do Melhor Envio.
 */
export type LocalDeliveryLabel = {
  orderCode: string;
  orderDate?: string | Date | null;
  name: string;
  phone?: string | null;
  street?: string | null;
  number?: string | null;
  complement?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  items: Array<{ quantity: number; name: string }>;
  notes?: string | null;
};

const W = 283; // 10 cm
const H = 425; // 15 cm
const M = 14;
const INK = "#0E191D";
const MUTED = "#52605D";
const ACCENT = "#B5651D";

const cep = (value?: string | null) => {
  const d = String(value ?? "").replace(/\D/g, "");
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : d || "—";
};
const phone = (value?: string | null) => {
  const d = String(value ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d || "—";
};

export function buildLocalDeliveryLabelPdf(label: LocalDeliveryLabel) {
  const { text, rect, line, wrap, date } = draw;
  const page: string[] = [];
  // Moldura e logo oficial (proporção 860 × 240).
  page.push(`0.85 0.87 0.86 RG 1 w ${M / 2} ${M / 2} ${W - M} ${H - M} re S`);
  const logoW = 112;
  page.push(`q ${logoW} 0 0 ${((logoW * 240) / 860).toFixed(2)} ${M + 2} ${H - M - 36} cm /Logo Do Q`);
  scooter(page, H - 52);

  // Título elegante: letras espaçadas entre filetes finos.
  line(page, M, H - 66, W - M, H - 66, "#C9B8A6", 0.5);
  page.push(`q BT /F2 9 Tf 2.4 Tc ${hex(INK)} rg 1 0 0 1 ${M} ${H - 79} Tm (ENTREGA BISPO) Tj ET Q`);
  text(page, "Torrado e entregue em Londrina", M + 136, H - 78.5, 7, { color: MUTED });
  line(page, M, H - 85, W - M, H - 85, "#C9B8A6", 0.5);

  // Pedido em destaque.
  rect(page, M, H - 126, W - 2 * M, 32, INK);
  text(page, "PEDIDO", M + 8, H - 105, 7, { bold: true, color: "#FFD27A" });
  text(page, label.orderCode, M + 8, H - 119, 13, { bold: true, color: "#FFFFFF" });
  if (label.orderDate) text(page, date(label.orderDate), W - M - 58, H - 113, 9, { color: "#FFFFFF" });

  // Destinatário.
  let y = H - 144;
  text(page, "DESTINATÁRIO", M, y, 7, { bold: true, color: ACCENT });
  y -= 17;
  for (const part of wrap(label.name, 26).slice(0, 2)) { text(page, part, M, y, 14, { bold: true, color: INK }); y -= 16; }
  const street = [label.street, label.number].filter(Boolean).join(", ");
  for (const part of wrap(street || "—", 40).slice(0, 2)) { text(page, part, M, y, 10.5, { bold: true, color: INK }); y -= 13; }
  if (label.complement) for (const part of wrap(label.complement, 44).slice(0, 2)) { text(page, part, M, y, 9.5, { color: INK }); y -= 12; }
  if (label.district) { text(page, `Bairro: ${label.district}`, M, y, 10, { color: INK }); y -= 13; }
  text(page, `${label.city || "Londrina"} - ${label.state || "PR"}`, M, y, 10, { color: INK });
  y -= 18;
  text(page, `CEP ${cep(label.postalCode)}`, M, y, 15, { bold: true, color: INK });
  y -= 17;
  text(page, `Tel. ${phone(label.phone)}`, M, y, 11, { bold: true, color: INK });
  y -= 12;
  line(page, M, y, W - M, y, "#D8DFDC", 0.8);

  // Conteúdo.
  y -= 13;
  text(page, "CONTEÚDO", M, y, 7, { bold: true, color: ACCENT });
  y -= 12;
  const items = label.items.slice(0, 5);
  for (const item of items) { text(page, `${item.quantity}x ${wrap(item.name, 40)[0]}`, M, y, 8.5, { color: INK }); y -= 11; }
  if (label.items.length > items.length) { text(page, `+ ${label.items.length - items.length} item(ns)`, M, y, 8, { color: MUTED }); y -= 11; }
  if (label.notes) for (const part of wrap(`Obs.: ${label.notes}`, 50).slice(0, 2)) { text(page, part, M, y, 8, { color: MUTED }); y -= 10; }

  // Remetente no rodapé.
  line(page, M, 64, W - M, 64, "#D8DFDC", 0.8);
  text(page, "REMETENTE", M, 52, 7, { bold: true, color: ACCENT });
  text(page, "Bispo Coffees", M, 40, 9, { bold: true, color: INK });
  text(page, "Av. Theodoro Victorelli, 800 - Helena", M, 29, 8, { color: MUTED });
  text(page, "Londrina - PR | CEP 86027-750", M, 19, 8, { color: MUTED });
  return draw.assemblePdf([page], { width: W, height: H });
}

/* ---------- Arte: moto de entrega com linhas de velocidade ---------- */

const hex = (color: string) => [0, 2, 4].map((i) => (Number.parseInt(color.replace("#", "").slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");

function circle(cx: number, cy: number, r: number) {
  const k = 0.5523 * r;
  return `${cx + r} ${cy} m ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c ${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c ${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c ${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c h`;
}

/**
 * Ilustração em traço fino: entregador numa scooter de linhas curvas, cachecol ao vento
 * e o baú da Bispo com um café fumegando. Desenhada em coordenadas locais (0–110 × 0–60)
 * e posicionada com `cm`; `y` é a linha de referência do topo da etiqueta.
 */
function scooter(page: string[], y: number) {
  const ink = hex(INK), accent = hex(ACCENT), soft = hex("#B9AEA3");
  const s = 0.8;
  page.push(`q 1 J 1 j ${s} 0 0 ${s} ${269 - 101 * s} ${y - 8} cm`);
  // Rastro de velocidade: fios curvos que saem de trás da scooter.
  page.push(`${soft} RG 1 w -38 22 m -24 22 -16 25 -4 25 c S -30 14 m -18 14 -10 16 2 16 c S -34 31 m -24 31 -18 33 -10 33 c S`);
  // Rodas com cubo.
  page.push(`${ink} RG 1.6 w ${circle(28, 9, 8.5)} S ${circle(92, 9, 8.5)} S`);
  page.push(`${ink} RG 0.9 w ${circle(28, 9, 3)} S ${circle(92, 9, 3)} S`);
  // Carenagem traseira arredondada, assoalho e escudo frontal.
  page.push(`${ink} RG 1.6 w 13 12 m 13 22 21 29 36 29 c 46 29 52 23 54 16 c 73 16 l 80 16 85 25 85 40 c S`);
  page.push(`${ink} RG 1.6 w 13 12 m 17 12 l S`);
  // Para-lama dianteiro e coluna de direção.
  page.push(`${ink} RG 1.6 w 81 13 m 83 20 101 21 103 13 c S 86 38 m 91 19 l S`);
  // Guidão e farol.
  page.push(`${ink} RG 1.6 w 80 43 m 84 44 88 44 90 42 c S`);
  page.push(`${ink} RG 1.2 w ${circle(92.5, 40.5, 2.4)} S`);
  // Banco.
  page.push(`${ink} rg 34 29 m 36 33 50 33 52 29 c h f`);
  // Entregador: cabeça, tronco inclinado, braço ao guidão e perna ao assoalho.
  page.push(`${ink} RG 1.6 w ${circle(61, 54, 4.6)} S`);
  page.push(`${ink} RG 1.6 w 44 32 m 49 40 52 44 57 47 c S 57 47 m 63 45 l 68 42 l 80 43 l S 44 32 m 58 31 l 64 17 l 69 17 l S`);
  // Cachecol ao vento, na cor da marca.
  page.push(`${accent} RG 1.3 w 58 49 m 52 51 48 47 42 49 c 38 50.5 36 48 33 49 c S`);
  // Baú da Bispo com café.
  page.push(`${ink} RG 1.4 w 10 31 m 30 31 l 30 46 l 30 47.5 29 48.5 27.5 48.5 c 12.5 48.5 l 11 48.5 10 47.5 10 46 c h S 14 31 m 14 29 l S 26 31 m 26 29 l S`);
  page.push(`${accent} RG 1.2 w 15.5 35 m 15.5 42 l 23.5 42 l 23.5 35 l 23.5 33.8 22.5 33 21.3 33 c 17.7 33 l 16.5 33 15.5 33.8 15.5 35 c h S 23.5 40.5 m 27 40.5 27 36 23.5 36 c S`);
  page.push(`${accent} RG 1 w 17.5 51 m 15.5 54 19.5 56 17.5 59 c S 21.5 51 m 19.5 54 23.5 56 21.5 59 c S`);
  page.push("Q");
}
