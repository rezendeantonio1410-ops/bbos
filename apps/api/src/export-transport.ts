/**
 * Transporte da exportação: modal + trajeto, com Incoterm coerente (Incoterms 2020).
 * FAS, FOB, CFR e CIF valem só para transporte marítimo ou fluvial.
 */
export const EXPORT_TRANSPORT_MODES = {
  AIR: "Aéreo",
  SEA: "Marítimo",
  ROAD: "Rodoviário",
} as const;

export type ExportTransportMode = keyof typeof EXPORT_TRANSPORT_MODES;

const SEA_ONLY = new Set(["FAS", "FOB", "CFR", "CIF"]);
const ALL = new Set(["EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"]);
const ALTERNATIVE: Record<string, string> = { FOB: "FCA", FAS: "FCA", CFR: "CPT", CIF: "CIP" };

export function resolveExportTransport(input: {
  mode?: unknown;
  route?: unknown;
  incoterm: string;
}): { mode: ExportTransportMode | null; route: string | null } {
  const incoterm = String(input.incoterm ?? "").trim().toUpperCase();
  if (!ALL.has(incoterm)) throw new Error(`Incoterm inválido: ${incoterm || "vazio"}.`);
  const rawMode = String(input.mode ?? "").trim().toUpperCase();
  if (!rawMode) return { mode: null, route: null };
  if (!(rawMode in EXPORT_TRANSPORT_MODES)) throw new Error("Transporte da exportação inválido.");
  const mode = rawMode as ExportTransportMode;
  if (mode !== "SEA" && SEA_ONLY.has(incoterm)) {
    throw new Error(
      `${incoterm} vale só para transporte marítimo. No ${EXPORT_TRANSPORT_MODES[mode].toLowerCase()}, use ${ALTERNATIVE[incoterm]}.`,
    );
  }
  const route = String(input.route ?? "").trim().slice(0, 240) || null;
  return { mode, route };
}
