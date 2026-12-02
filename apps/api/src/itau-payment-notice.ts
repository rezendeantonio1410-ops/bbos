/**
 * Aviso de pagamento do Itaú (webhook): o banco chama o BBOS quando um
 * boleto com Pix é pago. Aceita os dois formatos que o Itaú usa:
 * - Cobrança (boleto): campos como nosso_numero, valor_pago, data_pagamento,
 *   às vezes dentro de "data" ou de uma lista;
 * - Pix (padrão do Banco Central): { pix: [{ txid, endToEndId, valor, horario }] }.
 * Os nomes exatos precisam ser confirmados no sandbox do Itaú; por isso o
 * leitor é tolerante e ignora o que não reconhece.
 */
import { timingSafeEqual } from "node:crypto";

export type ItauPaymentNotice = {
  channel: "BOLETO" | "PIX";
  ourNumber: string | null;
  txid: string | null;
  endToEndId: string | null;
  amount: number;
  paidAt: Date;
};

const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) if (o[key] !== undefined && o[key] !== null && o[key] !== "") return o[key];
  return undefined;
};
const money = (v: unknown) => {
  // "95.00" (Pix, padrão BC) ou "95,00" / "1.234,56" (formato brasileiro).
  const n = typeof v === "string" ? Number(v.includes(",") ? v.replace(/\./g, "").replace(",", ".").replace(/[^0-9.-]/g, "") : v.replace(/[^0-9.-]/g, "")) : Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};
/** Valor em centavos sem vírgula (ex.: "00000000012345") vira reais. */
const itauMoney = (v: unknown) => (typeof v === "string" && /^\d{10,17}$/.test(v) ? Number(v) / 100 : money(v));
const date = (v: unknown) => {
  if (typeof v !== "string" && !(v instanceof Date)) return new Date();
  const d = new Date(typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00-03:00` : v);
  return Number.isNaN(d.getTime()) ? new Date() : d;
};
const digits = (v: unknown) => (v == null ? null : String(v).replace(/\D/g, "") || null);

/** "109/00000042-7" (carteira/nosso número-DAC) ou só dígitos → os 8 dígitos do nosso número. */
export function itauOurNumber(raw: unknown): string {
  const text = String(raw ?? "");
  const full = text.match(/\d{3}\/(\d{8})(?:-?\d)?/);
  if (full) return full[1]!;
  const d = digits(text) ?? "";
  return (d.length === 9 ? d.slice(0, 8) : d.slice(-8)).padStart(8, "0");
}

function fromBoleto(o: Record<string, unknown>): ItauPaymentNotice | null {
  const ourNumberRaw = pick(o, ["nosso_numero", "numero_nosso_numero", "nossoNumero", "codigo_nosso_numero"]);
  const amount = itauMoney(pick(o, ["valor_pago", "valor_pago_total", "valor_total_recebido", "valor_liquidado", "valorPago", "valor"]));
  if (ourNumberRaw === undefined || !(amount > 0)) return null;
  return {
    channel: "BOLETO",
    ourNumber: itauOurNumber(ourNumberRaw),
    txid: (pick(o, ["txid", "id_pix"]) as string | undefined) ?? null,
    endToEndId: null,
    amount,
    paidAt: date(pick(o, ["data_pagamento", "data_hora_pagamento", "data_credito", "dataPagamento", "data_liquidacao"])),
  };
}

function fromPix(o: Record<string, unknown>): ItauPaymentNotice | null {
  const txid = pick(o, ["txid"]);
  const amount = money(pick(o, ["valor"]));
  if (typeof txid !== "string" || !(amount > 0)) return null;
  const e2e = pick(o, ["endToEndId"]);
  return { channel: "PIX", ourNumber: null, txid, endToEndId: typeof e2e === "string" ? e2e : null, amount, paidAt: date(pick(o, ["horario"])) };
}

export function parseItauNotices(body: unknown): ItauPaymentNotice[] {
  const out: ItauPaymentNotice[] = [];
  const visit = (node: unknown, depth: number) => {
    if (depth > 4 || node == null) return;
    if (Array.isArray(node)) { node.slice(0, 200).forEach((n) => visit(n, depth + 1)); return; }
    if (typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if (Array.isArray(o.pix)) { for (const p of o.pix.slice(0, 200)) { const n = p && typeof p === "object" ? fromPix(p as Record<string, unknown>) : null; if (n) out.push(n); } return; }
    const boleto = fromBoleto(o);
    if (boleto) { out.push(boleto); return; }
    for (const key of ["data", "dados", "boletos", "pagamentos", "notificacoes", "dado_boleto"]) if (o[key] !== undefined) visit(o[key], depth + 1);
  };
  visit(body, 0);
  return out;
}

/** O endereço do aviso leva um código secreto (ITAU_WEBHOOK_TOKEN no Render). */
export function webhookTokenMatches(received: string | undefined, expected: string | undefined): boolean {
  if (!expected || expected.length < 24 || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Chave para nunca baixar o mesmo pagamento duas vezes. */
export function noticeIdempotencyKey(mode: string, notice: ItauPaymentNotice) {
  return `itau:${mode}:${notice.channel}:${notice.endToEndId ?? notice.txid ?? notice.ourNumber}`;
}
