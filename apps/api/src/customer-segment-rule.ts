import { BadRequestException } from "@nestjs/common";
import { normalizeCustomerSegment } from "@bbos/shared";

/** Todo cliente precisa de segmento: é ele que define o tipo do pedido e a tabela de preço. */
export const SEGMENT_REQUIRED = "Escolha o segmento do cliente (ex.: Cafeteria, Conveniência, Varejo).";

export function requiredSegment(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new BadRequestException(SEGMENT_REQUIRED);
  return normalizeCustomerSegment(text) ?? text.slice(0, 80);
}
