/**
 * Conta da embalagem automática de um item de pedido (sem gravar nada).
 *
 * O café torrado reservado para o item vira pacotes. Se o estoque de pacotes
 * não cobre o item (por exemplo, pacotes embalados para ele foram entregues a
 * outro pedido), a reserva de café torrado é ampliada para embalar o que
 * falta, sem nova torra quando a linha tem saldo.
 */
export type AutoPackInput = {
  quantity: number;
  /** Pacotes já reservados para este item (reserva ativa). */
  reservedUnits: number;
  onHand: number;
  reservedQuantity: number;
  packageWeightG: number;
  /** Reserva de café torrado do item, em qualquer situação. */
  bulk: { packageQuantity: number; requestedKg: number; status: string } | null;
  /** Pacotes e kg já embalados para este item pela embalagem automática. */
  packedPackages: number;
  packedKg: number;
};

export type AutoPackStep = {
  /** Pacotes a mais que precisam entrar na reserva de café torrado. */
  topUpPackages: number;
  topUpKg: number;
  /** Pacotes que ainda faltam embalar com a reserva atual. */
  packagesToCreate: number;
  kgToCreate: number;
  /** Quanto somar à reserva de pacotes do item. */
  reserveIncrement: number;
};

const OPEN = ["PENDING", "PARTIAL", "RESERVED"];
const kg = (value: number) => Math.round(value * 1000) / 1000;

export function autoPackStep(input: AutoPackInput): AutoPackStep {
  const bulk = input.bulk;
  const open = bulk && OPEN.includes(bulk.status);
  const packagesToCreate = open ? Math.max(0, bulk.packageQuantity - input.packedPackages) : 0;
  const kgToCreate = packagesToCreate > 0 ? kg(Math.max(0, bulk!.requestedKg - input.packedKg)) : 0;
  const reserveIncrement = Math.max(0, input.quantity - input.reservedUnits);
  const available = Math.max(0, input.onHand - input.reservedQuantity);
  const canTopUp = bulk !== null && bulk.status !== "RELEASED";
  const topUpPackages = canTopUp ? Math.max(0, reserveIncrement - available - packagesToCreate) : 0;
  return {
    topUpPackages,
    topUpKg: kg((topUpPackages * input.packageWeightG) / 1000),
    packagesToCreate,
    kgToCreate,
    reserveIncrement,
  };
}

/** Chave única por embalagem: a primeira mantém a chave antiga. */
export function autoPackKey(itemId: string, packedPackages: number, totalPackages: number) {
  return packedPackages > 0 ? `SALES_ORDER_AUTO_PACK:${itemId}:${totalPackages}` : `SALES_ORDER_AUTO_PACK:${itemId}`;
}
