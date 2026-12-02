/**
 * Correção de quantidades de um pedido já faturado para bater com a NF-e
 * autorizada (lançamento errado no BBOS). Só reduz quantidades: a nota é a
 * verdade fiscal e não muda. Preço unitário é mantido; o desconto do item é
 * proporcional à nova quantidade.
 */

export const QUANTITY_CORRECTABLE_STATUSES = ["CONFIRMED", "RESERVED", "PICKING", "IN_PRODUCTION", "READY_TO_SHIP", "INVOICED"] as const;

export type QuantityCorrectionInput = { items: Array<{ itemId: string; quantity: number }>; reason: string };

export function parseQuantityCorrection(body: unknown): QuantityCorrectionInput {
  const raw = (body ?? {}) as { items?: unknown; reason?: unknown };
  const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
  if (reason.length < 10) throw new Error("Explique o motivo da correção (mínimo 10 caracteres).");
  if (reason.length > 500) throw new Error("Motivo muito longo (máximo 500 caracteres).");
  if (!Array.isArray(raw.items) || raw.items.length === 0) throw new Error("Informe as quantidades corretas dos itens.");
  const seen = new Set<string>();
  const items = raw.items.map((item) => {
    const row = (item ?? {}) as { itemId?: unknown; quantity?: unknown };
    const itemId = typeof row.itemId === "string" ? row.itemId : "";
    const quantity = Number(row.quantity);
    if (!itemId || seen.has(itemId)) throw new Error("Item inválido ou repetido.");
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Cada item precisa de quantidade inteira de pelo menos 1.");
    seen.add(itemId);
    return { itemId, quantity };
  });
  return { items, reason };
}

export type CorrectableItem = { id: string; quantity: number; unitPrice: number; discount: number; totalAmount: number; pickedQuantity: number };

export type QuantityCorrectionPlan = {
  items: Array<{ id: string; before: number; after: number; delta: number; discount: number; totalAmount: number; pickedQuantity: number }>;
  amountDelta: number;
  grossDelta: number;
};

const cents = (value: number) => Math.round(value * 100) / 100;

export function planQuantityCorrection(current: CorrectableItem[], input: QuantityCorrectionInput): QuantityCorrectionPlan {
  const byId = new Map(input.items.map((i) => [i.itemId, i.quantity]));
  for (const id of byId.keys()) if (!current.some((item) => item.id === id)) throw new Error("Item não pertence a este pedido.");
  let amountDelta = 0;
  let grossDelta = 0;
  const items = current.map((item) => {
    const after = byId.get(item.id) ?? item.quantity;
    if (after > item.quantity) throw new Error("A correção só reduz quantidades. Para vender mais, faça um novo pedido.");
    const discount = item.quantity > 0 ? cents((item.discount * after) / item.quantity) : 0;
    const totalAmount = cents(item.unitPrice * after - discount);
    amountDelta = cents(amountDelta + (item.totalAmount - totalAmount));
    grossDelta = cents(grossDelta + item.unitPrice * (item.quantity - after));
    return { id: item.id, before: item.quantity, after, delta: item.quantity - after, discount, totalAmount, pickedQuantity: Math.min(item.pickedQuantity, after) };
  });
  if (items.every((item) => item.delta === 0)) throw new Error("As quantidades informadas são iguais às do pedido.");
  return { items, amountDelta, grossDelta };
}
