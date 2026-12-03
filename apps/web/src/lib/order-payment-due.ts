// Situação do recebimento de um pedido ainda não pago, para a coluna "Pagamento".
// Cor com significado: vencido (vermelho), vence hoje ou em até 7 dias
// (amarelo) e vencimento ainda longe (cinza, sem alarme).
export type OrderPaymentDue = {
  label: string;
  tone: "overdue" | "today" | "soon" | "later";
  days: number;
};

function utcDay(value: Date) {
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
}

function localDay(value: Date) {
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
}

export function orderPaymentDue(
  dueDate: string | null | undefined,
  now = new Date(),
): OrderPaymentDue | null {
  if (!dueDate) return null;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return null;
  // O vencimento é gravado como data (meia-noite UTC); "hoje" é o dia local.
  const days = Math.round((utcDay(due) - localDay(now)) / 86_400_000);
  if (days < 0) return { label: `Vencido há ${-days} ${days === -1 ? "dia" : "dias"}`, tone: "overdue", days };
  if (days === 0) return { label: "Vence hoje", tone: "today", days };
  if (days <= 7) return { label: days === 1 ? "Vence amanhã" : `Vence em ${days} dias`, tone: "soon", days };
  const sameYear = due.getUTCFullYear() === now.getFullYear();
  const date = due.toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit", ...(sameYear ? {} : { year: "numeric" }) });
  return { label: `Vence ${date}`, tone: "later", days };
}
