import { isValidPartnerRequestedReadyDate } from "./partner-ready-date";

/**
 * Data de pagamento escolhida no pedido do parceiro (em vez de "à vista na
 * emissão da NF-e"). Vale a partir de amanhã (horário de Brasília) e até
 * 1 ano. Vira a condição do pedido: "Pagamento em dd/mm/aaaa".
 */
export function partnerPaymentDateTerms(value: unknown, now = new Date()): { date: string; terms: string } {
  const date = String(value ?? "").trim();
  if (!isValidPartnerRequestedReadyDate(date)) throw new Error("Informe uma data de pagamento válida.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  const days = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  if (days < 1) throw new Error("A data de pagamento precisa ser depois de hoje.");
  if (days > 365) throw new Error("A data de pagamento pode ser de no máximo 1 ano.");
  const [y, m, d] = date.split("-");
  return { date, terms: `Pagamento em ${d}/${m}/${y}` };
}
