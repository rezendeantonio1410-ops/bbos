/**
 * Transporte da exportação: modal, origem, destino e rastreio, com Incoterm
 * coerente (Incoterms 2020). FAS, FOB, CFR e CIF valem só para navio.
 * Fica em SalesOrder.channelPayload.exportShipment (campos separados).
 */
export const EXPORT_TRANSPORT_MODES = {
  AIR: "Aéreo",
  SEA: "Marítimo",
  ROAD: "Rodoviário",
} as const;

export type ExportTransportMode = keyof typeof EXPORT_TRANSPORT_MODES;

export type ExportShipment = {
  mode: ExportTransportMode;
  modeLabel: string;
  origin: string;
  destination: string;
  trackingCode: string | null;
};

const SEA_ONLY = new Set(["FAS", "FOB", "CFR", "CIF"]);
const ALL = new Set(["EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"]);
const ALTERNATIVE: Record<string, string> = { FOB: "FCA", FAS: "FCA", CFR: "CPT", CIF: "CIP" };

const place = (value: unknown, label: string) => {
  const text = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!text) throw new Error(`Informe ${label} da exportação.`);
  if (text.length > 160) throw new Error(`Texto muito longo em ${label}.`);
  return text;
};

export function parseTrackingCode(value: unknown): string | null {
  const text = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!text) return null;
  if (text.length < 4 || text.length > 60 || !/^[A-Za-z0-9][A-Za-z0-9 ./-]*$/.test(text)) {
    throw new Error("Código de rastreio inválido. Use letras, números, espaço, ponto, barra ou hífen.");
  }
  return text.toUpperCase();
}

/** Retorna null para clientes antigos que não mandam o modal. */
export function resolveExportShipment(input: {
  mode?: unknown;
  origin?: unknown;
  destination?: unknown;
  trackingCode?: unknown;
  incoterm: string;
}): ExportShipment | null {
  const incoterm = String(input.incoterm ?? "").trim().toUpperCase();
  if (!ALL.has(incoterm)) throw new Error(`Incoterm inválido: ${incoterm || "vazio"}.`);
  const rawMode = String(input.mode ?? "").trim().toUpperCase();
  if (!rawMode) return null;
  if (!(rawMode in EXPORT_TRANSPORT_MODES)) throw new Error("Transporte da exportação inválido.");
  const mode = rawMode as ExportTransportMode;
  if (mode !== "SEA" && SEA_ONLY.has(incoterm)) {
    throw new Error(
      `${incoterm} vale só para transporte marítimo. No ${EXPORT_TRANSPORT_MODES[mode].toLowerCase()}, use ${ALTERNATIVE[incoterm]}.`,
    );
  }
  return {
    mode,
    modeLabel: EXPORT_TRANSPORT_MODES[mode],
    origin: place(input.origin, "a origem"),
    destination: place(input.destination, "o destino"),
    trackingCode: parseTrackingCode(input.trackingCode),
  };
}
