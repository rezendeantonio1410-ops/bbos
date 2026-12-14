/**
 * Entrega em mãos com etiqueta comprada.
 *
 * Um pedido do Melhor Envio só pode ser concluído "por outro meio" enquanto o
 * pacote não foi entregue à transportadora. Etiqueta comprada e não postada
 * não prende o pedido: fica marcada como não usada para cancelar no Melhor
 * Envio e receber o crédito.
 */
export type CarrierShipmentSnapshot = {
  status?: string | null;
  postedAt?: Date | string | null;
  carrierPostedAt?: string | null;
};

const POSTED_STATUSES = new Set([
  "POSTED",
  "SHIPPED",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
]);

export function shipmentWasPosted(shipment: CarrierShipmentSnapshot | null | undefined): boolean {
  if (!shipment) return false;
  if (shipment.postedAt) return true;
  if (shipment.carrierPostedAt && String(shipment.carrierPostedAt).trim()) return true;
  return POSTED_STATUSES.has(String(shipment.status ?? "").toUpperCase());
}
