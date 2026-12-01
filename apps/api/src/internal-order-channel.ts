import { BadRequestException } from "@nestjs/common";

type InternalPriceChannel = {
  salesChannelId: string;
  salesChannelType: string;
  currency: string;
};
const domesticTypes = new Set(["B2B", "DISTRIBUIDOR", "CAFETERIA", "ESCRITORIO", "OUTRO"]);

/** The order has one commercial origin; each line keeps its own validated price table. */
export function mergeInternalOrderChannel(
  current: InternalPriceChannel | undefined,
  incoming: InternalPriceChannel,
  customerSegment?: string | null,
): InternalPriceChannel {
  if (!current) return incoming;
  const currency = (channel: InternalPriceChannel) => channel.currency.trim().toUpperCase();
  if (currency(current) !== currency(incoming)) throw new BadRequestException("Os itens do pedido precisam usar a mesma moeda.");
  if (current.salesChannelId === incoming.salesChannelId) return current;
  if (currency(current) !== "BRL" || !domesticTypes.has(current.salesChannelType) || !domesticTypes.has(incoming.salesChannelType)) {
    throw new BadRequestException("Tabelas de exportação, moeda estrangeira ou plataforma precisam ficar em pedidos separados.");
  }
  const segment = String(customerSegment ?? "").toLowerCase();
  const preferred = segment.includes("distrib") ? "DISTRIBUIDOR" : segment.includes("cafeter") ? "CAFETERIA" : segment.includes("escrit") ? "ESCRITORIO" : "B2B";
  if (current.salesChannelType === preferred && incoming.salesChannelType !== preferred) return current;
  if (incoming.salesChannelType === preferred && current.salesChannelType !== preferred) return incoming;
  return current.salesChannelId.localeCompare(incoming.salesChannelId) <= 0 ? current : incoming;
}
