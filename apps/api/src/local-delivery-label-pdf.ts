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

/** Moto em traço fino (só contorno), com o baú da Bispo e um café fumegando; base das rodas em `y`. */
function scooter(page: string[], y: number) {
  const ink = hex(INK), accent = hex(ACCENT), soft = hex("#B9AEA3");
  page.push("q 1 J 1 j");
  // Linhas de velocidade, finas e discretas.
  page.push(`${soft} RG 0.8 w 156 ${y + 16} m 184 ${y + 16} l S 166 ${y + 9} m 188 ${y + 9} l S 160 ${y + 2} m 180 ${y + 2} l S`);
  // Rodas.
  page.push(`${ink} RG 1.3 w ${circle(205, y, 7)} S ${circle(249, y, 7)} S`);
  page.push(`${ink} rg ${circle(205, y, 1.3)} f ${circle(249, y, 1.3)} f`);
  // Corpo em contorno.
  page.push(`${ink} RG 1.3 w 198 ${y + 5} m 237 ${y + 5} l 246 ${y + 22} l S 233 ${y + 12} m 207 ${y + 12} l 198 ${y + 8} l h S 237 ${y + 5} m 233 ${y + 12} l S`);
  // Garfo e guidão.
  page.push(`${ink} RG 1.3 w 249 ${y} m 244 ${y + 30} l S 239 ${y + 31} m 249 ${y + 33} l S`);
  // Baú com a xícara.
  page.push(`${ink} RG 1.1 w 195 ${y + 12} 21 17 re S`);
  page.push(`${accent} RG 1 w 200.5 ${y + 16} m 209.5 ${y + 16} l 208.5 ${y + 23} l 201.5 ${y + 23} l h S 209.2 ${y + 21} m 212.5 ${y + 21} 212.5 ${y + 17.5} 209 ${y + 17.5} c S`);
  // Vapor do café.
  page.push(`${accent} RG 0.9 w 203 ${y + 31} m 200.5 ${y + 34.5} 205.5 ${y + 36.5} 203 ${y + 40} c S 208 ${y + 31} m 205.5 ${y + 34.5} 210.5 ${y + 36.5} 208 ${y + 40} c S`);
  page.push("Q");
}
