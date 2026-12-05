/**
 * Café torrado a granel por torra (ordem de produção): quanto entrou, quanto já
 * foi usado em pedidos, quanto está reservado (e para qual pedido) e quanto
 * está livre. O histórico agrupa as saídas por pedido.
 */
export type RoastedLotRow = {
  opId: string;
  opCode: string;
  coffeeName: string;
  purpose: string | null;
  lineName: string;
  lineCode: string;
  lineSortOrder: number | null;
  producedAt: string;
  producedKg: number;
  availableKg: number;
  reservedKg: number;
};

export type RoastedReservationRow = {
  opId: string;
  orderId: string;
  orderCode: string;
  customerName: string | null;
  kg: number;
};

export type RoastedMovementRow = {
  opId: string;
  type: string;
  kg: number;
  occurredAt: string;
  orderId: string | null;
  orderCode: string | null;
  reason: string | null;
};

export type RoastedLotStatus = "FREE" | "RESERVED" | "USED_UP";

export type RoastedHistoryEntry = {
  kind: "ROAST_IN" | "USED" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT";
  kg: number;
  at: string;
  orderId: string | null;
  orderCode: string | null;
  reason: string | null;
};

export type RoastedLot = {
  id: string;
  code: string;
  coffeeName: string;
  purpose: string | null;
  lineName: string;
  lineCode: string;
  roastedAt: string;
  producedKg: number;
  usedKg: number;
  physicalKg: number;
  reservedKg: number;
  freeKg: number;
  status: RoastedLotStatus;
  reservations: Array<{ orderId: string; orderCode: string; customerName: string | null; kg: number }>;
  history: RoastedHistoryEntry[];
};

export type RoastedLine = { lineCode: string; lineName: string; physicalKg: number; reservedKg: number; freeKg: number; lots: number };

const kg = (value: number) => Math.round(Number(value || 0) * 1000) / 1000;

export function buildRoastedLots(
  lotRows: RoastedLotRow[],
  reservationRows: RoastedReservationRow[],
  movementRows: RoastedMovementRow[],
): { lots: RoastedLot[]; lines: RoastedLine[]; totals: { physicalKg: number; reservedKg: number; freeKg: number; lotsWithBalance: number } } {
  const byOp = new Map<string, RoastedLot & { sortOrder: number }>();
  for (const row of lotRows) {
    const current = byOp.get(row.opId) ?? {
      id: row.opId,
      code: row.opCode,
      coffeeName: row.coffeeName,
      purpose: row.purpose,
      lineName: row.lineName,
      lineCode: row.lineCode,
      sortOrder: Number(row.lineSortOrder ?? 999),
      roastedAt: row.producedAt,
      producedKg: 0,
      usedKg: 0,
      physicalKg: 0,
      reservedKg: 0,
      freeKg: 0,
      status: "USED_UP" as RoastedLotStatus,
      reservations: [],
      history: [],
    };
    current.producedKg = kg(current.producedKg + Number(row.producedKg));
    current.physicalKg = kg(current.physicalKg + Number(row.availableKg));
    current.reservedKg = kg(current.reservedKg + Math.min(Number(row.reservedKg), Number(row.availableKg)));
    if (row.producedAt < current.roastedAt) current.roastedAt = row.producedAt;
    byOp.set(row.opId, current);
  }

  for (const row of reservationRows) {
    const lot = byOp.get(row.opId);
    if (!lot || Number(row.kg) <= 0.0005) continue;
    const same = lot.reservations.find((item) => item.orderId === row.orderId);
    if (same) same.kg = kg(same.kg + Number(row.kg));
    else lot.reservations.push({ orderId: row.orderId, orderCode: row.orderCode, customerName: row.customerName, kg: kg(row.kg) });
  }

  const sortedMovements = [...movementRows].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  for (const row of sortedMovements) {
    const lot = byOp.get(row.opId);
    if (!lot) continue;
    const kind: RoastedHistoryEntry["kind"] =
      row.type === "ROAST_IN" ? "ROAST_IN" : row.type === "ADJUSTMENT_IN" ? "ADJUSTMENT_IN" : row.type === "ADJUSTMENT_OUT" ? "ADJUSTMENT_OUT" : "USED";
    // Entradas da mesma torra e saídas do mesmo pedido viram uma linha só.
    const same = lot.history.find((entry) => entry.kind === kind && (kind === "ROAST_IN" || (kind === "USED" && entry.orderId === row.orderId)));
    if (same) same.kg = kg(same.kg + Number(row.kg));
    else lot.history.push({ kind, kg: kg(row.kg), at: row.occurredAt, orderId: row.orderId, orderCode: row.orderCode, reason: kind.startsWith("ADJUSTMENT") ? row.reason : null });
  }

  const lots = [...byOp.values()].map(({ sortOrder: _sortOrder, ...lot }) => {
    const freeKg = kg(Math.max(0, lot.physicalKg - lot.reservedKg));
    return {
      ...lot,
      usedKg: kg(Math.max(0, lot.producedKg - lot.physicalKg)),
      freeKg,
      status: (freeKg > 0.0005 ? "FREE" : lot.physicalKg > 0.0005 ? "RESERVED" : "USED_UP") as RoastedLotStatus,
    };
  });
  lots.sort((a, b) => b.roastedAt.localeCompare(a.roastedAt) || a.code.localeCompare(b.code));

  const lineMap = new Map<string, RoastedLine & { sortOrder: number }>();
  for (const op of byOp.values()) {
    const lot = lots.find((item) => item.id === op.id)!;
    const line = lineMap.get(lot.lineCode) ?? { lineCode: lot.lineCode, lineName: lot.lineName, physicalKg: 0, reservedKg: 0, freeKg: 0, lots: 0, sortOrder: op.sortOrder };
    line.physicalKg = kg(line.physicalKg + lot.physicalKg);
    line.reservedKg = kg(line.reservedKg + lot.reservedKg);
    line.freeKg = kg(line.freeKg + lot.freeKg);
    if (lot.physicalKg > 0.0005) line.lots += 1;
    lineMap.set(lot.lineCode, line);
  }
  const lines = [...lineMap.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.lineName.localeCompare(b.lineName))
    .map(({ sortOrder: _sortOrder, ...line }) => line);

  return {
    lots,
    lines,
    totals: {
      physicalKg: kg(lots.reduce((sum, lot) => sum + lot.physicalKg, 0)),
      reservedKg: kg(lots.reduce((sum, lot) => sum + lot.reservedKg, 0)),
      freeKg: kg(lots.reduce((sum, lot) => sum + lot.freeKg, 0)),
      lotsWithBalance: lots.filter((lot) => lot.physicalKg > 0.0005).length,
    },
  };
}
