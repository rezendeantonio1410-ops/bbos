import { deflateRawSync } from "node:zlib";

/** Regras puras do fechamento contábil do mês (sem banco), para testar sem dados reais. */

export type CloseMonth = { month: string; from: string; to: string; label: string };

const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** Mês "AAAA-MM"; sem valor, o mês anterior ao de hoje (o que o contador fecha). */
export function closeMonth(input: string | undefined, today = new Date()): CloseMonth {
  let year: number;
  let month: number;
  const match = /^(\d{4})-(\d{2})$/.exec(String(input ?? "").trim());
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    if (month < 1 || month > 12 || year < 2020 || year > 2100) throw new Error("Mês inválido.");
  } else {
    const brt = new Date(today.getTime() - 3 * 3600_000);
    year = brt.getUTCFullYear();
    month = brt.getUTCMonth(); // mês anterior (0 = dezembro do ano anterior)
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const next = month === 12 ? `${year + 1}-01` : `${year}-${pad(month + 1)}`;
  return {
    month: `${year}-${pad(month)}`,
    from: `${year}-${pad(month)}-01`,
    to: `${next}-01`,
    label: `${MONTHS[month - 1]} de ${year}`,
  };
}

/** Código IBGE do estado (2 primeiros dígitos da chave de acesso) para a sigla. */
const UF_BY_CODE: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO",
  "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA",
  "31": "MG", "32": "ES", "33": "RJ", "35": "SP",
  "41": "PR", "42": "SC", "43": "RS",
  "50": "MS", "51": "MT", "52": "GO", "53": "DF",
};

export const UF_NAME: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul",
  MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima",
  SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins", EX: "Exterior",
};

export function ufFromAccessKey(accessKey: unknown) {
  const digits = String(accessKey ?? "").replace(/\D/g, "");
  return digits.length === 44 ? (UF_BY_CODE[digits.slice(0, 2)] ?? null) : null;
}

export function normalizeUf(value: unknown) {
  const uf = String(value ?? "").trim().toUpperCase();
  if (UF_NAME[uf] && uf !== "EX") return uf;
  return uf ? "EX" : null;
}

const toNumber = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Totais do XML da NF-e: base, ICMS, CFOPs e alíquotas (lido do próprio XML, a fonte fiscal). */
export function nfeXmlTaxes(xml: unknown) {
  const text = String(xml ?? "");
  if (!text) return null;
  const total = /<ICMSTot>([\s\S]*?)<\/ICMSTot>/.exec(text)?.[1] ?? "";
  const pick = (tag: string) => toNumber(new RegExp(`<${tag}>([0-9.]+)</${tag}>`).exec(total)?.[1]);
  const all = (tag: string) => [...new Set([...text.matchAll(new RegExp(`<${tag}>([0-9.]+)</${tag}>`, "g"))].map((m) => m[1]!))];
  return {
    icmsBase: pick("vBC"),
    icms: pick("vICMS"),
    cfops: all("CFOP"),
    rates: all("pICMS").map((rate) => toNumber(rate)).filter((rate) => rate > 0),
    issuerUf: /<enderEmit>[\s\S]*?<UF>([A-Z]{2})<\/UF>/.exec(text)?.[1] ?? null,
  };
}

/** ICMS dos itens da nota emitida pelo Bling (débito da saída). */
export function blingNoteIcms(note: any) {
  const items = Array.isArray(note?.itens) ? note.itens : [];
  let icms = 0;
  const cst = new Set<string>();
  const cfops = new Set<string>();
  for (const item of items) {
    icms += toNumber(item?.impostos?.icms?.valor);
    if (item?.impostos?.icms?.st != null) cst.add(String(item.impostos.icms.st).padStart(2, "0"));
    if (item?.cfop) cfops.add(String(item.cfop));
  }
  return { icms: round2(icms), cst: [...cst].sort(), cfops: [...cfops].sort() };
}

export type StateRow = { movement: "SALE" | "PURCHASE"; uf: string; count: number; amount: number; icms: number; interstate: boolean };

/** Vendas e compras agrupadas por estado, base para o ICMS. A empresa fica no `homeUf`. */
export function movementsByState(
  sales: Array<{ uf: string | null; amount: number; icms: number }>,
  purchases: Array<{ uf: string | null; amount: number; icms: number }>,
  homeUf = "PR",
): StateRow[] {
  const map = new Map<string, StateRow>();
  const add = (movement: StateRow["movement"], row: { uf: string | null; amount: number; icms: number }) => {
    const uf = row.uf || "??";
    const key = `${movement}:${uf}`;
    const current = map.get(key) ?? { movement, uf, count: 0, amount: 0, icms: 0, interstate: uf !== homeUf };
    current.count += 1;
    current.amount = round2(current.amount + toNumber(row.amount));
    current.icms = round2(current.icms + toNumber(row.icms));
    map.set(key, current);
  };
  sales.forEach((row) => add("SALE", row));
  purchases.forEach((row) => add("PURCHASE", row));
  return [...map.values()].sort((a, b) =>
    a.movement === b.movement ? b.amount - a.amount : a.movement === "SALE" ? -1 : 1,
  );
}

/**
 * Saldo bancário num dia, partindo do saldo conhecido do extrato (data de corte) e
 * andando pelos lançamentos para frente ou para trás.
 */
export function bankBalanceAt(
  day: string,
  start: { date: string | null; balance: number | null },
  transactions: Array<{ date: string; amount: number; direction: string }>,
) {
  if (!start.date || start.balance == null) return null;
  const net = (t: { amount: number; direction: string }) =>
    (t.direction === "DEBIT" ? -1 : 1) * Math.abs(toNumber(t.amount));
  let balance = toNumber(start.balance);
  if (day < start.date) {
    for (const t of transactions) if (t.date > day && t.date <= start.date) balance -= net(t);
  } else {
    for (const t of transactions) if (t.date > start.date && t.date <= day) balance += net(t);
  }
  return round2(balance);
}

export type CloseStep = { key: string; label: string; detail: string; state: "OK" | "PENDING" | "BLOCKED"; amount: number | null };

/** Etapas do fechamento: o que está pronto, o que falta e o que trava. */
export function closeChecklist(input: {
  outbound: { count: number; amount: number; withoutKey: number };
  inbound: { count: number; amount: number; withoutXml: number };
  bank: { count: number };
  payables: { paid: number; amount: number; withoutDocument: number };
  stock: { itemsWithoutCost: number };
}): CloseStep[] {
  const steps: CloseStep[] = [
    {
      key: "outbound",
      label: "Notas de saída",
      detail: input.outbound.withoutKey
        ? `${input.outbound.withoutKey} sem chave de acesso`
        : `${input.outbound.count} autorizadas · todas com chave`,
      state: input.outbound.withoutKey ? "PENDING" : "OK",
      amount: input.outbound.amount,
    },
    {
      key: "inbound",
      label: "Notas de entrada",
      detail: input.inbound.withoutXml
        ? `${input.inbound.count} recebidas · ${input.inbound.withoutXml} sem XML`
        : `${input.inbound.count} recebidas · todas com XML`,
      state: input.inbound.withoutXml ? "PENDING" : "OK",
      amount: input.inbound.amount,
    },
    {
      key: "bank",
      label: "Extrato bancário",
      detail: input.bank.count ? `Importado · ${input.bank.count} lançamentos` : "Extrato do mês não importado",
      state: input.bank.count ? "OK" : "BLOCKED",
      amount: null,
    },
    {
      key: "payables",
      label: "Contas pagas",
      detail: `${input.payables.paid} pagas · ${input.payables.paid - input.payables.withoutDocument} com comprovante`,
      state: input.payables.withoutDocument ? "BLOCKED" : "OK",
      amount: input.payables.amount,
    },
    {
      key: "costs",
      label: "Apuração Lucro Real",
      detail: input.stock.itemsWithoutCost
        ? `${input.stock.itemsWithoutCost} ${input.stock.itemsWithoutCost === 1 ? "item" : "itens"} do estoque sem custo`
        : "Estoque com custo apurado",
      state: input.stock.itemsWithoutCost ? "PENDING" : "OK",
      amount: null,
    },
  ];
  return steps;
}

/** CSV no padrão brasileiro (ponto e vírgula, vírgula decimal, BOM para o Excel abrir acentos). */
export function toCsv(header: string[], rows: Array<Array<unknown>>) {
  const cell = (value: unknown) => {
    if (value == null) return "";
    const text = typeof value === "number" ? String(round2(value)).replace(".", ",") : String(value);
    return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(";")).join("\r\n")}\r\n`;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Buffer) {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Arquivo .zip simples (deflate), sem dependência externa. Nomes em UTF-8. */
export function buildZip(files: Array<{ name: string; content: Buffer | string }>, date = new Date()) {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const dosTime = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff;
  const dosDate = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const raw = Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content, "utf8");
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6); // UTF-8
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(dosTime, 10);
    header.writeUInt16LE(dosDate, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(raw.length, 22);
    header.writeUInt16LE(name.length, 26);
    header.writeUInt16LE(0, 28);
    local.push(header, name, compressed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt16LE(dosTime, 12);
    entry.writeUInt16LE(dosDate, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(compressed.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);
    offset += header.length + name.length + compressed.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}
