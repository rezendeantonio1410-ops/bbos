/** Reconhece o tipo do arquivo pelos primeiros bytes (não confia na extensão). */
export function detectDocumentType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (buffer[0] === 0x89 && buffer.subarray(1, 4).toString("latin1") === "PNG") return "image/png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.subarray(0, 4).toString("latin1") === "RIFF" && buffer.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export type PayableDocumentStatus = "ATTACHED" | "INBOUND_NFE" | "MISSING";

/**
 * Situação do documento da despesa de uma conta paga:
 * - ATTACHED: tem arquivo anexado (ou link do documento);
 * - INBOUND_NFE: a conta vem de uma nota fiscal de entrada registrada no BBOS;
 * - MISSING: falta o documento.
 */
export function payableDocumentStatus(row: { attachmentCount: number; documentUrl?: string | null; inboundNfe: boolean }): PayableDocumentStatus {
  if (row.attachmentCount > 0 || String(row.documentUrl ?? "").trim()) return "ATTACHED";
  if (row.inboundNfe) return "INBOUND_NFE";
  return "MISSING";
}
