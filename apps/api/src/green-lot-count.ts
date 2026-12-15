import { BadRequestException } from "@nestjs/common";

/** Quem pode corrigir o saldo de um lote de café verde pela contagem física. */
export const LOT_COUNT_ROLES = ["ADMIN", "EXECUTIVE", "INDUSTRIAL"];

export type LotCount = { countedKg: number; previousKg: number; diffKg: number; reason: string };

/**
 * Contagem física de um lote: o saldo livre passa a ser o peso contado.
 * O reservado não muda; a diferença vira um ajuste de inventário.
 */
export function parseLotCount(body: { countedKg?: unknown; reason?: unknown } | null | undefined, previousKg: number): LotCount {
  const raw = typeof body?.countedKg === "string" ? body.countedKg.replace(",", ".") : body?.countedKg;
  const countedKg = Math.round(Number(raw) * 1000) / 1000;
  if (raw === "" || raw === null || raw === undefined || !Number.isFinite(countedKg) || countedKg < 0 || countedKg > 100_000)
    throw new BadRequestException("Informe o peso contado em kg (0 ou mais).");
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 5) throw new BadRequestException("Escreva o motivo do ajuste (ex.: contagem física no armazém).");
  const previous = Math.round(previousKg * 1000) / 1000;
  const diffKg = Math.round((countedKg - previous) * 1000) / 1000;
  if (diffKg === 0) throw new BadRequestException("O saldo do lote já é esse peso. Nada para ajustar.");
  return { countedKg, previousKg: previous, diffKg, reason: reason.slice(0, 300) };
}
