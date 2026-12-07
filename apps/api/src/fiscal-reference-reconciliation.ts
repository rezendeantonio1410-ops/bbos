/** Only repair the reference of the very same already-authorized Bling document. */
export function canReconcileFiscalReference(match: any, row: any) {
  const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");
  return Boolean(match && row.status === "AUTHORIZED" && match.status === "AUTHORIZED"
    && match.direction === "OUTBOUND" && match.externalProvider === "BLING"
    && String(match.externalId) === row.externalId && String(match.number) !== row.number
    && row.accessKey?.length === 44 && [11,14].includes(digits(match.recipientTaxId).length)
    && digits(match.recipientTaxId) === row.recipientTaxId
    && Number.isFinite(Number(match.totalAmount))
    && Math.abs(Number(match.totalAmount) - row.amount) < 0.005);
}
