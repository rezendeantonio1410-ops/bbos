/**
 * Corrections to approved green-coffee purchases are deliberate administrative
 * actions, not a way to rewrite paid, accepted, received, or invoiced purchases.
 */
export type ApprovedPurchaseValueCorrection = {
  expectedTotalValue: number;
  totalValue: number;
  reason: string;
  /** Quantidade de volumes (sacas) corrigida; ausente quando só o valor muda. */
  expectedVolumeQuantity?: number;
  volumeQuantity?: number;
};

function volumes(input: unknown, label: string): number {
  if (typeof input !== "number" || !Number.isInteger(input) || input < 1 || input > 100_000) {
    throw new Error(`${label} deve ser um número inteiro de volumes (1 ou mais).`);
  }
  return input;
}

function exactCents(input: unknown, label: string): number {
  if (typeof input !== "number" || !Number.isFinite(input) || input <= 0 ||
      input > 100_000_000 || Math.abs(Math.round(input * 100) - input * 100) > 0.000001) {
    throw new Error(`${label} deve ser um valor positivo com duas casas decimais.`);
  }
  return Math.round(input * 100);
}

export function parseApprovedPurchaseValueCorrection(body: unknown): ApprovedPurchaseValueCorrection {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Correção inválida.");
  const data = body as Record<string, unknown>;
  if (Object.keys(data).some(key => !["expectedTotalValue", "totalValue", "reason", "expectedVolumeQuantity", "volumeQuantity"].includes(key))) {
    throw new Error("Campos não permitidos na correção.");
  }
  const oldCents = exactCents(data.expectedTotalValue, "Valor anterior");
  const newCents = exactCents(data.totalValue, "Novo valor");
  const hasVolumes = data.volumeQuantity !== undefined || data.expectedVolumeQuantity !== undefined;
  const oldVolumes = hasVolumes ? volumes(data.expectedVolumeQuantity, "Quantidade anterior") : undefined;
  const newVolumes = hasVolumes ? volumes(data.volumeQuantity, "Nova quantidade") : undefined;
  const volumesChanged = hasVolumes && oldVolumes !== newVolumes;
  if (oldCents === newCents && !volumesChanged) throw new Error("A quantidade ou o valor corrigido deve ser diferente do anterior.");
  if (typeof data.reason !== "string" || data.reason.trim().length < 10 || data.reason.trim().length > 500) {
    throw new Error("Informe uma justificativa de 10 a 500 caracteres.");
  }
  return {
    expectedTotalValue: oldCents / 100,
    totalValue: newCents / 100,
    reason: data.reason.trim(),
    ...(volumesChanged ? { expectedVolumeQuantity: oldVolumes, volumeQuantity: newVolumes } : {}),
  };
}

export function approvedPurchaseCorrectionEligible(purchase: {
  approvalStatus: string;
  status: string;
  externalAcceptanceStatus: string;
  operationalStatus: string;
  paymentTermType: string;
  currency: string;
  brokerCommissionAmount: unknown;
  pricePerBag: unknown;
}): boolean {
  return purchase.approvalStatus === "APPROVED" &&
    purchase.status === "CONFIRMED" &&
    purchase.externalAcceptanceStatus === "NOT_SENT" &&
    purchase.operationalStatus === "AWAITING_DELIVERY" &&
    // Pagamento único (à vista ou data fixa); a parcela única é conferida na correção.
    (purchase.paymentTermType === "CASH" || purchase.paymentTermType === "FIXED_DATE") &&
    purchase.currency === "BRL" &&
    purchase.brokerCommissionAmount == null &&
    purchase.pricePerBag == null;
}

export type PurchaseFiscalAllocation = {
  allocationType: string;
  direction: string;
  status: string;
  matchStatus: string;
  totalAmount: number;
};

/**
 * If an inbound NF-e has already been linked, an approved value correction
 * is allowed only when it reconciles the purchase total to that exact invoice.
 * Never alter fiscal documents or silently mark them matched.
 */
export function approvedPurchaseFiscalCorrectionEligible(
  allocations: PurchaseFiscalAllocation[],
  correctedTotal: number,
): boolean {
  if (allocations.length === 0) return true;
  if (allocations.length !== 1) return false;
  const invoice = allocations[0]!;
  return invoice.allocationType === "GREEN_COFFEE_PURCHASE" &&
    invoice.direction === "INBOUND" &&
    invoice.status === "AUTHORIZED" &&
    invoice.matchStatus === "DIVERGENT" &&
    Number.isFinite(invoice.totalAmount) &&
    Math.round(invoice.totalAmount * 100) === Math.round(correctedTotal * 100);
}

/**
 * Committed installments now create their payable right away (Financeiro).
 * That payable may follow the correction only while it is untouched: open,
 * nothing paid, full amount still open and equal to the old purchase value.
 */
export function linkedPayableCorrectable(
  payable: { status: string; amount: unknown; openAmount: unknown; payments: number } | null,
  previousTotal: number,
): boolean {
  if (!payable) return true;
  const cents = (value: unknown) => Math.round(Number(value) * 100);
  return payable.status === "OPEN" &&
    payable.payments === 0 &&
    cents(payable.amount) === cents(previousTotal) &&
    cents(payable.openAmount) === cents(previousTotal);
}
