/**
 * Pagamento feito por outra empresa (por exemplo, uma empresa do mesmo grupo):
 * o Pix do extrato passa a quitar o pedido escolhido pelo financeiro, mesmo
 * quando o pagador não é o cliente do pedido.
 */

const cents = (value: number) => Math.round(value * 100);

/** Baixas de um título já feitas por esta linha do extrato (importação do extrato ou baixa assistida). */
export function belongsToBankLine(
  idempotencyKey: string,
  line: { id: string; financialAccountId: string; externalId: string | null },
) {
  if (idempotencyKey === `BANK_RECEIPT:${line.id}`) return true;
  if (idempotencyKey.startsWith(`GROUP_PAYER:${line.id}:`)) return true;
  if (!line.externalId) return false;
  return idempotencyKey.startsWith(`stmt:${line.financialAccountId}:${line.externalId}:`);
}

/** Título que volta a ficar em aberto quando a baixa errada é desfeita. */
export function reopenReceivable(
  receivable: { amount: number; openAmount: number },
  refunded: number,
) {
  const open = Math.min(cents(receivable.amount), cents(receivable.openAmount) + cents(refunded)) / 100;
  return {
    openAmount: open,
    status: cents(open) >= cents(receivable.amount) ? ("OPEN" as const) : ("PARTIALLY_PAID" as const),
  };
}

/** Título escolhido depois de receber o Pix (pode ficar parcial). */
export function settleReceivable(
  receivable: { openAmount: number },
  received: number,
) {
  const open = (cents(receivable.openAmount) - cents(received)) / 100;
  if (open < 0) return null;
  return {
    openAmount: open,
    status: open === 0 ? ("PAID" as const) : ("PARTIALLY_PAID" as const),
  };
}
