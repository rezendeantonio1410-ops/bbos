/**
 * Pix que entrou pelo extrato antes do pedido existir fica como "entrada
 * avulsa" (venda sem pedido). Quando o pedido aparece, estas entradas do mesmo
 * cliente que somam o valor em aberto podem virar a baixa do pedido.
 */
import { sameTaxId } from "./statement-matching";

export type LooseIncome = { id: string; amount: number; occurredAt: string; description: string };
export type ReceivableOwner = { taxId: string; names: string[] };

const words = (value: string) =>
  new Set(
    value
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter((t) => t.length > 2 && !["LTDA", "EIRELI", "DOS", "DAS", "DE"].includes(t)),
  );

/** "Extrato bancário · NOME · CNPJ/CPF 123" → nome e documento do pagador. */
export function looseIncomePayer(description: string) {
  const parts = description.split(" · ");
  const taxId = /CNPJ\/CPF\s+([0-9A-Za-z]+)/.exec(description)?.[1] ?? "";
  return { name: parts.length >= 2 ? parts[1]!.trim() : "", taxId: taxId === "-" ? "" : taxId.toUpperCase() };
}

/** Mesmo documento, ou nome com pelo menos dois sobrenomes/palavras iguais (uma, se o nome tiver uma só). */
export function paidByOwner(income: LooseIncome, owner: ReceivableOwner) {
  const payer = looseIncomePayer(income.description);
  if (owner.taxId && payer.taxId) return sameTaxId(owner.taxId, payer.taxId);
  const payerWords = words(payer.name);
  return owner.names.some((name) => {
    const own = words(name);
    const common = [...own].filter((w) => payerWords.has(w)).length;
    return own.size > 0 && common >= Math.min(2, own.size);
  });
}

const cents = (v: number) => Math.round(v * 100);

/** Entradas do cliente que somam exatamente o valor em aberto (as mais próximas da data primeiro). */
export function pickLooseIncomes(incomes: LooseIncome[], owner: ReceivableOwner, openAmount: number, around: string): LooseIncome[] {
  const target = cents(openAmount);
  const pool = incomes
    .filter((i) => i.amount > 0 && paidByOwner(i, owner))
    .sort((a, b) => Math.abs(Date.parse(a.occurredAt) - Date.parse(around)) - Math.abs(Date.parse(b.occurredAt) - Date.parse(around)))
    .slice(0, 14);
  let best: LooseIncome[] | null = null;
  const walk = (start: number, chosen: LooseIncome[], sum: number) => {
    if (sum === target) {
      if (!best || chosen.length < best.length) best = [...chosen];
      return;
    }
    for (let i = start; i < pool.length; i++) {
      const next = sum + cents(pool[i]!.amount);
      if (next > target) continue;
      chosen.push(pool[i]!);
      walk(i + 1, chosen, next);
      chosen.pop();
    }
  };
  if (target > 0) walk(0, [], 0);
  return best ?? [];
}
