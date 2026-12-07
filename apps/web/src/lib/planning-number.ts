/** Inputs display Brazilian decimals; also accept an ungrouped decimal dot. */
export function parsePlanningNumber(value: string): number | null {
  const text = value.trim().replace(/\s/g, "");
  if (!text) return null;
  const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

export function formatPlanningNumber(value: number | null): string {
  return value == null ? "" : value.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 2 });
}
