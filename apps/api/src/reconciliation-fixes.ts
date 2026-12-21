/**
 * Acertos sugeridos da conciliação: pagamentos que estão no lugar errado e que
 * o sistema já sabe consertar. Não grava nada; cada acerto diz qual linha do
 * extrato mexer e o que mandar para "Pago por terceiro" (group-payer).
 *
 * 1. MANUAL: o Pix do extrato deu baixa num pedido, mas é o mesmo Pix que foi
 *    confirmado à mão em outro pedido do mesmo cliente (dinheiro contado duas vezes).
 * 2. INSTALLMENT: entrada lançada como "Venda sem pedido" (ou sem pedido) que
 *    cabe num pedido em aberto do mesmo cliente: é parcela desse pedido.
 * 3. RELINK: linha solta com "Desfazer" cuja baixa no pedido continuou lá.
 *
 * A ordem importa: mover o Pix duplicado devolve valor em aberto ao pedido
 * antigo, e é esse valor que a parcela seguinte usa.
 */
import { sameTaxId, strongName } from "./statement-matching";

export type FixLine = {
  id: string;
  amount: number;
  occurredAt: string; // AAAA-MM-DD (dia do banco)
  status: string;
  taxId: string;
  counterparty: string;
  current: Array<{ receivableId: string; label: string; amount: number }>;
  /** Lançada como "Venda sem pedido", sem baixa em pedido. */
  loose: boolean;
  relink?: { label: string; customer?: string | null } | null;
};
/** Quem pode ter pago: o cliente, o pagador do pedido e o parceiro que criou o pedido no portal. */
export type Payer = { taxId: string; name: string };
export type FixManual = { paymentId: string; receivableId: string; label: string; customer: string; taxId: string; payers?: Payer[]; amount: number; paidAt: string };
export type FixReceivable = { id: string; label: string; customer: string; taxId: string; payers?: Payer[]; open: number; total: number; dueDate: string };

export type Fix = {
  itemId: string;
  kind: "MANUAL" | "INSTALLMENT" | "RELINK";
  body: { paymentId: string } | { receivableId: string } | { relink: true };
  customer: string;
  title: string;
  detail: string;
  /** Linha que precisa ser corrigida antes desta. */
  after?: string;
};

const cents = (value: number) => Math.round(value * 100);
const days = (a: string, b: string) => Math.abs((Date.parse(a) - Date.parse(b)) / 86_400_000);
const brl = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value).replace(/\u00a0/g, " ");
const day = (iso: string) => iso.slice(0, 10).split("-").reverse().slice(0, 2).join("/");
const samePayer = (line: FixLine, taxId: string, name: string, others: Payer[] = []) =>
  [{ taxId, name }, ...others].some((payer) =>
    line.taxId && payer.taxId ? sameTaxId(line.taxId, payer.taxId) : Boolean(payer.name) && strongName(payer.name, line.counterparty));

export function planFixes(input: { lines: FixLine[]; manual: FixManual[]; receivables: FixReceivable[] }): Fix[] {
  const fixes: Fix[] = [];
  const used = new Set<string>();
  const open = new Map(input.receivables.map((r) => [r.id, r.open]));
  /** Quem devolveu valor em aberto a cada título (para a parcela esperar o acerto). */
  const freedBy = new Map<string, string>();

  // 1. Pix do extrato que é o mesmo confirmado à mão em outro pedido.
  for (const manual of input.manual) {
    const candidates = input.lines.filter(
      (line) =>
        !used.has(line.id) &&
        line.status !== "IGNORED" &&
        cents(line.amount) === cents(manual.amount) &&
        days(line.occurredAt, manual.paidAt) <= 7 &&
        !line.current.some((c) => c.receivableId === manual.receivableId) &&
        samePayer(line, manual.taxId, manual.customer, manual.payers),
    );
    if (candidates.length !== 1) continue; // nenhum ou ambíguo: não chuta
    const line = candidates[0]!;
    used.add(line.id);
    const where = line.current.map((c) => c.label).join(", ");
    let title: string;
    let detail = `O ${manual.label} foi confirmado à mão com o mesmo valor.`;
    if (line.current.length) {
      title = `Pix de ${brl(line.amount)} (${day(line.occurredAt)}) está no ${where}, mas é do ${manual.label}`;
      detail += ` Hoje o dinheiro está contado duas vezes. → mover para o ${manual.label}`;
      const effects: string[] = [];
      for (const c of line.current) {
        if (!open.has(c.receivableId)) continue;
        const next = (open.get(c.receivableId) ?? 0) + c.amount;
        open.set(c.receivableId, next);
        freedBy.set(c.receivableId, line.id);
        effects.push(`o ${c.label} passa a faltar ${brl(next)}`);
      }
      detail += effects.length ? `; ${effects.join("; ")}.` : ".";
    } else if (line.loose) {
      title = `Pix de ${brl(line.amount)} (${day(line.occurredAt)}) entrou como “Venda sem pedido”, mas é do ${manual.label}`;
      detail += " Hoje ele aparece duas vezes no caixa. → ligar a linha ao pagamento do pedido.";
    } else {
      title = `Pix de ${brl(line.amount)} (${day(line.occurredAt)}) está pendente, mas é do ${manual.label}`;
      detail += " → ligar a linha ao pagamento que já está no pedido.";
    }
    fixes.push({ itemId: line.id, kind: "MANUAL", body: { paymentId: manual.paymentId }, customer: manual.customer, title, detail });
  }

  // 2. Entrada sem pedido que é parcela de um pedido em aberto do mesmo cliente.
  for (const line of input.lines) {
    if (used.has(line.id) || line.relink || line.current.length) continue;
    if (!line.loose && line.status === "MATCHED") continue;
    if (line.status === "IGNORED") continue;
    const fits = input.receivables
      .filter((r) => (open.get(r.id) ?? 0) > 0 && cents(open.get(r.id)!) >= cents(line.amount) && samePayer(line, r.taxId, r.customer, r.payers))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const exact = fits.filter((r) => cents(open.get(r.id)!) === cents(line.amount));
    const target = exact[0] ?? (fits.length === 1 ? fits[0] : undefined);
    if (!target) continue;
    used.add(line.id);
    const before = open.get(target.id)!;
    const left = Math.round((before - line.amount) * 100) / 100;
    open.set(target.id, left);
    const what = line.loose ? "entrou como “Venda sem pedido”" : "está sem pedido";
    const parcel = cents(line.amount) < cents(target.total) ? `É parcela do ${target.label} (${brl(target.total)} no total).` : `É o pagamento do ${target.label}.`;
    fixes.push({
      itemId: line.id,
      kind: "INSTALLMENT",
      body: { receivableId: target.id },
      customer: target.customer,
      title: `Pix de ${brl(line.amount)} (${day(line.occurredAt)}) ${what}`,
      detail: `${parcel} → dar baixa no ${target.label}, ${cents(left) === 0 ? "que fica pago" : `que fica faltando ${brl(left)}`}.`,
      after: freedBy.get(target.id),
    });
  }

  // 3. Linha solta cuja baixa continua no pedido.
  for (const line of input.lines) {
    if (used.has(line.id) || !line.relink) continue;
    used.add(line.id);
    fixes.push({
      itemId: line.id,
      kind: "RELINK",
      body: { relink: true },
      customer: line.relink.customer || line.counterparty,
      title: `Pix de ${brl(line.amount)} (${day(line.occurredAt)}) está pendente, mas o ${line.relink.label} continua pago`,
      detail: `A linha foi solta com “Desfazer” e o pagamento ficou no pedido. → religar ao ${line.relink.label}.`,
    });
  }
  return fixes;
}
