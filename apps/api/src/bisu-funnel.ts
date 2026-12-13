import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@bbos/database";

export const stages = [
  "ATTRACT",
  "CONNECT",
  "UNDERSTAND",
  "DELIGHT",
  "WIN",
  "CONVERT",
  "RETAIN",
] as const;
export const interests = [
  "home",
  "workplace",
  "hospitality",
  "white_label",
  "resale",
  "green_coffee",
  "international",
  "education",
  "other",
] as const;
export type Filters = { days?: string; channel?: string; interest?: string };
export function cohort(companyId: string, filters: Filters, now = new Date()) {
  if (filters.days && !["7", "30", "90"].includes(filters.days))
    throw new BadRequestException("Período inválido.");
  if (filters.channel && !["instagram", "manual"].includes(filters.channel))
    throw new BadRequestException("Canal inválido.");
  if (
    filters.interest &&
    !interests.some((interest) => interest === filters.interest)
  )
    throw new BadRequestException("Interesse inválido.");
  const where: Prisma.BisuPersonWhereInput = { companyId };
  if (filters.channel)
    where.identities =
      filters.channel === "manual"
        ? { none: {} }
        : { some: { channel: "instagram" } };
  if (filters.interest)
    where.interests = { some: { interest: filters.interest } };
  if (!filters.days) return { where, previous: null };
  const span = Number(filters.days) * 86400000;
  const start = new Date(now.getTime() - span);
  return {
    where: { ...where, createdAt: { gte: start, lt: now } },
    previous: {
      ...where,
      createdAt: { gte: new Date(start.getTime() - span), lt: start },
    },
  };
}
