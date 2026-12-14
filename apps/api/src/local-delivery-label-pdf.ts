import { billingPdfDrawing as draw } from "./customer-order-pdf";
import { ART_VIEWBOX, DELIVERY_ART } from "./local-delivery-art";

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
  seal(page, W - M - 26, H - 39, 24);

  // Título elegante: letras espaçadas entre filetes finos.
  line(page, M, H - 66, W - M, H - 66, "#C9B8A6", 0.5);
  page.push(`q BT /F2 9 Tf 2.4 Tc ${hex(INK)} rg 1 0 0 1 ${M} ${H - 79} Tm (ENTREGA BISPO) Tj ET Q`);
  page.push(`BT /F3 9 Tf ${hex(MUTED)} rg 1 0 0 1 ${W - M - 118} ${H - 78.5} Tm (Torrado e entregue em Londrina) Tj ET`);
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

/** Larguras aproximadas da Helvetica-Bold (em milésimos do corpo) para o texto do selo. */
const boldWidth = (ch: string) => (ch === " " ? 278 : ch === "I" ? 278 : "MW".includes(ch) ? 833 : "·".includes(ch) ? 278 : 722);

/** Escreve um texto em arco, centrado no ângulo `center` (graus); `top` lê por cima, senão por baixo. */
function arcText(page: string[], value: string, cx: number, cy: number, radius: number, center: number, size: number, tracking: number, top: boolean) {
  const widths = [...value].map((ch) => (boldWidth(ch) / 1000) * size + tracking);
  const total = widths.reduce((sum, w) => sum + w, 0) - tracking;
  let offset = -total / 2;
  for (const [index, ch] of [...value].entries()) {
    const mid = offset + (widths[index]! - tracking) / 2;
    const angle = (center * Math.PI) / 180 + (top ? -mid : mid) / radius;
    const rotation = top ? angle - Math.PI / 2 : angle + Math.PI / 2;
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const half = (widths[index]! - tracking) / 2;
    const x = cx + radius * Math.cos(angle) - half * cos;
    const y = cy + radius * Math.sin(angle) - half * sin;
    if (ch !== " ") page.push(`BT /F2 ${size} Tf ${cos.toFixed(4)} ${sin.toFixed(4)} ${(-sin).toFixed(4)} ${cos.toFixed(4)} ${x.toFixed(2)} ${y.toFixed(2)} Tm (${ch === "·" ? "\\267" : ch}) Tj ET`);
    offset += widths[index]!;
  }
}

/** Selo redondo: aros finos, texto em volta e o grão alado no centro. */
function seal(page: string[], cx: number, cy: number, radius: number) {
  const ink = hex(INK), copper = hex(ACCENT);
  page.push(`q ${ink} RG 0.7 w ${circle(cx, cy, radius)} S 0.35 w ${circle(cx, cy, radius - 1.8)} S ${circle(cx, cy, radius - 10)} S Q`);
  page.push(`q ${ink} rg`);
  arcText(page, "BISPO COFFEES", cx, cy, radius - 7.6, 90, 4.6, 0.5, true);
  arcText(page, "LONDRINA", cx, cy, radius - 4.1, 270, 4.6, 0.8, false);
  page.push("Q");
  // Pontos de separação nas laterais.
  page.push(`q ${copper} rg ${circle(cx - radius + 5.9, cy, 0.6)} f ${circle(cx + radius - 5.9, cy, 0.6)} f Q`);
  // Grão alado no miolo.
  const inner = (radius - 10) * 2 * 1.08;
  const scale = inner / ART_VIEWBOX.width;
  page.push(`q 1 J 1 j ${scale} 0 0 ${-scale} ${cx - inner / 2} ${cy + inner / 2} cm`);
  for (const shape of DELIVERY_ART) {
    const geometry = shape.circle ? circle(...shape.circle) : svgPathToPdf(shape.d ?? "");
    const paint = [shape.fill ? `${hex(shape.fill)} rg` : "", shape.stroke ? `${hex(shape.stroke)} RG ${shape.width ?? 1} w` : ""].join(" ");
    const op = shape.fill && shape.stroke ? "B" : shape.fill ? "f" : "S";
    page.push(`${paint} ${geometry} ${op}`);
  }
  page.push("Q");
}

/** Converte um caminho SVG com M, L, C e Z absolutos em operadores de PDF. */
export function svgPathToPdf(d: string) {
  const ops: Record<string, string> = { M: "m", L: "l", C: "c", Z: "h" };
  const arity: Record<string, number> = { M: 2, L: 2, C: 6, Z: 0 };
  const out: string[] = [];
  let command = "";
  let args: string[] = [];
  for (const token of d.match(/[MLCZ]|-?\d*\.?\d+/g) ?? []) {
    if (token in ops) {
      command = token;
      args = [];
      if (token === "Z") out.push("h");
      continue;
    }
    args.push(token);
    if (command && args.length === arity[command]) {
      out.push(`${args.join(" ")} ${ops[command]}`);
      args = [];
      if (command === "M") command = "L";
    }
  }
  return out.join(" ");
}
