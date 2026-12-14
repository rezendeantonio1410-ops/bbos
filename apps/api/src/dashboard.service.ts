import { productionAvailableWeight } from "./inventory-availability";
import { marketplaceSummaryOrders } from "./marketplace-geo";
import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { prisma, type Prisma } from "@bbos/database";
import type {
  ExecutiveDashboard,
  IndustrialDashboard,
  Period,
} from "@bbos/shared";
import { buildSalesMap, previousPeriodWindow } from "./sales-map";
import { buildSalesSummary } from "./sales-summary";
import { buildChannels, channelWindows, saoPauloToday, type ChannelRow, type ExecutiveChannels } from "./executive-channels";
import { buildGeoDetail, type GeoFact } from "./sales-geo-detail";
import { salesGroup } from "./sales-group";
import { NOT_INTERNAL } from "./bi-data";
import { shortItem } from "./performance-overview";
import {
  customerPortfolioWhere,
  salesOrderPortfolioWhere,
} from "./sales-portfolio";

const toNumber = (value: unknown) => Number(value ?? 0);
const money = (value: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(value);
const INSTALLED_MONTHLY_CAPACITY_KG = 5580;
const periodCapacityKg = (period: Period) => {
  if (period === "day") return INSTALLED_MONTHLY_CAPACITY_KG / 22;
  if (period === "week") return (INSTALLED_MONTHLY_CAPACITY_KG / 22) * 5;
  if (period === "year") return INSTALLED_MONTHLY_CAPACITY_KG * 12;
  return INSTALLED_MONTHLY_CAPACITY_KG;
};
/** 00:00 de hoje em São Paulo: o que vence hoje ainda não está vencido. */
export const startOfTodaySaoPaulo = (now = new Date()) =>
  new Date(`${now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T03:00:00Z`);
const periodStart = (period: Period) => {
  const now = new Date();
  const start = new Date(now);
  if (period === "day") start.setHours(0, 0, 0, 0);
  else if (period === "week") {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
  } else if (period === "year") {
    start.setMonth(0, 1);
    start.setHours(0, 0, 0, 0);
  } else {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
  }
  return start;
};
const salesMapOrderSelect = {
  id: true,
  code: true,
  orderedAt: true,
  totalAmount: true,
  quantity: true,
  customer: {
    select: {
      id: true,
      name: true,
      countryCode: true,
      countryName: true,
      state: true,
      city: true,
    },
  },
  finishedProduct: {
    select: { id: true, name: true, packageWeightG: true },
  },
  items: {
    select: {
      productVariantId: true,
      productName: true,
      quantity: true,
      totalAmount: true,
      productVariant: {
        select: {
          netWeightGrams: true,
          unitCost: true,
          product: { select: { id: true, name: true } },
        },
      },
    },
  },
} as const;

@Injectable()
export class DashboardService implements OnModuleDestroy {
  private readonly db = prisma;
  async onModuleDestroy() {
    await this.db.$disconnect();
  }

  async home(
    companyId: string,
    excludePlatformOrders = false,
    portfolioPartnerId: string | null = null,
  ) {
    const now = new Date();
    const day = periodStart("day");
    const month = periodStart("month");
    const visibilityRules: Prisma.SalesOrderWhereInput[] = [];
    if (excludePlatformOrders) {
      visibilityRules.push({
        externalOrderId: null,
        importedAt: null,
        OR: [
          { salesChannelId: null },
          {
            salesChannel: {
              is: { OR: [{ type: { not: "ECOMMERCE" }, platformCode: null }, { platformCode: "BISPO_STORE" }] },
            },
          },
        ],
      });
    }
    if (portfolioPartnerId) {
      visibilityRules.push(salesOrderPortfolioWhere(portfolioPartnerId));
    }
    const orderVisibility: Prisma.SalesOrderWhereInput = visibilityRules.length
      ? { AND: visibilityRules }
      : {};
    const [
      orders,
      salesDay,
      salesMonth,
      production,
      pendingLab,
      lots,
      products,
      roastedStock,
      openPurchases,
      overdueReceivables,
      deliveryExceptions,
    ] = await Promise.all([
      this.db.salesOrder.findMany({
        where: { companyId, ...orderVisibility },
        select: {
          id: true,
          status: true,
          totalAmount: true,
          expectedDeliveryDate: true,
        },
      }),
      this.db.salesOrder.aggregate({
        where: {
          companyId,
          orderType: "COMMERCIAL",
          orderedAt: { gte: day },
          status: { not: "CANCELLED" },
          ...orderVisibility,
        },
        _sum: { totalAmount: true },
      }),
      this.db.salesOrder.aggregate({
        where: {
          companyId,
          orderType: "COMMERCIAL",
          orderedAt: { gte: month },
          status: { not: "CANCELLED" },
          ...orderVisibility,
        },
        _sum: { totalAmount: true },
      }),
      // Roasted this month = roast batches finished this month. Orders in the
      // bulk flow stay "roasted" and never get an output on the order itself.
      Promise.all([
        this.db.productionOrder.aggregate({
          where: { companyId, plannedAt: { gte: month } },
          _sum: { plannedWeightKg: true },
        }),
        this.db.productionBatch.aggregate({
          where: { companyId, completedAt: { gte: month } },
          _sum: { roastedOutputKg: true },
        }),
      ]).then(([orders, batches]) => ({
        _sum: {
          plannedWeightKg: orders._sum.plannedWeightKg,
          actualOutputKg: batches._sum.roastedOutputKg,
        },
      })),
      this.db.greenCoffeeLabSample.count({
        where: { receipt: { companyId }, status: "PENDING" },
      }),
      this.db.coffeeLot.findMany({
        where: { companyId },
        select: {
          id: true,
          code: true,
          origin: true,
          variety: true,
          currentWeightKg: true,
          reservedWeightKg: true,
          status: true,
        },
      }),
      this.db.finishedProduct.aggregate({
        where: { companyId },
        _sum: { quantityOnHand: true, reservedQuantity: true },
      }),
      this.db
        .$queryRawUnsafe<
          Array<{
            physicalKg: number;
            reservedKg: number;
            availableKg: number;
          }>
        >(
          `SELECT COALESCE(SUM("availableKg"),0)::float AS "physicalKg",
                  COALESCE(SUM("reservedKg"),0)::float AS "reservedKg",
                  COALESCE(SUM(GREATEST("availableKg"-"reservedKg",0)),0)::float AS "availableKg"
             FROM "RoastedWipLot"
            WHERE "companyId"=$1`,
          companyId,
        )
        .catch(() => [{ physicalKg: 0, reservedKg: 0, availableKg: 0 }]),
      this.db.greenCoffeePurchase.count({
        where: {
          companyId,
          approvalStatus: "APPROVED",
          externalAcceptanceStatus: "ACCEPTED",
          operationalStatus: "AWAITING_DELIVERY",
        },
      }),
      this.db.accountsReceivable.aggregate({
        where: {
          companyId,
          ...(portfolioPartnerId
            ? { customer: customerPortfolioWhere(portfolioPartnerId) }
            : {}),
          status: { notIn: ["PAID", "CANCELLED"] },
          dueDate: { lt: startOfTodaySaoPaulo(now) },
          openAmount: { gt: 0 },
        },
        _sum: { openAmount: true },
        _count: { _all: true },
      }),
      this.db.$queryRawUnsafe<
        Array<{
          orderNumber: string | null;
          customerName: string | null;
          title: string | null;
          detail: string | null;
        }>
      >(
        `WITH effective_shipments AS (
           SELECT DISTINCT ON (shipment."salesOrderId") shipment.*
             FROM "Shipment" shipment
             LEFT JOIN LATERAL (
               SELECT "replacementShipmentId"
                 FROM "SalesOrderReexpedition"
                WHERE "salesOrderId"=shipment."salesOrderId"
                ORDER BY "attemptNumber" DESC LIMIT 1
             ) reexpedition ON TRUE
            WHERE shipment."companyId"=$1
            ORDER BY shipment."salesOrderId",
                     CASE WHEN shipment.id=reexpedition."replacementShipmentId" THEN 0 ELSE 1 END,
                     shipment."createdAt" DESC,shipment."updatedAt" DESC
         )
         SELECT COALESCE(so."orderNumber",so.code) AS "orderNumber",
                customer.name AS "customerName",
                event.title,
                event.detail
           FROM effective_shipments shipment
           LEFT JOIN "SalesOrder" so ON so.id=shipment."salesOrderId"
           LEFT JOIN "Customer" customer ON customer.id=so."customerId"
           LEFT JOIN LATERAL (
             SELECT title,detail
               FROM "SalesOrderCustomerEvent"
              WHERE "salesOrderId"=so.id AND source='CARRIER'
              ORDER BY "occurredAt" DESC LIMIT 1
           ) event ON TRUE
          WHERE shipment.status='EXCEPTION'
            AND so.status NOT IN ('DELIVERED','CANCELLED')
            AND NOT EXISTS (
              SELECT 1
                FROM "Shipment" resolved
               WHERE resolved."companyId"=shipment."companyId"
                 AND resolved."salesOrderId"=shipment."salesOrderId"
                 AND resolved.status='DELIVERED'
                 AND resolved."updatedAt">=shipment."updatedAt"
            )
            AND (
              $2::boolean = FALSE
              OR (
                so."externalOrderId" IS NULL
                AND so."importedAt" IS NULL
                AND (
                  so."salesChannelId" IS NULL
                  OR EXISTS (
                    SELECT 1
                      FROM "SalesChannel" channel
                     WHERE channel.id=so."salesChannelId"
                       AND channel.type <> 'ECOMMERCE'
                       AND channel."platformCode" IS NULL
                  )
                )
              )
            )
            AND (
              $3::text IS NULL
              OR so."createdByStorefrontPartnerId"=$3
              OR EXISTS (
                SELECT 1
                  FROM "StorefrontPartnerCustomer" portfolio
                 WHERE portfolio."partnerId"=$3
                   AND portfolio."customerId"=so."customerId"
              )
            )
          ORDER BY shipment."updatedAt" DESC
          LIMIT 20`,
        companyId,
        excludePlatformOrders,
        portfolioPartnerId,
      ),
    ]);
    const open = orders.filter(
      (o) => !["SHIPPED", "DELIVERED", "CANCELLED"].includes(o.status),
    ).length;
    // Data de entrega é dia do calendário (meia-noite UTC): só atrasa depois
    // que o dia termina em Brasília.
    const todaySp = new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
    const overdue = orders.filter(
      (o) =>
        o.expectedDeliveryDate &&
        new Date(o.expectedDeliveryDate).toISOString().slice(0, 10) < todaySp &&
        !["SHIPPED", "DELIVERED", "CANCELLED"].includes(o.status),
    ).length;
    const orderFlow = {
      order: orders.filter((order) =>
        ["DRAFT", "CONFIRMED"].includes(order.status),
      ).length,
      preparation: orders.filter((order) =>
        ["RESERVED", "PICKING", "IN_PRODUCTION"].includes(order.status),
      ).length,
      fiscal: orders.filter((order) => order.status === "READY_TO_SHIP").length,
      shipping: orders.filter((order) =>
        ["INVOICED", "SHIPPED"].includes(order.status),
      ).length,
    };
    // currentWeightKg is already net of reservations (physical = current + reserved).
    const greenAvailableKg = lots.reduce(
      (sum, lot) => sum + productionAvailableWeight(lot.status, toNumber(lot.currentWeightKg)),
      0,
    );
    const finishedAvailableUnits = Math.max(
      0,
      toNumber(products._sum.quantityOnHand) -
        toNumber(products._sum.reservedQuantity),
    );
    const hasConfirmedDemand = orders.some(
      (order) =>
        order.status === "CONFIRMED" || order.status === "IN_PRODUCTION",
    );
    const productionBlocked =
      hasConfirmedDemand &&
      finishedAvailableUnits <= 0 &&
      greenAvailableKg <= 0;
    // Pedido com Melhor Envio, NF autorizada, sem etiqueta há mais de 3 dias
    // (auditoria 26/11: um pedido ficou 2 meses assim sem ninguém perceber).
    const withoutLabel = excludePlatformOrders
      ? []
      : await this.db
          .$queryRawUnsafe<Array<{ orderNumber: string | null; customerName: string | null; total: number }>>(
            `SELECT COALESCE(so."orderNumber",so.code) AS "orderNumber",c.name AS "customerName",
                    count(*) OVER ()::int AS total
               FROM "SalesOrder" so
               JOIN "Customer" c ON c.id=so."customerId"
              WHERE so."companyId"=$1 AND so."shippingProvider"='MELHOR_ENVIO'
                AND so.status::text IN ('INVOICED','READY_TO_SHIP')
                AND so."updatedAt" < NOW() - INTERVAL '3 days'
                AND NOT EXISTS (SELECT 1 FROM "Shipment" sh WHERE sh."salesOrderId"=so.id AND sh."labelUrl" IS NOT NULL)
                AND NOT EXISTS (SELECT 1 FROM "User" iu WHERE lower(iu.email)=lower(c.email) AND iu."companyId"=c."companyId"
                                 AND c.email IS NOT NULL AND c.email<>'' AND iu.role::text<>'PARTNER')
              ORDER BY so."updatedAt" ASC LIMIT 1`,
            companyId,
          )
          .catch(() => []);
    // Pedido parado há mais de 1 dia esperando torra ou embalagem: o pedido
    // mostra o que falta (Pedir torra / Confirmar café embalado).
    const waitingPacking = excludePlatformOrders
      ? []
      : await this.db
          .$queryRawUnsafe<Array<{ id: string; orderNumber: string | null; customerName: string | null; total: number }>>(
            `SELECT so.id,COALESCE(so."orderNumber",so.code) AS "orderNumber",c.name AS "customerName",
                    count(*) OVER ()::int AS total
               FROM "SalesOrder" so
               JOIN "Customer" c ON c.id=so."customerId"
              WHERE so."companyId"=$1 AND so.status::text='IN_PRODUCTION' AND so."orderType"='COMMERCIAL'
                AND so."updatedAt" < NOW() - INTERVAL '1 day'
                AND NOT EXISTS (SELECT 1 FROM "User" iu WHERE lower(iu.email)=lower(c.email) AND iu."companyId"=c."companyId"
                                 AND c.email IS NOT NULL AND c.email<>'' AND iu.role::text<>'PARTNER')
              ORDER BY COALESCE(so."expectedDeliveryDate",so."orderedAt") ASC LIMIT 1`,
            companyId,
          )
          .catch(() => []);
    const alerts = [
      ...(waitingPacking[0]
        ? [
            {
              tone: "ATENÇÃO",
              title: `${waitingPacking[0].total} pedido(s) esperando torra ou embalagem`,
              impact: `${waitingPacking[0].orderNumber ?? "Pedido"}${waitingPacking[0].customerName ? ` · ${waitingPacking[0].customerName}` : ""}: o pedido mostra o que falta para seguir.`,
              href: waitingPacking[0].total === 1 ? `/pedidos?pedido=${waitingPacking[0].id}` : "/pedidos",
              action: waitingPacking[0].total === 1 ? "Abrir pedido" : "Ver pedidos",
            },
          ]
        : []),
      ...(withoutLabel[0]
        ? [
            {
              tone: "ATENÇÃO",
              title: `${withoutLabel[0].total} pedido(s) sem etiqueta há mais de 3 dias`,
              impact: `${withoutLabel[0].orderNumber ?? "Pedido"}${withoutLabel[0].customerName ? ` · ${withoutLabel[0].customerName}` : ""}: gere a etiqueta ou registre que foi entregue por outro meio.`,
              href: "/pedidos",
              action: "Ver pedidos",
            },
          ]
        : []),
      ...(deliveryExceptions.length
        ? [
            {
              tone: "CRÍTICO",
              title: `${deliveryExceptions.length} entrega(s) com problema`,
              impact: deliveryExceptions[0]?.orderNumber
                ? `${deliveryExceptions[0].orderNumber}${deliveryExceptions[0].customerName ? ` · ${deliveryExceptions[0].customerName}` : ""}: ${deliveryExceptions[0].title ?? "a transportadora informou uma ocorrência"}.`
                : "Há remessa com falha, suspensão ou devolução que exige ação.",
              href: "/pedidos",
              action: "Resolver entrega",
            },
          ]
        : []),
      ...(!excludePlatformOrders && productionBlocked
        ? [
            {
              tone: "CRÍTICO",
              title: "Produção bloqueada por falta de matéria-prima",
              impact:
                "Há pedido confirmado sem produto acabado disponível e sem café verde livre para suportar a produção.",
              href: "/recebimento",
              action: "Resolver abastecimento",
            },
          ]
        : []),
      ...(overdue
        ? [
            {
              tone: "CRÍTICO",
              title: `${overdue} pedido(s) atrasado(s)`,
              impact:
                "Existem pedidos com prazo vencido. Abra a fila já filtrada e registre a expedição, retirada ou entrega.",
              href: "/pedidos?filtro=atrasados",
              action: "Resolver atrasos",
            },
          ]
        : []),
      ...(overdueReceivables._count._all
        ? [
            {
              tone: "CRÍTICO",
              title: `${overdueReceivables._count._all} recebimento(s) vencido(s)`,
              impact: `${money(toNumber(overdueReceivables._sum.openAmount))} aguardam regularização financeira.`,
              href: excludePlatformOrders ? "/clientes" : "/financeiro/receber",
              action: excludePlatformOrders
                ? "Revisar clientes"
                : "Revisar recebimentos",
            },
          ]
        : []),
      ...(!excludePlatformOrders && pendingLab
        ? [
            {
              tone: "ATENÇÃO",
              title: `${pendingLab} lote(s) aguardam análise`,
              impact: "O laboratório precisa concluir a análise.",
              href: "/recebimento",
              action: "Ver recebimento",
            },
          ]
        : []),
    ];
    return {
      salesToday: toNumber(salesDay._sum.totalAmount),
      salesMonth: toNumber(salesMonth._sum.totalAmount),
      openOrders: open,
      overdueOrders: overdue,
      orderFlow,
      productionActualKg: excludePlatformOrders
        ? 0
        : toNumber(production._sum.actualOutputKg),
      productionPlannedKg: excludePlatformOrders
        ? 0
        : toNumber(production._sum.plannedWeightKg),
      pendingLab: excludePlatformOrders ? 0 : pendingLab,
      openPurchases: excludePlatformOrders ? 0 : openPurchases,
      // Green coffee bought and approved, not yet received (SAP "in transit").
      greenInboundKg: excludePlatformOrders
        ? 0
        : await this.db.greenCoffeePurchase
            .aggregate({
              where: { companyId, approvalStatus: "APPROVED", operationalStatus: "AWAITING_DELIVERY" },
              _sum: { contractedWeightKg: true },
            })
            .then((row) => toNumber(row._sum.contractedWeightKg))
            .catch(() => 0),
      finishedGoodsUnits: portfolioPartnerId
        ? 0
        : toNumber(products._sum.quantityOnHand),
      finishedGoodsReserved: portfolioPartnerId
        ? 0
        : toNumber(products._sum.reservedQuantity),
      roastedStock: excludePlatformOrders
        ? { physicalKg: 0, reservedKg: 0, availableKg: 0 }
        : {
            physicalKg: toNumber(roastedStock[0]?.physicalKg),
            reservedKg: toNumber(roastedStock[0]?.reservedKg),
            availableKg: toNumber(roastedStock[0]?.availableKg),
          },
      greenLots: excludePlatformOrders
        ? []
        : lots.map((lot) => ({
            origin: lot.origin,
            code: lot.code,
            variety: lot.variety ?? "—",
            currentKg: toNumber(lot.currentWeightKg),
            reservedKg: toNumber(lot.reservedWeightKg),
            status: lot.status,
          })),
      alerts,
    };
  }

  async industrial(
    companyId: string,
    period: Period,
  ): Promise<IndustrialDashboard> {
    const start = periodStart(period);
    const [orders, batches, lots, pendingLab, products] = await Promise.all([
      this.db.productionOrder.findMany({
        where: { companyId, plannedAt: { gte: start } },
        orderBy: { plannedAt: "desc" },
        take: 100,
      }),
      this.db.productionBatch.findMany({
        where: { companyId, completedAt: { gte: start } },
        orderBy: { completedAt: "desc" },
        take: 100,
      }),
      this.db.coffeeLot.findMany({
        where: { companyId },
        orderBy: { receivedAt: "desc" },
        take: 100,
      }),
      this.db.greenCoffeeLabSample.count({
        where: { receipt: { companyId }, status: "PENDING" },
      }),
      this.db.finishedProduct.aggregate({
        where: { companyId },
        _sum: { quantityOnHand: true },
      }),
    ]);
    const availableLots = lots.filter((lot) =>
      ["RECEIVED", "QUALITY_REVIEW", "APPROVED"].includes(lot.status),
    );
    // currentWeightKg is already net of reservations (physical = current + reserved).
    const greenAvailableKg = availableLots.reduce(
      (sum, lot) => sum + Math.max(0, toNumber(lot.currentWeightKg)),
      0,
    );
    const greenReservedKg = availableLots.reduce(
      (sum, lot) => sum + toNumber(lot.reservedWeightKg),
      0,
    );
    const greenStockValue = availableLots.reduce(
      (sum, lot) => sum + toNumber(lot.landedCost),
      0,
    );
    const planned = orders.reduce(
      (sum, o) => sum + toNumber(o.plannedWeightKg),
      0,
    );
    const actual = orders.reduce(
      (sum, o) => sum + toNumber(o.actualOutputKg),
      0,
    );
    const installedCapacity = periodCapacityKg(period);
    const green = batches.reduce((sum, b) => sum + toNumber(b.greenInputKg), 0);
    const roasted = batches.reduce(
      (sum, b) => sum + toNumber(b.roastedOutputKg),
      0,
    );
    const loss = green ? ((green - roasted) / green) * 100 : 0;
    const completed = orders.filter((o) => o.status === "COMPLETED").length;
    const inProgress = orders.filter((o) =>
      ["IN_PROGRESS", "ROASTED", "PACKAGING"].includes(o.status),
    ).length;
    const status = (
      value: number,
      target: number,
    ): "on-track" | "attention" | "off-track" =>
      target === 0
        ? "attention"
        : value >= target
          ? "on-track"
          : value >= target * 0.8
            ? "attention"
            : "off-track";
    return {
      updatedAt: new Date().toISOString(),
      inventory: {
        greenAvailableKg,
        greenReservedKg,
        greenStockValue,
        finishedGoodsUnits: toNumber(products._sum.quantityOnHand),
      },
      metrics: [
        {
          id: "efficiency",
          label: "Eficiência da produção",
          value: planned
            ? `${((actual / planned) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
            : "Sem dados",
          supportingText: planned
            ? "realizado / planejado"
            : "sem produção planejada",
          status: status(actual, planned),
          change: undefined,
        },
        {
          id: "yield",
          label: "Rendimento industrial",
          value: green
            ? `${((roasted / green) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
            : "Sem dados",
          supportingText: green
            ? "saída torrada / entrada verde"
            : "sem lotes processados",
          status: green ? "on-track" : "attention",
        },
        {
          id: "losses",
          label: "Perdas de produção",
          value: green
            ? `${loss.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
            : "Sem dados",
          supportingText: green
            ? "perdas calculadas nos lotes"
            : "sem lotes processados",
          status: loss <= 3 ? "on-track" : "attention",
        },
        {
          id: "green-consumed",
          label: "Café verde consumido",
          value: `${green.toLocaleString("pt-BR")} kg`,
          supportingText: "período selecionado",
          status: "on-track",
        },
        {
          id: "roasted-produced",
          label: "Café torrado produzido",
          value: `${roasted.toLocaleString("pt-BR")} kg`,
          supportingText: "período selecionado",
          status: "on-track",
        },
        {
          id: "packed-produced",
          label: "Café embalado produzido",
          value: `${toNumber(products._sum.quantityOnHand).toLocaleString("pt-BR")} un. em estoque`,
          supportingText: "saldo atual",
          status: "on-track",
        },
        {
          id: "average-cost",
          label: "Custo médio produzido",
          value: "Sem dados",
          supportingText: "custos industriais ainda não vinculados",
          status: "attention",
        },
      ],
      goals: [
        {
          period,
          targetKg: planned,
          actualKg: actual,
          attainment: planned ? (actual / planned) * 100 : 0,
          differenceKg: actual - planned,
          status: status(actual, planned),
        },
      ],
      capacity: {
        usedKg: actual,
        totalKg: installedCapacity,
        utilization: installedCapacity ? (actual / installedCapacity) * 100 : 0,
        status: actual <= installedCapacity ? "on-track" : "off-track",
      },
      orders: { open: orders.length - completed, inProgress, completed },
      productionChart: orders
        .slice(0, 12)
        .reverse()
        .map((o) => ({
          label: o.plannedAt.toLocaleDateString("pt-BR", {
            day: "2-digit",
            month: "short",
          }),
          plannedKg: toNumber(o.plannedWeightKg),
          actualKg: toNumber(o.actualOutputKg),
        })),
      history: orders.slice(0, 20).map((o) => ({
        id: o.id,
        code: o.code,
        blend: o.productName,
        plannedKg: toNumber(o.plannedWeightKg),
        producedKg: toNumber(o.actualOutputKg),
        yieldPercent: o.actualInputKg
          ? (toNumber(o.actualOutputKg) / toNumber(o.actualInputKg)) * 100
          : 0,
        costPerKg: 0,
        status:
          o.status === "COMPLETED"
            ? "completed"
            : o.status === "IN_PROGRESS"
              ? "in-progress"
              : "open",
        completedAt: o.completedAt?.toLocaleString("pt-BR"),
      })),
      numbers: {
        plannedKg: planned,
        actualKg: actual,
        greenInputKg: green,
        roastedOutputKg: roasted,
        lossPercent: green ? Math.round(loss * 10) / 10 : null,
        yieldPercent: green ? Math.round((roasted / green) * 1000) / 10 : null,
      },
      weekly: (() => {
        // Planned × actual grouped by week of the planned date (oldest first).
        const weeks = new Map<string, { label: string; plannedKg: number; actualKg: number; at: number }>();
        for (const o of orders) {
          const monday = new Date(o.plannedAt);
          monday.setHours(0, 0, 0, 0);
          monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
          const key = monday.toISOString().slice(0, 10);
          const week = weeks.get(key) ?? {
            label: monday.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
            plannedKg: 0,
            actualKg: 0,
            at: monday.getTime(),
          };
          week.plannedKg += toNumber(o.plannedWeightKg);
          week.actualKg += toNumber(o.actualOutputKg);
          weeks.set(key, week);
        }
        return [...weeks.values()]
          .sort((a, b) => a.at - b.at)
          .slice(-8)
          .map((week) => ({ label: week.label, plannedKg: week.plannedKg, actualKg: week.actualKg }));
      })(),
      batchLosses: batches
        .filter((b) => toNumber(b.greenInputKg) > 0)
        .slice(0, 20)
        .map((b) => ({
          id: b.id,
          code: b.code,
          completedAt: b.completedAt.toISOString(),
          lossPercent:
            Math.round(((toNumber(b.greenInputKg) - toNumber(b.roastedOutputKg)) / toNumber(b.greenInputKg)) * 1000) / 10,
        }))
        .reverse(),
      alerts: pendingLab
        ? [
            {
              id: "lab-pending",
              category: "raw-material",
              item: `${pendingLab} lote(s)`,
              currentStock: "—",
              coverage: "—",
              message: "Lotes aguardam análise laboratorial.",
              status: "attention",
            },
          ]
        : [],
    };
  }

  async executive(
    companyId: string,
    period: Period,
  ): Promise<ExecutiveDashboard> {
    const start = periodStart(period);
    const now = new Date();
    const previousWindow = previousPeriodWindow(period, start, now);
    const [
      salesOrders,
      previousSalesOrders,
      green,
      finished,
      purchases,
      receivables,
      overdueReceivables,
      payables,
    ] = await Promise.all([
      this.db.salesOrder.findMany({
        where: {
          companyId,
          orderType: "COMMERCIAL",
          orderedAt: { gte: start },
          status: { not: "CANCELLED" },
        },
        select: salesMapOrderSelect,
      }),
      this.db.salesOrder.findMany({
        where: {
          companyId,
          orderType: "COMMERCIAL",
          orderedAt: { gte: previousWindow.start, lt: previousWindow.end },
          status: { not: "CANCELLED" },
        },
        select: salesMapOrderSelect,
      }),
      this.db.coffeeLot.aggregate({
        where: {
          companyId,
          status: { in: ["RECEIVED", "APPROVED", "QUALITY_REVIEW"] },
        },
        _sum: { currentWeightKg: true, landedCost: true },
      }),
      this.db.finishedProduct.aggregate({
        where: { companyId },
        _sum: { quantityOnHand: true },
      }),
      this.db.greenCoffeePurchase.aggregate({
        where: { companyId, approvalStatus: "APPROVED" },
        _sum: { totalValue: true },
      }),
      this.db.accountsReceivable.aggregate({
        where: {
          companyId,
          status: { notIn: ["PAID", "CANCELLED"] },
          openAmount: { gt: 0 },
        },
        _sum: { openAmount: true },
      }),
      this.db.accountsReceivable.aggregate({
        where: {
          companyId,
          status: { notIn: ["PAID", "CANCELLED"] },
          dueDate: { lt: startOfTodaySaoPaulo(now) },
          openAmount: { gt: 0 },
        },
        _sum: { openAmount: true },
        _count: { _all: true },
      }),
      this.db.accountsPayable.aggregate({
        where: {
          companyId,
          status: { notIn: ["PAID", "CANCELLED"] },
          openAmount: { gt: 0 },
        },
        _sum: { openAmount: true },
      }),
    ]);
    void finished;
    const revenue = salesOrders.reduce(
      (sum, order) => sum + toNumber(order.totalAmount),
      0,
    );
    const openReceivables = toNumber(receivables._sum.openAmount);
    const openPayables = toNumber(payables._sum.openAmount);
    const overdueAmount = toNumber(overdueReceivables._sum.openAmount);
    const salesMap = buildSalesMap(salesOrders, previousSalesOrders);
    const metrics = [
      {
        label: "Receita",
        value: money(revenue),
        change: salesMap.hasPreviousPeriod ? salesMap.growthPercent : 0,
        supportingText: "dados reais do período",
      },
      {
        label: "Lucro operacional",
        value: "Sem dados",
        change: 0,
        supportingText: "custos/margem não disponíveis",
      },
      {
        label: "Margem",
        value: salesMap.hasMargin
          ? `${salesMap.marginPercent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
          : "Sem dados",
        change: 0,
        supportingText: salesMap.hasMargin
          ? "custos dos itens vendidos"
          : "custos/margem não disponíveis",
      },
      {
        label: "Contas a receber",
        value: money(openReceivables),
        change: 0,
        supportingText:
          overdueAmount > 0
            ? `${money(overdueAmount)} vencidos`
            : "nenhum valor vencido",
      },
      {
        label: "Produção",
        value: "Sem dados",
        change: 0,
        supportingText: "consulte o dashboard industrial",
      },
      {
        label: "Café verde",
        value: `${toNumber(green._sum.currentWeightKg).toLocaleString("pt-BR")} kg`,
        change: 0,
        supportingText: "saldo atual",
      },
      {
        label: "Pedidos",
        value: String(salesOrders.length),
        change: 0,
        supportingText: "pedidos no período",
      },
      {
        label: "Compras aprovadas",
        value: money(toNumber(purchases._sum.totalValue)),
        change: 0,
        supportingText: "compras aprovadas",
      },
    ];
    const byPeriod = {
      day: period === "day" ? metrics : [],
      week: period === "week" ? metrics : [],
      month: period === "month" ? metrics : [],
      year: period === "year" ? metrics : [],
    };
    const alerts = [
      ...(overdueReceivables._count._all
        ? [
            {
              id: "finance-overdue",
              severity: "critical" as const,
              title: `${overdueReceivables._count._all} recebimento(s) vencido(s)`,
              description: `${money(overdueAmount)} aguardam regularização.`,
              area: "Financeiro",
            },
          ]
        : []),
      ...(openPayables > 0
        ? [
            {
              id: "finance-payables",
              severity: "warning" as const,
              title: "Contas a pagar em aberto",
              description: `${money(openPayables)} em compromissos pendentes.`,
              area: "Financeiro",
            },
          ]
        : []),
    ];
    return {
      updatedAt: new Date().toISOString(),
      metricsByPeriod: byPeriod,
      roi: {
        current: 0,
        target: 0,
        difference: 0,
        trend: 0,
        status: "attention",
      },
      goals: [],
      projections: [],
      diagnostics: [],
      salesMap,
      alerts,
      // Raw numbers for the executive panel (the metrics above are display text).
      numbers: {
        openReceivables,
        overdueReceivables: overdueAmount,
        overdueReceivablesCount: overdueReceivables._count._all,
        openPayables,
        greenCoffeeKg: toNumber(green._sum.currentWeightKg),
        finishedUnits: toNumber(finished._sum.quantityOnHand),
        approvedPurchases: toNumber(purchases._sum.totalValue),
      },
      // Mesmas vendas do Desempenho de vendas (pedidos + Mercado Livre) para o mapa e os clientes.
      summary: await this.salesGeography(companyId, period),
      // Todos os canais com a mesma conta da Central (dias de São Paulo).
      channels: await this.executiveChannels(companyId, period),
    };
  }

  /** Vendas por dia e grupo (pedidos do BBOS + Mercado Livre), igual à Central. */
  async executiveChannels(companyId: string, period: Period): Promise<ExecutiveChannels> {
    const today = saoPauloToday();
    const from = new Date(`${channelWindows(period, today).prevFrom}T03:00:00Z`);
    const day = (column: string) => `to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')`;
    const rows = await this.db.$queryRawUnsafe<ChannelRow[]>(
      `SELECT ${day('o."orderedAt"')} AS day,c.segment,
              (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                        WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
               OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS "partnerB2B",
              (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS "webStore", false AS marketplace,
              SUM(o."totalAmount")::float AS revenue,COUNT(*)::int AS orders
         FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
        WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT') AND o."orderedAt">=$2 AND ${NOT_INTERNAL}
        GROUP BY 1,2,3,4
       UNION ALL
       SELECT ${day('COALESCE(moi."orderedAt",moi."firstSeenAt")')},NULL,false,false,true,SUM(COALESCE(moi."grossAmount",0))::float,COUNT(*)::int
         FROM "MarketplaceOrderInbox" moi
        WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
          AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
          AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2
        GROUP BY 1`,
      companyId, from,
    );
    return buildChannels(rows, period, today);
  }

  /** Sales by state and city for the sales map, scoped like the home panel. */
  async salesGeography(
    companyId: string,
    period: Period,
    excludePlatformOrders = false,
    portfolioPartnerId: string | null = null,
  ) {
    const start = periodStart(period);
    const now = new Date();
    const previousWindow = previousPeriodWindow(period, start, now);
    const visibility: Prisma.SalesOrderWhereInput[] = [];
    if (excludePlatformOrders) {
      visibility.push({
        externalOrderId: null,
        importedAt: null,
        OR: [
          { salesChannelId: null },
          { salesChannel: { is: { OR: [{ type: { not: "ECOMMERCE" }, platformCode: null }, { platformCode: "BISPO_STORE" }] } } },
        ],
      });
    }
    if (portfolioPartnerId) visibility.push(salesOrderPortfolioWhere(portfolioPartnerId));
    const base = { companyId, orderType: "COMMERCIAL" as const, status: { not: "CANCELLED" as const }, ...(visibility.length ? { AND: visibility } : {}) };
    const [orders, previous, marketplace] = await Promise.all([
      this.db.salesOrder.findMany({ where: { ...base, orderedAt: { gte: start } }, select: salesMapOrderSelect }),
      this.db.salesOrder.findMany({
        where: { ...base, orderedAt: { gte: previousWindow.start, lt: previousWindow.end } },
        select: salesMapOrderSelect,
      }),
      // Marketplace ainda só na caixa de entrada (sem pedido no BBOS): entra no
      // mapa com a cidade de entrega. Não vale para visões restritas a parceiros.
      excludePlatformOrders || portfolioPartnerId
        ? Promise.resolve({ current: [], previous: [] })
        : this.marketplaceGeoOrders(companyId, previousWindow.start, start),
    ]);
    return buildSalesSummary([...orders, ...marketplace.current], [...previous, ...marketplace.previous], { start, now, previousStart: previousWindow.start });
  }

  async salesGeoPoints(companyId: string) {
    return this.db.$queryRawUnsafe<Array<{ state: string; city: string; lat: number; lng: number }>>(
      `SELECT state,city,AVG(latitude)::float AS lat,AVG(longitude)::float AS lng FROM "Customer"
        WHERE "companyId"=$1 AND latitude IS NOT NULL AND longitude IS NOT NULL AND city IS NOT NULL AND state IS NOT NULL
        GROUP BY state,city`, companyId,
    ).catch(() => []);
  }

  /**
   * Detalhe de um estado ou cidade do mapa: canais, linhas, produtos, tipos de
   * cliente, clientes novos e tendência de 6 meses (pedidos + Mercado Livre).
   */
  async salesGeoDetail(companyId: string, period: Period, state: string, city: string | null) {
    const start = periodStart(period);
    const now = new Date();
    const previousWindow = previousPeriodWindow(period, start, now);
    const local = new Date(now.getTime() - 3 * 3_600_000);
    const sixMonths = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 5, 1, 3));
    const from = new Date(Math.min(previousWindow.start.getTime(), sixMonths.getTime()));
    const LINE: Record<string, string> = { SUPERIOR: "Superior", GOURMET: "Gourmet", CLASSICOS: "Clássicos", EPICOS: "Épicos", RAROS: "Raros", GREEN_COFFEE: "Café verde" };
    const [items, firsts, ml] = await Promise.all([
      this.db.$queryRawUnsafe<Array<{ orderId: string; customerId: string; at: Date; revenue: number; kg: number; product: string | null; line: string | null; state: string | null; city: string | null; segment: string | null; partner: boolean; web: boolean }>>(
        `SELECT o.id AS "orderId",o."customerId",o."orderedAt" AS at,i."totalAmount"::float AS revenue,(i.quantity*COALESCE(v."netWeightGrams",0)/1000.0)::float AS kg,
                COALESCE(bp.name,i."productName") AS product,bl.code::text AS line,c.state,c.city,c.segment,
                (EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId"
                          WHERE l."customerId"=o."customerId" AND pu.role::text='PARTNER')
                 OR EXISTS (SELECT 1 FROM "User" pu WHERE pu."storefrontPartnerId"=o."createdByStorefrontPartnerId" AND pu.role::text='PARTNER')) AS partner,
                (COALESCE(o."orderNumber",'') LIKE 'WEB-%') AS web
           FROM "SalesOrderItem" i JOIN "SalesOrder" o ON o.id=i."salesOrderId" JOIN "Customer" c ON c.id=o."customerId"
           LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId" LEFT JOIN "Product" p ON p.id=v."productId"
           LEFT JOIN "Product" bp ON bp.id=COALESCE(p."baseCoffeeProductId",p.id) LEFT JOIN "ProductLine" bl ON bl.id=bp."productLineId"
          WHERE o."companyId"=$1 AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('CANCELLED','DRAFT')
            AND o."orderedAt">=$2 AND o."orderedAt"<=$3 AND ${NOT_INTERNAL}`, companyId, from, now),
      this.db.$queryRawUnsafe<Array<{ customerId: string; firstAt: Date }>>(
        `SELECT "customerId",MIN("orderedAt") AS "firstAt" FROM "SalesOrder"
          WHERE "companyId"=$1 AND "orderType"='COMMERCIAL' AND status::text<>'CANCELLED' GROUP BY "customerId"`, companyId),
      this.db.$queryRawUnsafe<Array<{ id: string; at: Date; title: string | null; quantity: number; gross: number; first: boolean; city: string | null; state: string | null; buyer: string | null }>>(
        `SELECT moi.id,COALESCE(moi."orderedAt",moi."firstSeenAt") AS at,oi->'item'->>'title' AS title,COALESCE((oi->>'quantity')::numeric,1)::float AS quantity,
                COALESCE(moi."grossAmount",0)::float AS gross,(ordinality=1) AS first,d.city,d.state,
                COALESCE(moi.payload->'buyer'->>'id',moi.id) AS buyer
           FROM "MarketplaceOrderInbox" moi
           LEFT JOIN "MarketplaceOrderDestination" d ON d."inboxId"=moi.id,
                jsonb_array_elements(CASE WHEN jsonb_typeof(moi.payload->'order_items')='array' THEN moi.payload->'order_items' ELSE '[]'::jsonb END) WITH ORDINALITY AS t(oi,ordinality)
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2 AND COALESCE(moi."orderedAt",moi."firstSeenAt")<=$3`, companyId, from, now).catch(() => []),
    ]);
    const first = new Map(firsts.map((r) => [r.customerId, new Date(r.firstAt)]));
    const segmentLabel = (s: string | null) => (s ? s.replace(/_/g, " ").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : "Sem segmento");
    const facts: GeoFact[] = [
      ...items.map((i) => ({
        orderId: i.orderId, customerId: i.customerId, at: new Date(i.at), revenue: i.revenue, kg: i.kg, state: i.state, city: i.city,
        line: i.line ? LINE[i.line] ?? i.line : "Sem linha", product: i.product ?? "Sem produto",
        channel: salesGroup({ partnerB2B: i.partner, webStore: i.web, segment: i.segment }) as string,
        segment: segmentLabel(i.segment), firstOrderAt: first.get(i.customerId) ?? null,
      })),
      ...ml.map((r) => ({
        orderId: `ml:${r.id}`, customerId: `ml:${r.buyer}`, at: new Date(r.at), revenue: r.first ? r.gross : 0, kg: 0, state: r.state, city: r.city,
        line: "Mercado Livre (sem linha)", product: shortItem(r.title, 1).replace(/^1× /, ""), channel: "Mercado Livre", segment: "Consumidor (Mercado Livre)", firstOrderAt: null,
      })),
    ];
    return buildGeoDetail(facts, { state, city }, { start, previousStart: previousWindow.start, now });
  }

  private async marketplaceGeoOrders(companyId: string, previousStart: Date, start: Date) {
    try {
      const rows = await this.db.$queryRawUnsafe<any[]>(
        `SELECT moi.id,ch.name AS "channelName",COALESCE(moi."orderedAt",moi."firstSeenAt") AS "orderedAt",
                moi."grossAmount",d.city,d.state,moi.payload
           FROM "MarketplaceOrderInbox" moi
           JOIN "SalesChannel" ch ON ch.id=moi."salesChannelId"
           LEFT JOIN "MarketplaceOrderDestination" d ON d."inboxId"=moi.id
          WHERE moi."companyId"=$1 AND moi."salesOrderId" IS NULL
            AND LOWER(COALESCE(moi."externalStatus",'')) NOT IN ('cancelled','canceled','cancelado')
            AND COALESCE(moi."orderedAt",moi."firstSeenAt")>=$2`,
        companyId,
        previousStart,
      );
      const skus = await this.db.$queryRawUnsafe<Array<{ sku: string; grams: number }>>(
        `SELECT UPPER(sku) AS sku,"netWeightGrams" AS grams FROM "ProductVariant" WHERE "netWeightGrams">0 AND sku IS NOT NULL`,
      );
      const grams = new Map(skus.map((row) => [row.sku, Number(row.grams)]));
      const orders = marketplaceSummaryOrders(rows, grams);
      return {
        current: orders.filter((order) => new Date(order.orderedAt) >= start),
        previous: orders.filter((order) => new Date(order.orderedAt) < start),
      };
    } catch {
      return { current: [], previous: [] };
    }
  }
}
