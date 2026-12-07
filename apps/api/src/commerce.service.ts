import { CUSTOMER_PRICE_TABLES, customerPriceTableLabel } from "@bbos/shared";
import {
  BadRequestException,
  Injectable,
  type OnModuleDestroy,
} from "@nestjs/common";
import {
  prisma,
  SalesChannelType,
  SalesOrderStatus,
} from "@bbos/database";

@Injectable()
export class CommerceService implements OnModuleDestroy {
  readonly database = prisma;
  onModuleDestroy() {
    return this.database.$disconnect();
  }

  async listChannels(companyId?: string) {
    const channels = await this.database.salesChannel.findMany({
      where: { companyId, active: true },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });
    return channels.map(channel => ({...channel, name: CUSTOMER_PRICE_TABLES.some(table => table[0] === channel.code) ? customerPriceTableLabel(channel.code) : channel.name}));
  }

  async multichannel(companyId: string) {
    const rows = await this.database.$queryRawUnsafe<any[]>(
      `SELECT sc.id, sc.code, sc.name, sc.type, sc.currency, sc.active,
              sc."platformCode", sc."connectionStatus", sc."externalAccountId",
              sc."commissionPercent", sc."fixedFee", sc."fulfillmentMode", sc."lastSyncedAt",
              COUNT(so.id) FILTER (WHERE so.status NOT IN ('DRAFT','CANCELLED'))::int AS orders,
              COUNT(so.id) FILTER (WHERE so.status IN ('CONFIRMED','RESERVED','PICKING','READY_TO_SHIP'))::int AS pending,
              COALESCE(SUM(COALESCE(so."channelGrossAmount", so."totalAmount"))
                FILTER (WHERE so.status NOT IN ('DRAFT','CANCELLED')), 0) AS "grossRevenue",
              COALESCE(SUM(so."channelFeeAmount")
                FILTER (WHERE so.status NOT IN ('DRAFT','CANCELLED')), 0) AS fees,
              COALESCE(SUM(so."channelFreightAmount")
                FILTER (WHERE so.status NOT IN ('DRAFT','CANCELLED')), 0) AS freight,
              COALESCE(SUM(COALESCE(
                so."channelNetAmount",
                so."totalAmount" - so."channelFeeAmount" - so."channelFreightAmount"
              )) FILTER (WHERE so.status NOT IN ('DRAFT','CANCELLED')), 0) AS "netRevenue"
         FROM "SalesChannel" sc
         LEFT JOIN "SalesOrder" so
           ON so."salesChannelId"=sc.id AND so."companyId"=sc."companyId"
        WHERE sc."companyId"=$1 AND sc.active=true
          AND (sc.type='ECOMMERCE' OR sc."platformCode" IS NOT NULL)
        GROUP BY sc.id
        ORDER BY CASE sc."platformCode"
          WHEN 'BISPO_STORE' THEN 0
          WHEN 'MERCADO_LIVRE' THEN 1
          WHEN 'SHOPEE' THEN 2
          WHEN 'AMAZON' THEN 3
          ELSE 4 END, sc.name ASC`,
      companyId,
    );

    return rows.map((row) => ({
      ...row,
      orders: Number(row.orders ?? 0),
      pending: Number(row.pending ?? 0),
      grossRevenue: Number(row.grossRevenue ?? 0),
      fees: Number(row.fees ?? 0),
      freight: Number(row.freight ?? 0),
      netRevenue: Number(row.netRevenue ?? 0),
      commissionPercent:
        row.commissionPercent == null ? null : Number(row.commissionPercent),
      fixedFee: row.fixedFee == null ? null : Number(row.fixedFee),
    }));
  }

  async updateChannelConnection(
    companyId: string,
    id: string,
    input: {
      connectionStatus?: string;
      externalAccountId?: string | null;
      commissionPercent?: number | null;
      fixedFee?: number | null;
      fulfillmentMode?: string | null;
    },
  ) {
    const allowedStatuses = new Set([
      "NOT_CONNECTED",
      "PENDING",
      "CONNECTED",
      "ERROR",
      "PAUSED",
    ]);
    if (
      input.connectionStatus &&
      !allowedStatuses.has(input.connectionStatus)
    ) {
      throw new BadRequestException("Status de conexão inválido.");
    }
    if (
      input.commissionPercent != null &&
      (input.commissionPercent < 0 || input.commissionPercent > 100)
    ) {
      throw new BadRequestException("Percentual de comissão inválido.");
    }
    if (input.fixedFee != null && input.fixedFee < 0) {
      throw new BadRequestException("Tarifa fixa inválida.");
    }

    const channel = await this.database.salesChannel.findFirst({
      where: { id, companyId, active: true },
    });
    if (!channel)
      throw new BadRequestException("Canal de venda não encontrado.");

    return this.database.salesChannel.update({
      where: { id },
      data: {
        connectionStatus: input.connectionStatus,
        externalAccountId: input.externalAccountId,
        commissionPercent: input.commissionPercent,
        fixedFee: input.fixedFee,
        fulfillmentMode: input.fulfillmentMode,
      },
    });
  }

  async createChannel(input: {
    companyId: string;
    code: string;
    name: string;
    type: SalesChannelType;
    country?: string;
    currency?: string;
  }) {
    return this.database.salesChannel.create({
      data: { ...input, code: input.code.toUpperCase() },
    });
  }

  async listPrices(query: {
    companyId?: string;
    salesChannelId?: string;
    productVariantId?: string;
  }) {
    return this.database.productPrice.findMany({
      where: query,
      include: {
        salesChannel: true,
        productVariant: {
          include: { product: { include: { productLine: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async createPrice(input: {
    companyId: string;
    salesChannelId: string;
    productVariantId: string;
    currency: string;
    price: number;
    validFrom?: string;
    validUntil?: string;
  }) {
    if (input.price < 0)
      throw new BadRequestException("O preço não pode ser negativo.");
    const [channel, variant] = await Promise.all([
      this.database.salesChannel.findFirst({
        where: {
          id: input.salesChannelId,
          companyId: input.companyId,
          active: true,
        },
      }),
      this.database.productVariant.findFirst({
        where: { id: input.productVariantId, active: true },
        include: { product: { include: { productLine: true } } },
      }),
    ]);
    if (
      !channel ||
      !variant ||
      variant.product.productLine.companyId !== input.companyId
    )
      throw new BadRequestException("Canal ou SKU inválido para a empresa.");
    return this.database.productPrice.create({
      data: {
        companyId: input.companyId,
        salesChannelId: input.salesChannelId,
        productVariantId: input.productVariantId,
        currency: input.currency.toUpperCase(),
        price: input.price,
        validFrom: input.validFrom ? new Date(input.validFrom) : null,
        validUntil: input.validUntil ? new Date(input.validUntil) : null,
      },
    });
  }

  async dashboard(companyId?: string) {
    const ecommerceChannels = await this.database.salesChannel.findMany({
      where: { companyId, type: "ECOMMERCE", active: true },
      orderBy: { name: "asc" },
    });
    const ecommerceIds = ecommerceChannels.map((channel) => channel.id);
    const orders = await this.database.salesOrder.findMany({
      where: {
        companyId,
        orderType: "COMMERCIAL",
        salesChannelId: { in: ecommerceIds },
      },
      include: {
        items: { include: { productVariant: { include: { product: true } } } },
      },
      orderBy: { orderedAt: "desc" },
    });
    const confirmed = orders.filter(
      (order) =>
        order.status !== SalesOrderStatus.DRAFT &&
        order.status !== SalesOrderStatus.CANCELLED,
    );
    const onlineRevenue = confirmed.reduce(
      (sum, order) => sum + Number(order.totalAmount),
      0,
    );
    const pendingStatuses: SalesOrderStatus[] = [
      SalesOrderStatus.CONFIRMED,
      SalesOrderStatus.RESERVED,
      SalesOrderStatus.PICKING,
      SalesOrderStatus.READY_TO_SHIP,
    ];
    const pending = orders.filter((order) =>
      pendingStatuses.includes(order.status),
    );
    const now = Date.now();
    const last30 = confirmed.filter(
      (order) => now - order.orderedAt.getTime() <= 30 * 86400000,
    );
    const previous30 = confirmed.filter((order) => {
      const age = now - order.orderedAt.getTime();
      return age > 30 * 86400000 && age <= 60 * 86400000;
    });
    const products = Object.values(
      last30
        .flatMap((order) => order.items)
        .reduce<
          Record<
            string,
            {
              id: string;
              product: string;
              presentation: string;
              units: number;
              revenue: number;
            }
          >
        >((acc, item) => {
          const key = item.productVariantId;
          const entry =
            acc[key] ??
            (acc[key] = {
              id: key,
              product: item.productVariant.product.name,
              presentation: `${item.productVariant.netWeightGrams >= 1000 ? `${item.productVariant.netWeightGrams / 1000} kg` : `${item.productVariant.netWeightGrams} g`}`,
              units: 0,
              revenue: 0,
            });
          entry.units += item.quantity;
          entry.revenue += Number(item.totalAmount);
          return acc;
        }, {}),
    ).sort((a, b) => b.revenue - a.revenue);
    const history = Array.from({ length: 6 }, (_, index) => {
      const end = now - index * 5 * 86400000;
      const start = end - 5 * 86400000;
      const slice = confirmed.filter(
        (order) =>
          order.orderedAt.getTime() >= start && order.orderedAt.getTime() < end,
      );
      return {
        label: `${6 - index}`,
        value: slice.reduce((sum, order) => sum + Number(order.totalAmount), 0),
      };
    }).reverse();
    const attention = [
      {
        key: "payment",
        label: "Aguardando pagamento",
        count: 0,
        href: "/pedidos",
      },
      {
        key: "picking",
        label: "Aguardando separação",
        count: orders.filter(
          (order) => order.status === SalesOrderStatus.RESERVED,
        ).length,
        href: "/pedidos",
      },
      {
        key: "shipping",
        label: "Aguardando expedição",
        count: orders.filter(
          (order) => order.status === SalesOrderStatus.READY_TO_SHIP,
        ).length,
        href: "/pedidos",
      },
      { key: "late", label: "Pedidos atrasados", count: 0, href: "/pedidos" },
    ];
    return {
      channel: ecommerceChannels[0] ?? null,
      vendasOnline: onlineRevenue,
      pedidosOnline: confirmed.length,
      ticketMedio: confirmed.length ? onlineRevenue / confirmed.length : 0,
      clientes: new Set(confirmed.map((order) => order.customerId)).size,
      pedidosPendentes: pending.length,
      vendasUltimos30Dias: last30.reduce(
        (sum, order) => sum + Number(order.totalAmount),
        0,
      ),
      vendasPeriodoAnterior: previous30.reduce(
        (sum, order) => sum + Number(order.totalAmount),
        0,
      ),
      pedidosUltimos30Dias: last30.length,
      ticketMedio30Dias: last30.length
        ? last30.reduce((sum, order) => sum + Number(order.totalAmount), 0) /
          last30.length
        : 0,
      historicoVendas: history,
      produtosMaisVendidos: products.slice(0, 5),
      atencao: attention.filter((item) => item.count > 0),
      conversao: null,
      carrinhosAbandonados: null,
      currency: ecommerceChannels[0]?.currency ?? "BRL",
      isDemo: !ecommerceChannels.length,
    };
  }
}
