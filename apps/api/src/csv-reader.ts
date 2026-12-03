/**
 * Lê um CSV (Excel em português usa ";", outros usam ","), com aspas e
 * quebras de linha dentro das aspas. Tira o BOM do UTF-8 e linhas vazias.
 */
export function readCsvRows(buffer: Buffer): string[][] {
  let text = buffer.toString("utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.includes("�")) text = buffer.toString("latin1");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  if (!rows.length) throw new Error("O arquivo está vazio.");
  return rows;
}

/** Arquivo .xlsx é um zip (começa com "PK"); o resto tratamos como CSV. */
export function isXlsx(buffer: Buffer) {
  return buffer.length > 3 && buffer[0] === 0x50 && buffer[1] === 0x4b;
}
