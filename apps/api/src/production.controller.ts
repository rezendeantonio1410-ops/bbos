import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Logger,
  NotFoundException,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import { buildPackagingPlan, type PackagingItemRow, type PackagingOpRow } from "./order-packaging-plan";
import { customerSuppliesPackaging, suppliedPackagingMaterials } from "./order-packaging-policy";
import type { Request } from "express";
import { randomUUID } from "node:crypto";
import {
  CostType,
  EventType,
  InventoryReservationStatus,
  Prisma,
  ProductionPriority,
  ProductionStatus,
  SalesOrderStatus,
} from "@bbos/database";
import {
  allocateRoastStageCosts,
  calculateProductionCost,
  calculateRealProductionCost,
  ROASTER_OPERATIONAL_USAGE_NOTE,
  type RealProductionCostInput,
} from "@bbos/shared";
import { ProductionService } from "./production.service";
import { greenConsumptionPortions } from "./production-consumption";
import { AuthService } from "./auth.service";
import { requireSession } from "./auth-context";
import { lineMismatches } from "./performance-overview";
import {
  calculateRoastCycleCount,
  calculateRoastMetrics,
  calculateRoasterUtilityCost,
  calculateWipPackagingPlan,
  validateRoastBatchCapacity,
} from "./production-planning";

type CreateOrderBody = {
  code: string;
  productId?: string;
  productVariantId?: string;
  productName?: string;
  sku?: string;
  plannedWeightKg: number;
  plannedAt: string;
  responsible: string;
  priority?: ProductionPriority;
  blendId?: string;
  /** Espresso ou Filtro (obrigatório da Gourmet para cima). */
  roastPurpose?: string | null;
  /** Diretoria confirma usar lote classificado em outra linha. */
  confirmLineOverride?: boolean;
  allocations: Array<{
    coffeeLotId: string;
    reservedKg: number;
    percentage: number;
  }>;
};
type CreateBatchBody = {
  code: string;
  machine: string;
  operator: string;
  greenInputKg: number;
  roastedOutputKg: number;
  startedAt: string;
  completedAt: string;
  coffeeLotIds: string[];
  curveData?: Record<string, unknown>;
  notes?: string;
};
type CompleteOrderBody = {
  warehouseId?: string;
  finishedProductId?: string;
  productVariantId?: string;
  finishedOutputKg: number;
  producedPackages: number;
  packaging: Array<{
    materialType: string;
    materialName: string;
    sku?: string;
    quantity: number;
    unit: string;
    unitCost: number;
  }>;
  laborCost: number;
  energyCost: number;
  gasCost?: number;
  suppliesCost: number;
  otherIndustrialCosts: number;
  standardCostPerKg: number;
  salesOrderItemId?: string;
};
type CompleteWipPackagingBody = {
  idempotencyKey?: string;
  productVariantId?: string;
  producedPackages?: number;
  salesOrderItemId?: string;
};
type CalculateV2Body = RealProductionCostInput & {
  periodCode: string;
  productVariantId?: string;
};

@Controller("production")
export class ProductionController {
  private readonly logger = new Logger("ProductionLineOverride");
  constructor(
    private readonly production: ProductionService,
    private readonly auth: AuthService,
  ) {}

  private async requirePackagingDemand(
    transaction: Prisma.TransactionClient,
    companyId: string,
    salesOrderItemId: string | undefined,
    productVariantId: string,
    finishedProductId: string,
    producedPackages: number,
  ) {
    const itemId = String(salesOrderItemId ?? "").trim();
    if (!itemId)
      throw new BadRequestException(
        "Selecione o pedido que autorizou este empacotamento.",
      );
    const item = await transaction.salesOrderItem.findFirst({
      where: {
        id: itemId,
        companyId,
        productVariantId,
        salesOrder: {
          companyId,
          status: {
            in: [SalesOrderStatus.CONFIRMED, SalesOrderStatus.IN_PRODUCTION],
          },
        },
      },
      include: {
        salesOrder: { include: { customer: true, items: true } },
        reservations: { where: { status: InventoryReservationStatus.ACTIVE } },
      },
    });
    if (!item)
      throw new BadRequestException(
        "O item selecionado não está aguardando embalagem para este SKU.",
      );
    const activeReserved = item.reservations.reduce(
      (sum, reservation) => sum + reservation.quantity,
      0,
    );
    if (activeReserved > 0)
      throw new BadRequestException(
        "Este item já possui uma reserva de produto acabado e requer conferência antes de produzir.",
      );
    const balanceRows = await transaction.$queryRaw<
      Array<{ quantityOnHand: number; reservedQuantity: number }>
    >`
      SELECT "quantityOnHand", "reservedQuantity"
        FROM "FinishedProduct"
       WHERE id = ${finishedProductId} AND "companyId" = ${companyId}
       FOR UPDATE
    `;
    const balance = balanceRows[0];
    if (!balance)
      throw new BadRequestException("Saldo de produto acabado não encontrado.");
    const availableUnits = Math.max(
      0,
      Number(balance.quantityOnHand) - Number(balance.reservedQuantity),
    );
    const requiredPackages = Math.max(
      0,
      item.quantity - activeReserved - availableUnits,
    );
    if (requiredPackages <= 0)
      throw new BadRequestException(
        "Já existe produto acabado disponível para este pedido. Faça apenas a reserva do estoque.",
      );
    if (producedPackages !== requiredPackages)
      throw new BadRequestException(
        `Este pedido precisa de ${requiredPackages.toLocaleString("pt-BR")} pacote(s). O BBOS não permite empacotar quantidade excedente sem outro pedido.`,
      );
    return { item, activeReserved, availableUnits, requiredPackages };
  }

  private async reservePackagedOrderItem(
    transaction: Prisma.TransactionClient,
    demand: Awaited<ReturnType<ProductionController["requirePackagingDemand"]>>,
    finishedProductId: string,
    warehouseId: string,
  ) {
    const { item } = demand;
    const previousReservation =
      await transaction.inventoryReservation.findUnique({
        where: { salesOrderItemId: item.id },
      });
    if (previousReservation?.status === InventoryReservationStatus.CONSUMED)
      throw new BadRequestException(
        "A reserva deste item já foi consumida e não pode ser recriada.",
      );
    await transaction.finishedProduct.update({
      where: { id: finishedProductId },
      data: {
        reservedQuantity: {
          increment: Math.max(0, item.quantity - demand.activeReserved),
        },
      },
    });
    const reservation = previousReservation
      ? await transaction.inventoryReservation.update({
          where: { id: previousReservation.id },
          data: {
            productVariantId: item.productVariantId,
            finishedProductId,
            warehouseId,
            quantity: item.quantity,
            status: InventoryReservationStatus.ACTIVE,
            releasedAt: null,
            consumedAt: null,
          },
        })
      : await transaction.inventoryReservation.create({
          data: {
            companyId: item.companyId,
            salesOrderId: item.salesOrderId,
            salesOrderItemId: item.id,
            productVariantId: item.productVariantId,
            finishedProductId,
            warehouseId,
            quantity: item.quantity,
            status: InventoryReservationStatus.ACTIVE,
            idempotencyKey: `SALES_RESERVATION:${item.id}`,
          },
        });
    const activeReservations = await transaction.inventoryReservation.count({
      where: {
        salesOrderId: item.salesOrderId,
        status: InventoryReservationStatus.ACTIVE,
      },
    });
    const readyForInvoice = activeReservations >= item.salesOrder.items.length;
    if (readyForInvoice) {
      await transaction.$executeRawUnsafe(
        `UPDATE "SalesOrderItem"
            SET "pickedQuantity"=quantity,"pickedAt"=NOW()
          WHERE "salesOrderId"=$1 AND "companyId"=$2`,
        item.salesOrderId,
        item.companyId,
      );
    }
    await transaction.salesOrder.update({
      where: { id: item.salesOrderId },
      data: {
        status: readyForInvoice
          ? SalesOrderStatus.READY_TO_SHIP
          : SalesOrderStatus.IN_PRODUCTION,
      },
    });
    return { ...reservation, readyForInvoice };
  }

  @Post("orders/:id/cost-v2")
  calculateAndSnapshotV2(
    @Param("id") id: string,
    @Body() body: CalculateV2Body,
  ) {
    return this.production.database.$transaction(
      async (transaction) => {
        const order = await transaction.productionOrder.findUnique({
          where: { id },
          include: { costEvents: true },
        });
        if (!order)
          throw new NotFoundException("Ordem de produção não encontrada.");
        const period = await transaction.allocationPeriod.findUnique({
          where: {
            companyId_code: {
              companyId: order.companyId,
              code: body.periodCode,
            },
          },
        });
        if (!period)
          throw new BadRequestException("Período de custeio não encontrado.");
        if (period.status === "CLOSED")
          throw new BadRequestException(
            "Período fechado não pode ser recalculado. Registre um ajuste auditável em período aberto.",
          );
        const knownSources = new Set(order.costEvents.map((item) => item.id));
        const foreignEventIds = body.sourceIds.filter(
          (sourceId) =>
            sourceId.startsWith("cost-") && !knownSources.has(sourceId),
        );
        if (foreignEventIds.length)
          throw new BadRequestException(
            "Há eventos de custo que não pertencem à OP.",
          );
        if (
          body.productVariantId &&
          order.productVariantId &&
          body.productVariantId !== order.productVariantId
        )
          throw new BadRequestException(
            "A variante informada não pertence à Ordem de Produção.",
          );
        const productVariantId =
          order.productVariantId ?? body.productVariantId ?? null;
        const result = calculateRealProductionCost(body);
        const snapshot = await transaction.costCalculationSnapshot.create({
          data: {
            companyId: order.companyId,
            productionOrderId: id,
            productVariantId,
            periodCode: body.periodCode,
            directCost: result.directCost,
            industrialCost: result.realIndustrialCost,
            corporateAllocation: body.corporateAllocation,
            absorbedCost: result.absorbedCost,
            costPerUnit: result.costPerUnit,
            costPerKg: result.costPerKg,
            absorbedCostPerUnit: result.absorbedCostPerUnit,
            absorbedCostPerKg: result.absorbedCostPerKg,
            netRevenue: body.netRevenue,
            grossMarginPercent: result.grossMarginPercent,
            industrialMarginPercent: result.industrialMarginPercent,
            contributionMarginPercent: result.contributionMarginPercent,
            afterAllocationMarginPercent: result.afterAllocationMarginPercent,
            profitPerUnit: result.profitPerUnit,
            profitPerKg: result.profitPerKg,
            composition: result.composition as Prisma.InputJsonValue,
            sourceIds: result.sourceIds,
          },
        });
        return {
          snapshotId: snapshot.id,
          calculationVersion: snapshot.calculationVersion,
          result,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  @Get("orders")
  async listOrders(@Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const [orders, wipBalances] = await Promise.all([
      this.production.database.productionOrder.findMany({
        where: { companyId: actor.companyId },
        include: {
          blend: true,
          productVariant: {
            include: { product: { include: { productLine: true } } },
          },
          consumptions: { include: { coffeeLot: true } },
          batches: true,
          packagingConsumptions: true,
          finishedGoodsMovements: true,
          resourceUsages: {
            include: {
              resource: {
                select: {
                  code: true,
                  name: true,
                  energyRatePerKwh: true,
                  gasRatePerUnit: true,
                },
              },
            },
          },
          costEvents: {
            orderBy: { occurredAt: "asc" },
            select: {
              id: true,
              type: true,
              amount: true,
              description: true,
              costCenter: { select: { code: true, name: true } },
            },
          },
        },
        orderBy: { plannedAt: "desc" },
      }),
      this.production.database.$queryRaw<
        Array<{
          productionOrderId: string;
          availableKg: Prisma.Decimal;
          reservedKg: Prisma.Decimal;
          physicalKg: Prisma.Decimal;
          availableCost: Prisma.Decimal;
          producedKg: Prisma.Decimal;
          consumedKg: Prisma.Decimal;
        }>
      >`
        SELECT
          "productionOrderId",
          COALESCE(SUM(GREATEST("availableKg",0)), 0) AS "physicalKg",
          COALESCE(SUM(CASE WHEN "availableKg" > 0 THEN "reservedKg" ELSE 0 END), 0) AS "reservedKg",
          COALESCE(SUM(GREATEST("availableKg"-"reservedKg",0)), 0) AS "availableKg",
          COALESCE(SUM(CASE WHEN "availableKg" > 0 THEN "availableCost" ELSE 0 END), 0) AS "availableCost",
          COALESCE(SUM("producedKg"), 0) AS "producedKg",
          -- O que já saiu do granel: empacotado pela OP ou direto pelos pedidos de venda.
          COALESCE(SUM(GREATEST("producedKg"-GREATEST("availableKg",0),0)), 0) AS "consumedKg"
        FROM "RoastedWipLot"
        WHERE "companyId" = ${actor.companyId}
        GROUP BY "productionOrderId"
      `,
    ]);
    const wipByOrder = new Map(
      wipBalances.map((item) => [item.productionOrderId, item]),
    );
    return orders.map((order) => {
      const wip = wipByOrder.get(order.id);
      return {
        ...order,
        wipAvailableKg: Number(wip?.availableKg ?? 0),
        wipPhysicalKg: Number(wip?.physicalKg ?? 0),
        wipReservedKg: Number(wip?.reservedKg ?? 0),
        wipAvailableCost: Number(wip?.availableCost ?? 0),
        wipProducedKg: Number(wip?.producedKg ?? 0),
        wipConsumedKg: Number(wip?.consumedKg ?? 0),
      };
    });
  }

  @Get("available-lots")
  async listAvailableLots(@Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const lots = await this.production.database.coffeeLot.findMany({
      where: {
        companyId: actor.companyId,
        status: "APPROVED",
        currentWeightKg: { gt: 0 },
      },
      include: { supplier: true, warehouse: true },
      orderBy: { receivedAt: "asc" },
    });
    return lots.map((lot) => ({
      id: lot.id,
      code: lot.code,
      origin: lot.origin,
      harvest: lot.harvest,
      variety: lot.variety,
      qualityScore: lot.qualityScore === null ? null : Number(lot.qualityScore),
      intendedLines: lot.intendedLines,
      availableQuantityKg: Number(lot.currentWeightKg),
      reservedQuantityKg: Number(lot.reservedWeightKg),
      realCostPerKg:
        Number(lot.initialWeightKg) > 0
          ? Number(lot.landedCost) / Number(lot.initialWeightKg)
          : 0,
      supplier: lot.supplier.name,
      warehouse: lot.warehouse.name,
    }));
  }

  @Get("options")
  async productionOptions(@Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const [warehouses, resources, users] = await Promise.all([
      this.production.database.warehouse.findMany({
        where: { companyId: actor.companyId, type: "FINISHED_GOODS" },
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
      }),
      this.production.database.productiveResource.findMany({
        where: { companyId: actor.companyId, active: true },
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
      }),
      this.production.database.user.findMany({
        where: { companyId: actor.companyId, active: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);
    return { warehouses, resources, users };
  }

  @Get("orders/:id/packaging-demand")
  async packagingDemand(@Param("id") id: string, @Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const order = await this.production.database.productionOrder.findFirst({
      where: { id, companyId: actor.companyId },
      select: { id: true, productVariant: { select: { productId: true } } },
    });
    if (!order)
      throw new NotFoundException("Ordem de produção não encontrada.");
    if (!order.productVariant)
      throw new BadRequestException(
        "A OP precisa estar vinculada a um perfil de produto.",
      );
    return this.production.database.$queryRawUnsafe<any[]>(
      `WITH active_reservations AS (
         SELECT "salesOrderItemId",SUM(quantity)::int AS reserved
           FROM "InventoryReservation"
          WHERE "companyId"=$1 AND status='ACTIVE'
          GROUP BY "salesOrderItemId"
       ), stock AS (
         SELECT "productVariantId",SUM("quantityOnHand"-"reservedQuantity")::int AS available
           FROM "FinishedProduct"
          WHERE "companyId"=$1
          GROUP BY "productVariantId"
       ), open_items AS (
         SELECT soi.id AS "salesOrderItemId",so.id AS "salesOrderId",
                COALESCE(so."orderNumber",so.code) AS "orderNumber",so."orderedAt",
                c.name AS "customerName",soi."productVariantId",soi.sku,soi."productName",
                pv."netWeightGrams",soi.quantity,
                COALESCE(ar.reserved,0)::int AS "reservedUnits",
                COALESCE(st.available,0)::int AS "availableFinishedUnits",
                GREATEST(soi.quantity-COALESCE(ar.reserved,0),0)::int AS "openUnits"
           FROM "SalesOrderItem" soi
           JOIN "SalesOrder" so ON so.id=soi."salesOrderId"
           JOIN "Customer" c ON c.id=so."customerId"
           JOIN "ProductVariant" pv ON pv.id=soi."productVariantId"
           JOIN "Product" product ON product.id=pv."productId"
           LEFT JOIN active_reservations ar ON ar."salesOrderItemId"=soi.id
           LEFT JOIN stock st ON st."productVariantId"=soi."productVariantId"
          WHERE so."companyId"=$1
            AND so.status::text IN ('CONFIRMED','IN_PRODUCTION')
            AND COALESCE(product."baseCoffeeProductId",pv."productId")=$2
       ), allocated AS (
         SELECT open_items.*,
                COALESCE(SUM("openUnits") OVER (
                  PARTITION BY "productVariantId"
                  ORDER BY "orderedAt","salesOrderItemId"
                  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                ),0)::int AS "priorDemand"
           FROM open_items
       )
       SELECT *,
              GREATEST(0,"openUnits"-GREATEST(0,"availableFinishedUnits"-"priorDemand"))::int AS "requiredPackages",
              ROUND((GREATEST(0,"openUnits"-GREATEST(0,"availableFinishedUnits"-"priorDemand"))*"netWeightGrams")::numeric/1000,3) AS "requiredKg"
         FROM allocated
        WHERE GREATEST(0,"openUnits"-GREATEST(0,"availableFinishedUnits"-"priorDemand")) > 0
        ORDER BY "orderedAt","orderNumber","productName"`,
      actor.companyId,
      order.productVariant.productId,
    );
  }

  /** Plano de embalagem de um pedido de venda (só leitura). */
  @Get("sales-orders/:id/packaging-plan")
  async salesOrderPackagingPlan(@Param("id") id: string, @Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const items = await this.production.database.$queryRawUnsafe<PackagingItemRow[]>(
      `SELECT soi.id AS "salesOrderItemId",soi."productVariantId",soi."productName",soi.sku,soi.quantity::int AS quantity,
              pv."netWeightGrams"::int AS "packageWeightG",
              COALESCE(product."baseCoffeeProductId",pv."productId") AS "coffeeProductId",
              base.name AS "coffeeName",COALESCE(subline.name,line.name) AS "lineName",
              COALESCE(subline.code::text,line.code::text) AS "lineCode",
              CASE WHEN subline.id IS NOT NULL THEN line.name END AS "originalLineName",
              sub."substitutedByName",
              COALESCE((SELECT SUM(GREATEST(w."availableKg"-w."reservedKg",0))
                FROM "RoastedWipLot" w
                JOIN "ProductionOrder" source_op ON source_op.id=w."productionOrderId"
                JOIN "ProductVariant" source_variant ON source_variant.id=COALESCE(w."productVariantId",source_op."productVariantId")
                JOIN "Product" source_product ON source_product.id=source_variant."productId"
                WHERE w."companyId"=$1 AND source_product."productLineId"=COALESCE(sub."sourceProductLineId",base."productLineId")
                  AND w.status IN ('AVAILABLE','PARTIALLY_PACKED')),0)::float AS "lineAvailableKg",
              COALESCE((SELECT SUM(GREATEST(a."quantityKg"-a."consumedKg",0))
                FROM "RoastedWipReservation" r
                JOIN "RoastedWipReservationAllocation" a ON a."reservationId"=r.id
                WHERE r."companyId"=$1 AND r."salesOrderItemId"=soi.id
                  AND r.status IN ('PARTIAL','RESERVED')),0)::float AS "lineReservedForItemKg",
              COALESCE((SELECT SUM(r.quantity) FROM "InventoryReservation" r
                         WHERE r."salesOrderItemId"=soi.id AND r.status='ACTIVE'),0)::int AS "reservedUnits",
              GREATEST(0,COALESCE((SELECT MAX(fp."quantityOnHand"-fp."reservedQuantity") FROM "FinishedProduct" fp
                         WHERE fp."companyId"=$1 AND fp."productVariantId"=soi."productVariantId"),0))::int AS "finishedAvailable"
         FROM "SalesOrderItem" soi
         JOIN "SalesOrder" so ON so.id=soi."salesOrderId"
         JOIN "ProductVariant" pv ON pv.id=soi."productVariantId"
         JOIN "Product" product ON product.id=pv."productId"
         JOIN "Product" base ON base.id=COALESCE(product."baseCoffeeProductId",pv."productId")
         JOIN "ProductLine" line ON line.id=base."productLineId"
         LEFT JOIN "RoastedWipReservation" sub ON sub."salesOrderItemId"=soi.id
         LEFT JOIN "ProductLine" subline ON subline.id=sub."sourceProductLineId"
        WHERE so.id=$2 AND so."companyId"=$1 AND line.code::text<>'GREEN_COFFEE'
        ORDER BY soi.id`,
      actor.companyId,
      id,
    );
    if (!items.length) return { items: [] };
    const ops = await this.production.database.$queryRawUnsafe<PackagingOpRow[]>(
      `SELECT po.id,po.code,po.status::text AS status,pv."productId" AS "coffeeProductId",
              po."plannedWeightKg"::float AS "plannedKg",
              COALESCE((SELECT SUM(b."greenInputKg") FROM "ProductionBatch" b WHERE b."productionOrderId"=po.id),0)::float AS "greenInputKg",
              COALESCE((SELECT SUM(c."reservedKg") FROM "ProductionConsumption" c WHERE c."productionOrderId"=po.id),0)::float AS "reservedGreenKg",
              COALESCE((SELECT SUM(b."roastedOutputKg") FROM "ProductionBatch" b WHERE b."productionOrderId"=po.id),0)::float AS "roastedKg",
              COALESCE((SELECT SUM(m."totalWeightKg") FROM "FinishedGoodsMovement" m
                         WHERE m."productionOrderId"=po.id AND m.type::text='PRODUCTION_IN'),0)::float AS "packedKg",
              COALESCE((SELECT SUM(l."availableKg") FROM "RoastedWipLot" l
                         WHERE l."productionOrderId"=po.id AND l.status::text IN ('AVAILABLE','PARTIALLY_PACKED')),0)::float AS "wipKg",
              COALESCE((SELECT SUM(GREATEST(l."producedKg"-l."availableKg",0)) FROM "RoastedWipLot" l
                         WHERE l."productionOrderId"=po.id),0)::float AS "wipConsumedKg"
         FROM "ProductionOrder" po
         JOIN "ProductVariant" pv ON pv.id=po."productVariantId"
        WHERE po."companyId"=$1 AND pv."productId"=ANY($2::text[])
          AND po.status::text IN ('PLANNED','RESERVED','IN_PROGRESS','ROASTED','PACKAGING','COMPLETED')
        ORDER BY po."plannedAt" DESC
        LIMIT 200`,
      actor.companyId,
      [...new Set(items.map((item) => item.coffeeProductId))],
    );
    // Café torrado livre por linha: opções para usar outra linha só neste pedido.
    const lineOptions = await this.production.database.$queryRawUnsafe<Array<{ id: string; name: string; code: string; freeKg: number }>>(
      `SELECT line.id,line.name,line.code::text AS code,
              SUM(GREATEST(w."availableKg"-w."reservedKg",0))::float AS "freeKg"
         FROM "RoastedWipLot" w
         JOIN "ProductionOrder" source_op ON source_op.id=w."productionOrderId"
         JOIN "ProductVariant" source_variant ON source_variant.id=COALESCE(w."productVariantId",source_op."productVariantId")
         JOIN "Product" source_product ON source_product.id=source_variant."productId"
         JOIN "ProductLine" line ON line.id=source_product."productLineId"
        WHERE w."companyId"=$1 AND w.status IN ('AVAILABLE','PARTIALLY_PACKED') AND line.code::text<>'GREEN_COFFEE'
        GROUP BY line.id,line.name,line.code
       HAVING SUM(GREATEST(w."availableKg"-w."reservedKg",0))>0.0005
        ORDER BY line.name`,
      actor.companyId,
    );
    return {
      items: buildPackagingPlan(items, ops),
      lineOptions: lineOptions.map((option) => ({ ...option, freeKg: Math.round(Number(option.freeKg) * 1000) / 1000 })),
      canSubstituteLine: ["ADMIN", "EXECUTIVE"].includes(String(actor.role)),
      customerSuppliesPackaging: await customerSuppliesPackaging(this.production.database, actor.companyId, items[0]?.salesOrderItemId),
    };
  }

  /**
   * Usa café torrado de outra linha só neste item do pedido (ex.: Gourmet no
   * lugar de Clássicos). Solta a reserva atual e reserva na linha escolhida,
   * por ordem de torra. `productLineId: null` volta para a linha do produto.
   * Só a diretoria (José e Suzi) decide; quem decidiu fica registrado.
   */
  @Post("sales-orders/:id/items/:itemId/roasted-line")
  async substituteRoastedLine(
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Body() body: { productLineId?: string | null },
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    if (!["ADMIN", "EXECUTIVE"].includes(String(actor.role)))
      throw new ForbiddenException("Só a diretoria (José e Suzi) pode usar café de outra linha.");
    const requestedLineId = body?.productLineId ? String(body.productLineId) : null;
    return this.production.database.$transaction(async (transaction) => {
      const orders = await transaction.$queryRawUnsafe<Array<{ status: string }>>(
        `SELECT status::text AS status FROM "SalesOrder" WHERE id=$1 AND "companyId"=$2 FOR UPDATE`,
        id,
        actor.companyId,
      );
      if (!orders[0]) throw new NotFoundException("Pedido não encontrado.");
      if (!["CONFIRMED", "IN_PRODUCTION"].includes(orders[0].status))
        throw new BadRequestException("A linha do café só pode ser trocada antes da embalagem.");
      const rows = await transaction.$queryRawUnsafe<Array<{ id: string; requestedKg: number; status: string; baseLineId: string; baseLineName: string }>>(
        `SELECT r.id,r."requestedKg"::float AS "requestedKg",r.status,line.id AS "baseLineId",line.name AS "baseLineName"
           FROM "RoastedWipReservation" r
           JOIN "SalesOrderItem" soi ON soi.id=r."salesOrderItemId"
           JOIN "ProductVariant" pv ON pv.id=soi."productVariantId"
           JOIN "Product" product ON product.id=pv."productId"
           JOIN "Product" base ON base.id=COALESCE(product."baseCoffeeProductId",pv."productId")
           JOIN "ProductLine" line ON line.id=base."productLineId"
          WHERE r."salesOrderItemId"=$1 AND r."salesOrderId"=$2 AND r."companyId"=$3
          FOR UPDATE OF r`,
        itemId,
        id,
        actor.companyId,
      );
      const reservation = rows[0];
      if (!reservation) throw new BadRequestException("Este item ainda não tem reserva de café torrado.");
      if (!["PENDING", "PARTIAL", "RESERVED"].includes(reservation.status))
        throw new BadRequestException("Este item já foi embalado; a linha do café não pode mais mudar.");
      const consumed = await transaction.$queryRawUnsafe<Array<{ n: number }>>(
        `SELECT COUNT(*)::int AS n FROM "RoastedWipReservationAllocation" WHERE "reservationId"=$1 AND "consumedKg">0`,
        reservation.id,
      );
      if (Number(consumed[0]?.n ?? 0) > 0)
        throw new BadRequestException("Parte do café deste item já foi embalada; a linha não pode mais mudar.");
      const targetLineId = requestedLineId && requestedLineId !== reservation.baseLineId ? requestedLineId : null;
      let targetLineName = reservation.baseLineName;
      if (targetLineId) {
        const lines = await transaction.$queryRawUnsafe<Array<{ name: string; code: string }>>(
          `SELECT name,code::text AS code FROM "ProductLine" WHERE id=$1 AND "companyId"=$2`,
          targetLineId,
          actor.companyId,
        );
        if (!lines[0] || lines[0].code === "GREEN_COFFEE") throw new BadRequestException("Linha de café inválida.");
        targetLineName = lines[0].name;
      }
      // Solta o que estava reservado para este item.
      const allocations = await transaction.$queryRawUnsafe<Array<{ wipLotId: string; quantityKg: number }>>(
        `SELECT "wipLotId","quantityKg"::float AS "quantityKg" FROM "RoastedWipReservationAllocation" WHERE "reservationId"=$1`,
        reservation.id,
      );
      for (const allocation of allocations)
        await transaction.$executeRawUnsafe(
          `UPDATE "RoastedWipLot" SET "reservedKg"=GREATEST("reservedKg"-$2,0),"updatedAt"=NOW() WHERE id=$1`,
          allocation.wipLotId,
          allocation.quantityKg,
        );
      await transaction.$executeRawUnsafe(`DELETE FROM "RoastedWipReservationAllocation" WHERE "reservationId"=$1`, reservation.id);
      // Reserva de novo, na linha escolhida, por ordem de torra.
      const lots = await transaction.$queryRawUnsafe<Array<{ id: string; available: number }>>(
        `SELECT w.id,(w."availableKg"-w."reservedKg")::float AS available
           FROM "RoastedWipLot" w
           JOIN "ProductionOrder" source_op ON source_op.id=w."productionOrderId"
           JOIN "ProductVariant" source_variant ON source_variant.id=COALESCE(w."productVariantId",source_op."productVariantId")
           JOIN "Product" source_product ON source_product.id=source_variant."productId"
          WHERE w."companyId"=$1 AND source_product."productLineId"=$2
            AND w.status IN ('AVAILABLE','PARTIALLY_PACKED')
            AND w."availableKg"-w."reservedKg">0.0005
          ORDER BY w."producedAt",w.id
          FOR UPDATE OF w`,
        actor.companyId,
        targetLineId ?? reservation.baseLineId,
      );
      const freeKg = lots.reduce((sum, lot) => sum + Number(lot.available), 0);
      if (targetLineId && freeKg + 0.0005 < reservation.requestedKg)
        throw new BadRequestException(
          `A linha ${targetLineName} tem só ${freeKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg torrados livres; o item precisa de ${reservation.requestedKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg.`,
        );
      let remainingKg = reservation.requestedKg;
      for (const lot of lots) {
        if (remainingKg <= 0.0005) break;
        const takeKg = Number(Math.min(Number(lot.available), remainingKg).toFixed(3));
        if (takeKg <= 0) continue;
        await transaction.$executeRawUnsafe(
          `UPDATE "RoastedWipLot" SET "reservedKg"="reservedKg"+$2,"updatedAt"=NOW() WHERE id=$1`,
          lot.id,
          takeKg,
        );
        await transaction.$executeRawUnsafe(
          `INSERT INTO "RoastedWipReservationAllocation" (id,"companyId","reservationId","wipLotId","quantityKg","consumedKg","createdAt")
           VALUES ($1,$2,$3,$4,$5,0,NOW())`,
          randomUUID(),
          actor.companyId,
          reservation.id,
          lot.id,
          takeKg,
        );
        remainingKg = Number((remainingKg - takeKg).toFixed(3));
      }
      const reservedKg = Number((reservation.requestedKg - Math.max(0, remainingKg)).toFixed(3));
      await transaction.$executeRawUnsafe(
        `UPDATE "RoastedWipReservation"
            SET "reservedKg"=$2,
                status=CASE WHEN $2 >= "requestedKg"-0.0005 THEN 'RESERVED' WHEN $2 > 0 THEN 'PARTIAL' ELSE 'PENDING' END,
                "sourceProductLineId"=$3,"substitutedById"=$4,"substitutedByName"=$5,"substitutedAt"=CASE WHEN $3::text IS NULL THEN NULL ELSE NOW() END,
                "updatedAt"=NOW()
          WHERE id=$1`,
        reservation.id,
        reservedKg,
        targetLineId,
        targetLineId ? actor.id : null,
        targetLineId ? (actor.name ?? null) : null,
      );
      this.logger.warn(
        `Café de outra linha no pedido ${id}, item ${itemId}: ${targetLineId ? `${targetLineName} no lugar de ${reservation.baseLineName}` : `voltou para ${reservation.baseLineName}`} por ${actor.name ?? actor.id}`,
      );
      return { lineName: targetLineName, reservedKg, requestedKg: reservation.requestedKg, substituted: Boolean(targetLineId) };
    });
  }

  @Get("orders/:id")
  async getOrder(@Param("id") id: string, @Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const order = await this.production.database.productionOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: {
        blend: true,
        productVariant: {
          include: { product: { include: { productLine: true } } },
        },
        consumptions: {
          include: { coffeeLot: { include: { supplier: true } } },
        },
        batches: true,
        packagingConsumptions: true,
        finishedGoodsMovements: true,
        industrialEvents: { orderBy: { occurredAt: "asc" } },
        costEvents: { orderBy: { occurredAt: "asc" } },
      },
    });
    if (!order)
      throw new NotFoundException("Ordem de produção não encontrada.");
    return order;
  }

  @Get("orders/:id/utility-costs")
  async getUtilityCosts(@Param("id") id: string, @Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const [order, resource] = await Promise.all([
      this.production.database.productionOrder.findFirst({
        where: { id, companyId: actor.companyId },
        select: {
          id: true,
          batches: { select: { greenInputKg: true } },
        },
      }),
      this.production.database.productiveResource.findFirst({
        where: {
          companyId: actor.companyId,
          code: "TOR-01",
          active: true,
        },
        select: {
          id: true,
          code: true,
          name: true,
          energyConsumption: true,
          energyRatePerKwh: true,
          gasConsumption: true,
          gasRatePerUnit: true,
        },
      }),
    ]);
    if (!order)
      throw new NotFoundException("Ordem de produção não encontrada.");
    if (!resource)
      return {
        configured: false,
        reason: "Configure o recurso TOR-01 para calcular energia e gás.",
      };
    const estimate = calculateRoasterUtilityCost({
      batchCount: calculateRoastCycleCount(
        order.batches.map((batch) => Number(batch.greenInputKg)),
      ),
      energyConsumptionKwhPerHour: Number(resource.energyConsumption),
      energyRatePerKwh: Number(resource.energyRatePerKwh),
      gasConsumptionKgPerHour: Number(resource.gasConsumption),
      gasRatePerKg: Number(resource.gasRatePerUnit),
    });
    return {
      configured: true,
      resource: { id: resource.id, code: resource.code, name: resource.name },
      ...estimate,
    };
  }

  @Post("orders")
  async createOrder(@Body() body: CreateOrderBody, @Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    if (!body.allocations.length || body.plannedWeightKg <= 0)
      throw new BadRequestException("Informe quantidade e lotes da OP.");
    const reservedTotal = body.allocations.reduce(
      (sum, item) => sum + item.reservedKg,
      0,
    );
    const percentageTotal = body.allocations.reduce(
      (sum, item) => sum + item.percentage,
      0,
    );
    if (Math.abs(reservedTotal - body.plannedWeightKg) > 0.001)
      throw new BadRequestException(
        "A reserva deve ser igual à quantidade planejada.",
      );
    if (Math.abs(percentageTotal - 100) > 0.01)
      throw new BadRequestException(
        "A participação dos lotes deve somar 100%.",
      );
    if (
      new Set(body.allocations.map((item) => item.coffeeLotId)).size !==
      body.allocations.length
    )
      throw new BadRequestException("Um lote não pode ser duplicado na OP.");
    return this.production.database.$transaction(
      async (transaction) => {
        const variant = body.productId
          ? (
              await this.production.requireProductionProduct(
                transaction,
                body.productId,
              )
            ).variant
          : await this.production.requireActiveVariant(
              transaction,
              body.productVariantId,
            );
        const companyId = variant.product.productLine.companyId;
        if (companyId !== actor.companyId)
          throw new BadRequestException(
            "SKU não pertence à empresa da sessão.",
          );
        const lots = await transaction.coffeeLot.findMany({
          where: {
            id: { in: body.allocations.map((item) => item.coffeeLotId) },
            companyId,
          },
        });
        if (lots.length !== body.allocations.length)
          throw new BadRequestException(
            "Um ou mais lotes não foram encontrados.",
          );
        for (const allocation of body.allocations) {
          const lot = lots.find((item) => item.id === allocation.coffeeLotId)!;
          if (lot.status !== "APPROVED")
            throw new BadRequestException(
              `Lote ${lot.code} não está liberado pela Qualidade.`,
            );
          if (Number(lot.currentWeightKg) < allocation.reservedKg)
            throw new BadRequestException(
              `Saldo insuficiente no lote ${lot.code}.`,
            );
        }
        // Lote de outra linha (ex.: Raros num produto Gourmet): avisa o impacto
        // e só a diretoria (José e Suzi) pode confirmar.
        const productLine = String((variant.product as { productLine?: { code?: string } }).productLine?.code ?? "");
        if (productLine) {
          const sameLine = await transaction.$queryRawUnsafe<Array<{ perKg: number | null }>>(
            `SELECT (SUM(COALESCE(NULLIF("landedCost",0),"purchaseCost"))/NULLIF(SUM("initialWeightKg"),0))::float AS "perKg"
               FROM "CoffeeLot" WHERE "companyId"=$1 AND status::text='APPROVED' AND $2=ANY("intendedLines")
                AND COALESCE(NULLIF("landedCost",0),"purchaseCost")>0`, companyId, productLine,
          );
          const mismatches = lineMismatches(productLine, lots.map((l) => ({
            code: l.code,
            lines: l.intendedLines,
            costPerKg: Number(l.initialWeightKg) > 0 ? Number(Number(l.landedCost) > 0 ? l.landedCost : l.purchaseCost) / Number(l.initialWeightKg) : null,
          })), sameLine[0]?.perKg ?? null);
          if (mismatches.length) {
            const leadership = ["ADMIN", "EXECUTIVE"].includes(String(actor.role));
            if (!body.confirmLineOverride)
              throw new ConflictException({
                code: "LINE_MISMATCH",
                message: "Lote de outra linha nesta ordem. Confirme o impacto antes de seguir.",
                mismatches,
                canOverride: leadership,
              });
            if (!leadership)
              throw new ForbiddenException("Só a diretoria (José e Suzi) pode usar lote de outra linha.");
            this.logger.warn(`Lote de outra linha confirmado por ${actor.name ?? actor.id}: ${mismatches.map((m) => `${m.lotCode} → ${m.productLine} (${m.impact})`).join("; ")}`);
          }
        }
        // Da Gourmet para cima a torra é para Espresso ou para Filtro; a
        // Superior é um só café de entrada, sem essa escolha.
        const purpose = String(body.roastPurpose ?? "").toUpperCase();
        const needsPurpose = ["GOURMET", "CLASSICOS", "EPICOS", "RAROS"].includes(productLine);
        if (needsPurpose && !["ESPRESSO", "FILTRO"].includes(purpose))
          throw new BadRequestException("Escolha se a torra é para Espresso ou para Filtro.");
        const order = await transaction.productionOrder.create({
          data: {
            companyId,
            code: body.code,
            roastPurpose: needsPurpose ? (purpose as "ESPRESSO" | "FILTRO") : null,
            productVariantId: variant.id,
            productName: variant.product.name,
            sku: variant.sku,
            plannedWeightKg: body.plannedWeightKg,
            plannedAt: new Date(body.plannedAt),
            responsible: body.responsible,
            priority: body.priority ?? ProductionPriority.NORMAL,
            blendId: body.blendId,
            status: ProductionStatus.RESERVED,
          },
        });
        for (const allocation of body.allocations) {
          const lot = lots.find((item) => item.id === allocation.coffeeLotId)!;
          const availableAfter =
            Number(lot.currentWeightKg) - allocation.reservedKg;
          const reservedAfter =
            Number(lot.reservedWeightKg) + allocation.reservedKg;
          await transaction.coffeeLot.update({
            where: { id: lot.id },
            data: {
              currentWeightKg: new Prisma.Decimal(availableAfter),
              reservedWeightKg: new Prisma.Decimal(reservedAfter),
            },
          });
          await transaction.productionConsumption.create({
            data: {
              companyId,
              productionOrderId: order.id,
              coffeeLotId: lot.id,
              reservedKg: allocation.reservedKg,
              percentage: allocation.percentage,
              realCostPerKg:
                Number(lot.initialWeightKg) > 0
                  ? Number(lot.landedCost) / Number(lot.initialWeightKg)
                  : 0,
            },
          });
          await transaction.industrialEvent.create({
            data: {
              companyId,
              productionOrderId: order.id,
              coffeeLotId: lot.id,
              warehouseId: lot.warehouseId,
              type: EventType.ADJUSTMENT,
              quantityKg: allocation.reservedKg,
              metadata: {
                movementType: "production-reservation",
                orderCode: body.code,
                availableAfterKg: availableAfter,
                reservedAfterKg: reservedAfter,
              },
            },
          });
        }
        return order;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  @Post("orders/:id/batches")
  async createBatch(
    @Param("id") id: string,
    @Body() body: CreateBatchBody,
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    if (body.greenInputKg <= 0 || body.roastedOutputKg <= 0)
      throw new BadRequestException(
        "Pesos da torra devem ser maiores que zero.",
      );
    let loss;
    try {
      validateRoastBatchCapacity(body.greenInputKg);
      loss = calculateRoastMetrics(body.greenInputKg, body.roastedOutputKg);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Pesos da torra inválidos.",
      );
    }
    return this.production.database.$transaction(
      async (transaction) => {
        const order = await transaction.productionOrder.findFirst({
          where: { id, companyId: actor.companyId },
          include: { consumptions: { include: { coffeeLot: true } } },
        });
        if (!order)
          throw new NotFoundException("Ordem de produção não encontrada.");
        if (!(
          order.status === ProductionStatus.RESERVED ||
          order.status === ProductionStatus.IN_PROGRESS ||
          order.status === ProductionStatus.ROASTED
        ))
          throw new BadRequestException(
            "A OP não está disponível para registrar torra.",
          );
        if (new Date(body.completedAt) < new Date(body.startedAt))
          throw new BadRequestException(
            "O término da torra não pode ser anterior ao início.",
          );
        const consumptionIds = order.consumptions.filter((item) =>
          body.coffeeLotIds.includes(item.coffeeLotId),
        );
        if (!consumptionIds.length)
          throw new BadRequestException(
            "O batch deve utilizar lotes reservados pela OP.",
          );
        const reservedTotal = order.consumptions.reduce(
          (sum, item) => sum + Number(item.reservedKg),
          0,
        );
        const alreadyRoasted = await transaction.productionBatch.aggregate({
          where: { productionOrderId: id },
          _sum: { greenInputKg: true },
        });
        const roastedInputTotal =
          Number(alreadyRoasted._sum.greenInputKg ?? 0) + body.greenInputKg;
        if (roastedInputTotal > reservedTotal + 0.001)
          throw new BadRequestException(
            "A torra não pode consumir mais café do que o reservado pela OP.",
          );
        const batch = await transaction.productionBatch.create({
          data: {
            companyId: order.companyId,
            productionOrderId: id,
            code: body.code,
            machine: body.machine,
            operator: body.operator,
            greenInputKg: body.greenInputKg,
            roastedOutputKg: body.roastedOutputKg,
            lossKg: loss.lossKg,
            lossPercent: loss.lossPercent,
            startedAt: new Date(body.startedAt),
            completedAt: new Date(body.completedAt),
            curveData: body.curveData as Prisma.InputJsonValue | undefined,
            notes: body.notes,
          },
        });
        // Set, not increment: the columns start NULL and NULL + x stays NULL.
        await transaction.productionOrder.update({
          where: { id },
          data: {
            status: ProductionStatus.ROASTED,
            actualInputKg: new Prisma.Decimal(
              (Number(order.actualInputKg ?? 0) + body.greenInputKg).toFixed(3),
            ),
            actualOutputKg: new Prisma.Decimal(
              (Number(order.actualOutputKg ?? 0) + body.roastedOutputKg).toFixed(3),
            ),
            startedAt: order.startedAt ?? new Date(body.startedAt),
          },
        });
        // The green coffee leaves the lot when it is roasted. In the bulk
        // flow the order often never reaches "completed", so waiting for it
        // kept roasted coffee counted as reserved green stock.
        for (const portion of greenConsumptionPortions(consumptionIds, body.greenInputKg)) {
          await transaction.coffeeLot.update({
            where: { id: portion.coffeeLotId },
            data: { reservedWeightKg: { decrement: portion.quantityKg } },
          });
          await transaction.productionConsumption.update({
            where: { id: portion.consumptionId },
            data: { consumedKg: { increment: portion.quantityKg } },
          });
          await transaction.industrialEvent.create({
            data: {
              companyId: order.companyId,
              productionOrderId: id,
              coffeeLotId: portion.coffeeLotId,
              warehouseId: portion.warehouseId,
              type: EventType.TRANSFER,
              quantityKg: portion.quantityKg,
              metadata: {
                movementType: "production-consumption",
                orderCode: order.code,
                batchId: batch.id,
              },
            },
          });
        }
        await transaction.productionConsumption.updateMany({
          where: {
            id: { in: consumptionIds.map((item) => item.id) },
            productionBatchId: null,
          },
          data: { productionBatchId: batch.id },
        });
        await transaction.industrialEvent.createMany({
          data: [
            {
              companyId: order.companyId,
              productionOrderId: id,
              type: EventType.ROAST,
              quantityKg: body.roastedOutputKg,
              metadata: {
                batchId: batch.id,
                machine: body.machine,
                operator: body.operator,
              },
            },
            {
              companyId: order.companyId,
              productionOrderId: id,
              type: EventType.LOSS,
              quantityKg: loss.lossKg,
              metadata: { batchId: batch.id, lossPercent: loss.lossPercent },
            },
          ],
        });
        return batch;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  @Post("orders/:id/packaging/start")
  async startPackaging(@Param("id") id: string, @Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const order = await this.production.database.productionOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: { batches: true, consumptions: true },
    });
    if (!order)
      throw new NotFoundException("Ordem de produção não encontrada.");
    if (!(
      order.status === ProductionStatus.ROASTED ||
      order.status === ProductionStatus.PACKAGING
    ))
      throw new BadRequestException(
        "Registre a torra antes de iniciar a embalagem.",
      );
    const reservedKg = order.consumptions.reduce(
      (sum, item) => sum + Number(item.reservedKg),
      0,
    );
    const roastedInputKg = order.batches.reduce(
      (sum, item) => sum + Number(item.greenInputKg),
      0,
    );
    if (Math.abs(reservedKg - roastedInputKg) > 0.001)
      throw new BadRequestException(
        `Ainda faltam ${(reservedKg - roastedInputKg).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg para concluir a torra da OP.`,
      );
    return this.production.database.productionOrder.update({
      where: { id },
      data: { status: ProductionStatus.PACKAGING },
    });
  }

  @Post("orders/:id/complete")
  async completeOrder(
    @Param("id") id: string,
    @Body() body: CompleteOrderBody,
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    if (body.finishedOutputKg <= 0 || body.producedPackages <= 0)
      throw new BadRequestException(
        "Produção acabada deve ser maior que zero.",
      );
    return this.production.database.$transaction(
      async (transaction) => {
        const order = await transaction.productionOrder.findFirst({
          where: { id, companyId: actor.companyId },
          include: {
            consumptions: { include: { coffeeLot: true } },
            batches: true,
            costEvents: true,
            productVariant: {
              include: { product: { include: { productLine: true } } },
            },
          },
        });
        if (!order)
          throw new NotFoundException("Ordem de produção não encontrada.");
        const idempotencyKey = `PRODUCTION_IN:${order.id}`;
        const existingMovement =
          await transaction.finishedGoodsMovement.findUnique({
            where: { idempotencyKey },
            include: { finishedProduct: true },
          });
        if (existingMovement)
          return {
            orderId: id,
            movementId: existingMovement.id,
            productVariantId: existingMovement.productVariantId,
            sku: existingMovement.finishedProduct.sku,
            packageWeightG: existingMovement.finishedProduct.packageWeightG,
            idempotent: true,
            balance: {
              physicalUnits: existingMovement.finishedProduct.quantityOnHand,
              reservedUnits: existingMovement.finishedProduct.reservedQuantity,
              availableUnits:
                existingMovement.finishedProduct.quantityOnHand -
                existingMovement.finishedProduct.reservedQuantity,
            },
          };
        if (!(
          order.status === ProductionStatus.ROASTED ||
          order.status === ProductionStatus.PACKAGING
        ))
          throw new BadRequestException(
            "A OP precisa estar torrada antes do empacotamento.",
          );
        const reservedInputKg = order.consumptions.reduce(
          (sum, item) => sum + Number(item.reservedKg),
          0,
        );
        const roastedInputKg = order.batches.reduce(
          (sum, item) => sum + Number(item.greenInputKg),
          0,
        );
        if (Math.abs(reservedInputKg - roastedInputKg) > 0.001)
          throw new BadRequestException(
            "Conclua a torra de todo o café reservado antes de empacotar.",
          );
        const totalRoastedOutputKg = order.batches.reduce(
          (sum, item) => sum + Number(item.roastedOutputKg),
          0,
        );
        if (body.finishedOutputKg > totalRoastedOutputKg + 0.001)
          throw new BadRequestException(
            "O peso empacotado não pode superar o peso torrado.",
          );
        let warehouse = body.warehouseId
          ? await transaction.warehouse.findFirst({
              where: {
                id: body.warehouseId,
                companyId: actor.companyId,
                type: "FINISHED_GOODS",
              },
            })
          : await transaction.warehouse.findFirst({
              where: {
                companyId: actor.companyId,
                type: "FINISHED_GOODS",
              },
              orderBy: { createdAt: "asc" },
            });
        if (body.warehouseId && !warehouse)
          throw new BadRequestException(
            "O destino informado não é um armazém de produto acabado desta empresa.",
          );
        if (!warehouse) {
          warehouse = await transaction.warehouse.create({
            data: {
              id: randomUUID(),
              companyId: actor.companyId,
              name: "Produto Acabado",
              code: "PA",
              type: "FINISHED_GOODS",
            },
          });
        }
        const targetVariantId = body.productVariantId ?? order.productVariantId;
        const officialVariant = targetVariantId
          ? await this.production.requireActiveVariant(
              transaction,
              targetVariantId,
            )
          : null;
        if (
          officialVariant &&
          order.productVariant &&
          (officialVariant.product.baseCoffeeProductId ??
            officialVariant.productId) !== order.productVariant.productId
        )
          throw new BadRequestException(
            "Escolha uma apresentação do mesmo produto da OP.",
          );
        if (officialVariant) {
          const packedWeightKg =
            (body.producedPackages * officialVariant.netWeightGrams) / 1000;
          if (Math.abs(packedWeightKg - body.finishedOutputKg) > 0.01)
            throw new BadRequestException(
              "O peso acabado deve corresponder à quantidade e à apresentação dos pacotes.",
            );
        }
        const consumedCost = order.consumptions.reduce(
          (sum, item) =>
            sum + Number(item.reservedKg) * Number(item.realCostPerKg),
          0,
        );
        const lossKg = order.batches.reduce(
          (sum, item) => sum + Number(item.lossKg),
          0,
        );
        const averageCoffeeCost = order.consumptions.reduce(
          (sum, item) =>
            sum + (Number(item.realCostPerKg) * Number(item.percentage)) / 100,
          0,
        );
        const suppliedPackaging = await customerSuppliesPackaging(transaction, actor.companyId, body.salesOrderItemId);
        const packagingMaterials = suppliedPackagingMaterials(body.packaging, suppliedPackaging);
        const packagingCost = packagingMaterials.reduce(
          (sum, item) => sum + item.quantity * item.unitCost,
          0,
        );
        const roastedOutputKg =
          Number(order.actualOutputKg) ||
          order.batches.reduce(
            (sum, batch) => sum + Number(batch.roastedOutputKg),
            0,
          );
        const roaster = await transaction.productiveResource.findFirst({
          where: {
            companyId: order.companyId,
            code: "TOR-01",
            active: true,
          },
        });
        const automaticUtilities =
          roaster && order.batches.length
            ? calculateRoasterUtilityCost({
                batchCount: calculateRoastCycleCount(
                  order.batches.map((batch) => Number(batch.greenInputKg)),
                ),
                energyConsumptionKwhPerHour: Number(roaster.energyConsumption),
                energyRatePerKwh: Number(roaster.energyRatePerKwh),
                gasConsumptionKgPerHour: Number(roaster.gasConsumption),
                gasRatePerKg: Number(roaster.gasRatePerUnit),
              })
            : null;
        const resolvedEnergyCost =
          automaticUtilities?.energyCost ?? body.energyCost;
        const resolvedGasCost =
          automaticUtilities?.gasCost ?? body.gasCost ?? 0;
        const roastStageAllocation = allocateRoastStageCosts({
          greenCoffeeConsumedCost: consumedCost - lossKg * averageCoffeeCost,
          roastLossCost: lossKg * averageCoffeeCost,
          energyCost: resolvedEnergyCost,
          gasCost: resolvedGasCost,
          roastedOutputKg,
          finishedOutputKg: body.finishedOutputKg,
        });
        const cost = calculateProductionCost({
          greenCoffeeConsumedCost:
            roastStageAllocation.allocatedGreenCoffeeConsumedCost,
          roastLossCost: roastStageAllocation.allocatedRoastLossCost,
          packagingCost,
          suppliesCost: body.suppliesCost,
          laborCost: body.laborCost,
          energyCost: roastStageAllocation.allocatedEnergyCost,
          gasCost: roastStageAllocation.allocatedGasCost,
          otherIndustrialCosts: body.otherIndustrialCosts,
          roastedOutputKg,
          finishedOutputKg: body.finishedOutputKg,
          producedPackages: body.producedPackages,
          standardCostPerKg: body.standardCostPerKg,
          sku: order.sku,
          sourceCostEventIds: order.costEvents.map((item) => item.id),
        });
        for (const consumption of order.consumptions) {
          // Roasting already took what it used out of the lot; only the rest
          // of the reservation is consumed now.
          const remainingKg = Number(
            Math.max(0, Number(consumption.reservedKg) - Number(consumption.consumedKg ?? 0)).toFixed(3),
          );
          if (remainingKg <= 0) continue;
          if (Number(consumption.coffeeLot.reservedWeightKg) + 0.0005 < remainingKg)
            throw new BadRequestException(
              `Reserva inconsistente no lote ${consumption.coffeeLot.code}.`,
            );
          await transaction.coffeeLot.update({
            where: { id: consumption.coffeeLotId },
            data: { reservedWeightKg: { decrement: remainingKg } },
          });
          await transaction.productionConsumption.update({
            where: { id: consumption.id },
            data: { consumedKg: consumption.reservedKg },
          });
          await transaction.industrialEvent.create({
            data: {
              companyId: order.companyId,
              productionOrderId: id,
              coffeeLotId: consumption.coffeeLotId,
              warehouseId: consumption.coffeeLot.warehouseId,
              type: EventType.TRANSFER,
              quantityKg: remainingKg,
              metadata: {
                movementType: "production-consumption",
                orderCode: order.code,
              },
            },
          });
        }
        await transaction.packagingConsumption.createMany({
          data: packagingMaterials.map((item) => ({
            companyId: order.companyId,
            productionOrderId: id,
            materialType: item.materialType,
            materialName: item.materialName,
            sku: item.sku,
            quantity: item.quantity,
            unit: item.unit,
            unitCost: item.unitCost,
            totalCost: item.quantity * item.unitCost,
          })),
        });
        let finishedProduct = officialVariant
          ? await transaction.finishedProduct.findFirst({
              where: {
                productVariantId: officialVariant.id,
                warehouseId: warehouse.id,
              },
            })
          : null;
        if (!finishedProduct && officialVariant) {
          finishedProduct = await transaction.finishedProduct.create({
            data: {
              companyId: officialVariant.product.productLine.companyId,
              blendId: order.blendId,
              productionOrderId: order.id,
              productVariantId: officialVariant.id,
              warehouseId: warehouse.id,
              sku: officialVariant.sku,
              name: officialVariant.product.name,
              line: officialVariant.product.productLine.code,
              packageWeightG: officialVariant.netWeightGrams,
              quantityOnHand: 0,
              reservedQuantity: 0,
              standardPrice: 0,
            },
          });
        }
        if (!finishedProduct && body.finishedProductId)
          finishedProduct = await transaction.finishedProduct.findFirst({
            where: { id: body.finishedProductId, companyId: actor.companyId },
          });
        if (!finishedProduct)
          throw new BadRequestException(
            officialVariant
              ? "Não foi possível criar o saldo do SKU no armazém informado."
              : "Produto acabado legado não encontrado.",
          );
        if (
          officialVariant &&
          finishedProduct.productVariantId !== officialVariant.id
        )
          throw new BadRequestException(
            "O saldo de produto acabado não corresponde ao SKU da OP.",
          );
        if (!officialVariant)
          throw new BadRequestException(
            "O empacotamento por pedido exige um SKU oficial ativo.",
          );
        const packagingDemand = await this.requirePackagingDemand(
          transaction,
          actor.companyId,
          body.salesOrderItemId,
          officialVariant.id,
          finishedProduct.id,
          body.producedPackages,
        );
        const updatedBalance = await transaction.finishedProduct.update({
          where: { id: finishedProduct.id },
          data: {
            quantityOnHand: { increment: body.producedPackages },
            productVariantId:
              finishedProduct.productVariantId ?? officialVariant?.id,
          },
        });
        const reservation = await this.reservePackagedOrderItem(
          transaction,
          packagingDemand,
          finishedProduct.id,
          warehouse.id,
        );
        const movement = await transaction.finishedGoodsMovement.create({
          data: {
            companyId: order.companyId,
            productionOrderId: id,
            salesOrderId: packagingDemand.item.salesOrderId,
            salesOrderItemId: packagingDemand.item.id,
            reservationId: reservation.id,
            productVariantId: officialVariant?.id,
            finishedProductId: finishedProduct.id,
            warehouseId: warehouse.id,
            type: officialVariant ? "PRODUCTION_IN" : "ENTRY",
            packageQuantity: body.producedPackages,
            unit: "UN",
            totalWeightKg: body.finishedOutputKg,
            sourceType: "SALES_ORDER_PACKAGING",
            sourceId: packagingDemand.item.salesOrderId,
            idempotencyKey,
            reason: `Empacotamento da ${order.code} para o pedido ${packagingDemand.item.salesOrder.orderNumber ?? packagingDemand.item.salesOrder.code}`,
          },
        });
        const roastCostPerKg = new Prisma.Decimal(
          roastStageAllocation.roastCostPerKg,
        );
        await transaction.$executeRaw`
          UPDATE "RoastedWipLot"
          SET
            "costPerKg" = ${roastCostPerKg},
            "producedCost" = ROUND("producedKg" * ${roastCostPerKg}, 2),
            "availableCost" = ROUND("availableKg" * ${roastCostPerKg}, 2),
            "updatedAt" = CURRENT_TIMESTAMP
          WHERE "productionOrderId" = ${order.id}
        `;
        const existingTypes = new Set(
          order.costEvents.map((item) => item.type),
        );
        const costCenters = await transaction.costCenter.findMany({
          where: {
            companyId: order.companyId,
            code: { in: ["IND-TOR", "IND-EMP"] },
            active: true,
          },
        });
        const roastingCenter = costCenters.find(
          (item) => item.code === "IND-TOR",
        );
        const packagingCenter = costCenters.find(
          (item) => item.code === "IND-EMP",
        );
        if (!roastingCenter || !packagingCenter)
          throw new BadRequestException(
            "Configure os centros IND-TOR e IND-EMP antes de concluir a OP.",
          );
        if (roaster && automaticUtilities) {
          await transaction.productionResourceUsage.upsert({
            where: {
              productionOrderId_resourceId: {
                productionOrderId: order.id,
                resourceId: roaster.id,
              },
            },
            update: {
              machineHours: automaticUtilities.energyRuntimeHours,
              measuredEnergy: automaticUtilities.energyKwh,
              measuredGas: automaticUtilities.gasKg,
              notes: ROASTER_OPERATIONAL_USAGE_NOTE,
            },
            create: {
              productionOrderId: order.id,
              resourceId: roaster.id,
              machineHours: automaticUtilities.energyRuntimeHours,
              measuredEnergy: automaticUtilities.energyKwh,
              measuredGas: automaticUtilities.gasKg,
              notes: ROASTER_OPERATIONAL_USAGE_NOTE,
            },
          });
        }
        const newCosts = [
          {
            type: CostType.PACKAGING,
            amount: packagingCost,
            costCenterId: packagingCenter.id,
            nature: "DIRECT" as const,
          },
          {
            type: CostType.LABOR,
            amount: body.laborCost,
            costCenterId: packagingCenter.id,
            nature: "DIRECT" as const,
          },
          {
            type: CostType.ENERGY,
            amount: resolvedEnergyCost,
            costCenterId: roastingCenter.id,
            nature: "INDIRECT_INDUSTRIAL" as const,
          },
          {
            type: CostType.GAS,
            amount: resolvedGasCost,
            costCenterId: roastingCenter.id,
            nature: "INDIRECT_INDUSTRIAL" as const,
          },
          {
            type: CostType.SUPPLIES,
            amount: body.suppliesCost,
            costCenterId: packagingCenter.id,
            nature: "DIRECT" as const,
          },
          {
            type: CostType.OTHER,
            amount: body.otherIndustrialCosts,
            costCenterId: packagingCenter.id,
            nature: "INDIRECT_INDUSTRIAL" as const,
          },
        ].filter((item) => item.amount > 0 && !existingTypes.has(item.type));
        if (newCosts.length)
          await transaction.costEvent.createMany({
            data: newCosts.map((item) => ({
              companyId: order.companyId,
              productionOrderId: id,
              productVariantId: officialVariant?.id,
              costCenterId: item.costCenterId,
              type: item.type,
              nature: item.nature,
              amount: item.amount,
              description: `${order.code} • custo industrial confirmado`,
            })),
          });
        await transaction.productionOrder.update({
          where: { id },
          data: {
            status: ProductionStatus.COMPLETED,
            actualOutputKg: body.finishedOutputKg,
            completedAt: new Date(),
          },
        });
        const finalBalance =
          await transaction.finishedProduct.findUniqueOrThrow({
            where: { id: updatedBalance.id },
          });
        return {
          orderId: id,
          movementId: movement.id,
          productVariantId: officialVariant?.id,
          idempotent: false,
          balance: {
            physicalUnits: finalBalance.quantityOnHand,
            reservedUnits: finalBalance.reservedQuantity,
            availableUnits:
              finalBalance.quantityOnHand - finalBalance.reservedQuantity,
          },
          cost,
          utilities: automaticUtilities,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  @Post("orders/:id/packaging/complete-wip")
  async completeWipPackaging(
    @Param("id") id: string,
    @Body() body: CompleteWipPackagingBody,
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    const requestToken = String(body?.idempotencyKey ?? "").trim();
    if (!/^[A-Za-z0-9:_-]{8,128}$/.test(requestToken))
      throw new BadRequestException(
        "Informe uma chave de idempotência válida para o empacotamento.",
      );
    return this.production.database.$transaction(
      async (transaction) => {
        const idempotencyKey = `PRODUCTION_WIP_PACK:${id}:${requestToken}`;
        const existingMovement =
          await transaction.finishedGoodsMovement.findFirst({
            where: { idempotencyKey, companyId: actor.companyId },
            include: { finishedProduct: true },
          });
        if (existingMovement)
          return {
            orderId: id,
            movementId: existingMovement.id,
            idempotent: true,
            productVariantId: existingMovement.productVariantId,
            sku: existingMovement.finishedProduct.sku,
            packageWeightG: existingMovement.finishedProduct.packageWeightG,
            finishedOutputKg: Number(existingMovement.totalWeightKg),
            producedPackages: existingMovement.packageQuantity,
            balance: {
              physicalUnits: existingMovement.finishedProduct.quantityOnHand,
              reservedUnits: existingMovement.finishedProduct.reservedQuantity,
              availableUnits:
                existingMovement.finishedProduct.quantityOnHand -
                existingMovement.finishedProduct.reservedQuantity,
            },
          };

        const order = await transaction.productionOrder.findFirst({
          where: { id, companyId: actor.companyId },
          include: {
            productVariant: {
              include: { product: { include: { productLine: true } } },
            },
            packagingConsumptions: { orderBy: { createdAt: "asc" } },
          },
        });
        if (!order)
          throw new NotFoundException("Ordem de produção não encontrada.");
        if (order.status !== ProductionStatus.COMPLETED)
          throw new BadRequestException(
            "O empacotamento de saldo WIP exige uma OP concluída.",
          );
        if (!order.productVariant)
          throw new BadRequestException(
            "A OP não possui uma apresentação de produto válida.",
          );
        const targetVariant = await this.production.requireActiveVariant(
          transaction,
          String(body?.productVariantId ?? order.productVariant.id).trim(),
        );
        if (
          (targetVariant.product.baseCoffeeProductId ??
            targetVariant.productId) !== order.productVariant.productId
        )
          throw new BadRequestException(
            "Escolha uma apresentação do mesmo produto da OP.",
          );

        const wipLots = await transaction.$queryRaw<
          Array<{ id: string; availableKg: Prisma.Decimal }>
        >`
          SELECT id, "availableKg"
          FROM "RoastedWipLot"
          WHERE "productionOrderId" = ${order.id}
            AND status IN ('AVAILABLE', 'PARTIALLY_PACKED')
            AND "availableKg" > 0
          ORDER BY "producedAt", id
          FOR UPDATE
        `;
        const availableWipKg = wipLots.reduce(
          (sum, lot) => sum + Number(lot.availableKg),
          0,
        );
        if (availableWipKg <= 0.001)
          throw new BadRequestException(
            "Não existe saldo de café torrado aguardando embalagem.",
          );

        let packagingPlan;
        try {
          packagingPlan = calculateWipPackagingPlan(
            availableWipKg,
            targetVariant.netWeightGrams,
            Number(body.producedPackages),
          );
        } catch (error) {
          throw new BadRequestException(
            error instanceof Error
              ? error.message
              : "O saldo WIP não pode ser convertido em pacotes.",
          );
        }

        const priorMovements = await transaction.finishedGoodsMovement.findMany(
          {
            where: {
              productionOrderId: order.id,
              companyId: actor.companyId,
              type: "PRODUCTION_IN",
            },
            include: { finishedProduct: true },
            orderBy: { occurredAt: "asc" },
          },
        );
        const sourceMovement = priorMovements[0];
        if (!sourceMovement)
          throw new BadRequestException(
            "A OP não possui uma entrada anterior de produto acabado.",
          );
        const previousPackages = priorMovements.reduce(
          (sum, movement) => sum + movement.packageQuantity,
          0,
        );
        if (previousPackages <= 0 || !order.packagingConsumptions.length)
          throw new BadRequestException(
            "A embalagem original da OP não foi encontrada.",
          );

        const suppliedPackaging = await customerSuppliesPackaging(transaction, actor.companyId, body.salesOrderItemId);
        const packagingForRun = order.packagingConsumptions.map((item) => {
          const quantity =
            (Number(item.quantity) / previousPackages) *
            packagingPlan.producedPackages;
          const isPrimaryPackage = item.materialType === "PACKAGE";
          const unitCost = suppliedPackaging && isPrimaryPackage ? 0 : Number(item.unitCost);
          return {
            companyId: order.companyId,
            productionOrderId: order.id,
            materialType: item.materialType,
            materialName: isPrimaryPackage
              ? `Embalagem ${targetVariant.sku}${suppliedPackaging ? " · fornecida pela Signa" : ""}`
              : item.materialName,
            sku: isPrimaryPackage ? targetVariant.sku : item.sku,
            quantity,
            unit: item.unit,
            unitCost,
            totalCost: Number((quantity * unitCost).toFixed(2)),
          };
        });
        await transaction.packagingConsumption.createMany({
          data: packagingForRun,
        });

        const packagingCost = packagingForRun.reduce(
          (sum, item) => sum + item.totalCost,
          0,
        );
        if (packagingCost > 0) {
          const packagingCenter = await transaction.costCenter.findFirst({
            where: {
              companyId: order.companyId,
              code: "IND-EMP",
              active: true,
            },
          });
          await transaction.costEvent.create({
            data: {
              companyId: order.companyId,
              productionOrderId: order.id,
              productVariantId: targetVariant.id,
              costCenterId: packagingCenter?.id,
              type: CostType.PACKAGING,
              nature: "DIRECT",
              amount: packagingCost,
              description: `${order.code} • embalagem do saldo WIP`,
            },
          });
        }

        let targetFinishedProduct = await transaction.finishedProduct.findFirst(
          {
            where: {
              productVariantId: targetVariant.id,
              warehouseId: sourceMovement.warehouseId,
            },
          },
        );
        if (!targetFinishedProduct) {
          targetFinishedProduct = await transaction.finishedProduct.create({
            data: {
              companyId: order.companyId,
              blendId: order.blendId,
              productionOrderId: order.id,
              productVariantId: targetVariant.id,
              warehouseId: sourceMovement.warehouseId,
              sku: targetVariant.sku,
              name: targetVariant.product.name,
              line: targetVariant.product.productLine.code,
              packageWeightG: targetVariant.netWeightGrams,
              quantityOnHand: 0,
              reservedQuantity: 0,
              standardPrice: 0,
            },
          });
        }
        const packagingDemand = await this.requirePackagingDemand(
          transaction,
          actor.companyId,
          body.salesOrderItemId,
          targetVariant.id,
          targetFinishedProduct.id,
          packagingPlan.producedPackages,
        );
        const updatedBalance = await transaction.finishedProduct.update({
          where: { id: targetFinishedProduct.id },
          data: {
            quantityOnHand: {
              increment: packagingPlan.producedPackages,
            },
          },
        });
        const reservation = await this.reservePackagedOrderItem(
          transaction,
          packagingDemand,
          targetFinishedProduct.id,
          sourceMovement.warehouseId,
        );
        const movement = await transaction.finishedGoodsMovement.create({
          data: {
            companyId: order.companyId,
            productionOrderId: order.id,
            salesOrderId: packagingDemand.item.salesOrderId,
            salesOrderItemId: packagingDemand.item.id,
            reservationId: reservation.id,
            productVariantId: targetVariant.id,
            finishedProductId: targetFinishedProduct.id,
            warehouseId: sourceMovement.warehouseId,
            type: "PRODUCTION_IN",
            packageQuantity: packagingPlan.producedPackages,
            unit: "UN",
            totalWeightKg: packagingPlan.finishedOutputKg,
            sourceType: "SALES_ORDER_WIP_PACKAGING",
            sourceId: packagingDemand.item.salesOrderId,
            idempotencyKey,
            reason: `Empacotamento do saldo WIP da ${order.code} para o pedido ${packagingDemand.item.salesOrder.orderNumber ?? packagingDemand.item.salesOrder.code}`,
          },
        });

        const totalFinishedOutputKg =
          priorMovements.reduce(
            (sum, item) => sum + Number(item.totalWeightKg),
            0,
          ) + packagingPlan.finishedOutputKg;
        await transaction.productionOrder.update({
          where: { id: order.id },
          data: { actualOutputKg: totalFinishedOutputKg },
        });

        const finalBalance =
          await transaction.finishedProduct.findUniqueOrThrow({
            where: { id: updatedBalance.id },
          });
        return {
          orderId: order.id,
          movementId: movement.id,
          productVariantId: targetVariant.id,
          sku: targetVariant.sku,
          packageWeightG: targetVariant.netWeightGrams,
          idempotent: false,
          finishedOutputKg: packagingPlan.finishedOutputKg,
          producedPackages: packagingPlan.producedPackages,
          packagingCost,
          balance: {
            physicalUnits: finalBalance.quantityOnHand,
            reservedUnits: finalBalance.reservedQuantity,
            availableUnits:
              finalBalance.quantityOnHand - finalBalance.reservedQuantity,
          },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
