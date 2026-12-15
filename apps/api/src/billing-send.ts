/** Envio da cobrança pelo vendedor: link de WhatsApp e e-mail mascarado. Funções puras. */

const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const day = (date: Date) =>
  date.toLocaleDateString("pt-BR", { timeZone: "UTC" });

/** Celular brasileiro em formato wa.me (55 + DDD + número), ou null se não der para usar. */
export function whatsappNumber(phone: unknown): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const local = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.length < 10 || local.length > 11) return null;
  return `55${local}`;
}

export function maskEmail(email: string): string {
  const [user = "", domain = ""] = email.split("@");
  return domain ? `${user.slice(0, 2)}***@${domain}` : "***";
}

export function billingWhatsappText(input: {
  customerName: string;
  orderCode: string;
  invoiceNumber: string | null;
  openCents: number;
  dueDate: Date;
  pix: string;
  today?: string;
  pdfUrl?: string | null;
}): string {
  const first = input.customerName.trim().split(/\s+/)[0] ?? "";
  const hello = first ? `Olá, ${first}!` : "Olá!";
  const due = day(input.dueDate);
  const overdue = input.dueDate.toISOString().slice(0, 10) < (input.today ?? new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10));
  const nf = input.invoiceNumber ? ` (NF ${input.invoiceNumber})` : "";
  return [
    `${hello} Segue a cobrança do pedido ${input.orderCode}${nf} da Bispo Coffees.`,
    `Valor em aberto: ${money(input.openCents)} · ${overdue ? "venceu em" : "vencimento"} ${due}.`,
    "",
    ...(input.pdfUrl ? [`Fatura em PDF: ${input.pdfUrl}`, ""] : []),
    "Pix copia e cola:",
    input.pix,
    "",
    "Se já pagou, pode desconsiderar. Obrigado!",
  ].join("\n");
}

export function whatsappUrl(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
