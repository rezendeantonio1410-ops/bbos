/**
 * Política de desconto do vendedor (pedido lançado por quem não é diretoria).
 *
 * - até 8%: o desconto vale na hora, sem aprovação;
 * - acima de 8% até 11%: vai para aprovação da Suzi ou do José;
 * - acima de 11%: bloqueado.
 *
 * Preço mínimo, margem e ROI da tabela continuam valendo em qualquer faixa.
 */
export const SELLER_DISCOUNT_AUTO_PERCENT = 8;
export const SELLER_DISCOUNT_MAX_PERCENT = 11;

export type SellerDiscountDecision = "NONE" | "AUTO" | "APPROVAL" | "BLOCKED";

const EPS = 0.005;

export function sellerDiscountDecision(discountPercent: number): SellerDiscountDecision {
  const pct = Number(discountPercent);
  if (!Number.isFinite(pct) || pct <= EPS) return "NONE";
  if (pct <= SELLER_DISCOUNT_AUTO_PERCENT + EPS) return "AUTO";
  if (pct <= SELLER_DISCOUNT_MAX_PERCENT + EPS) return "APPROVAL";
  return "BLOCKED";
}
