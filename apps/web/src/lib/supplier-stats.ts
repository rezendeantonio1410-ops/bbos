/** Números de cada fornecedor a partir das compras de café verde (lista de compras). */
export type SupplierPurchase = {
  id: string;
  purchaseNumber: string;
  approvalStatus: string;
  operationalStatus: string;
  contractedWeightKg: number;
  totalValue: number;
  harvest?: string;
  purchasedAt?: string;
  createdAt?: string;
  expectedAt?: string | null;
  minimumScore?: number | string | null;
  variety?: string | null;
  supplier?: { id?: string; name?: string } | null;
  supplierId?: string;
  receipts?: Array<{ confirmedAt?: string | null; netWeightKg?: number | string }>;
};

export type SupplierStats = {
  purchases: SupplierPurchase[];
  count: number;
  kg: number;
  value: number;
  pricePerKg: number | null;
  avgScore: number | null;
  onTimePercent: number | null;
  lastAt: string | null;
};

const cancelled = (p: SupplierPurchase) => p.approvalStatus === "REJECTED" || p.operationalStatus === "CANCELLED" || p.approvalStatus === "DRAFT";

export function supplierStats(all: SupplierPurchase[], supplierId: string): SupplierStats {
  const purchases = all.filter((p) => (p.supplier?.id ?? p.supplierId) === supplierId).sort((a, b) => (b.purchasedAt ?? b.createdAt ?? "").localeCompare(a.purchasedAt ?? a.createdAt ?? ""));
  const valid = purchases.filter((p) => !cancelled(p));
  const kg = valid.reduce((s, p) => s + Number(p.contractedWeightKg), 0);
  const value = valid.reduce((s, p) => s + Number(p.totalValue), 0);
  const scored = valid.filter((p) => p.minimumScore != null && Number(p.minimumScore) > 0);
  // No prazo: primeira entrada até o dia previsto (só compras com previsão e já recebidas).
  const timed = valid.filter((p) => p.expectedAt && p.receipts?.some((r) => r.confirmedAt));
  const onTime = timed.filter((p) => {
    const first = p.receipts!.map((r) => r.confirmedAt!).filter(Boolean).sort()[0]!;
    return first.slice(0, 10) <= p.expectedAt!.slice(0, 10);
  });
  return {
    purchases,
    count: valid.length,
    kg,
    value,
    pricePerKg: kg > 0 ? value / kg : null,
    avgScore: scored.length ? scored.reduce((s, p) => s + Number(p.minimumScore), 0) / scored.length : null,
    onTimePercent: timed.length ? Math.round((onTime.length / timed.length) * 100) : null,
    lastAt: valid[0]?.purchasedAt ?? valid[0]?.createdAt ?? null,
  };
}
