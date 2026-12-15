import {
  BadRequestException,
  Body,
  ForbiddenException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  type OnModuleDestroy,
} from "@nestjs/common";
import type { Request } from "express";
import { randomUUID } from "node:crypto";
import {
  EventType,
  FinishedGoodsMovementType,
  Prisma,
  prisma,
} from "@bbos/database";
import {
  calculateFinishedGoodsBalance,
  type InventoryMovementType,
} from "@bbos/shared";
import { AuthService } from "./auth.service";
import { requireSession } from "./auth-context";
import { parseIntendedLines } from "./business-intelligence";
import { LOT_COUNT_ROLES, parseLotCount } from "./green-lot-count";
import {
  isGreenCoffeeProductionAvailable,
  productionAvailableWeight,
} from "./inventory-availability";

type RegisterMovementBody = {
  type: InventoryMovementType;
  userId: string;
  userName: string;
  quantityKg: number;
  origin: string;
  destination: string;
  reason: string;
  adjustmentDirection?: "increase" | "decrease";
  destinationWarehouseId?: string;
};

type GreenCoffeeSummaryLot = {
  currentWeightKg: Prisma.Decimal;
  reservedWeightKg: Prisma.Decimal;
  landedCost: Prisma.Decimal;
  initialWeightKg: Prisma.Decimal;
  status: string;
};

const movementEventType: Record<InventoryMovementType, EventType> = {
  entry: EventType.RECEIPT,
  exit: EventType.TRANSFER,
  "internal-transfer": EventType.TRANSFER,
  "production-reservation": EventType.ADJUSTMENT,
  "reservation-release": EventType.ADJUSTMENT,
  "inventory-adjustment": EventType.ADJUSTMENT,
};

@Controller("inventory")
export class InventoryController implements OnModuleDestroy {
  private readonly database = prisma;
  constructor(private readonly auth: AuthService) {}

  onModuleDestroy() {
    return this.database.$disconnect();
  }

  @Get("finished-goods")
  async listFinishedGoods(@Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const balances = await this.database.finishedProduct.findMany({
      where: { companyId: actor.companyId },
      include: {
        productVariant: {
          include: { product: { include: { productLine: true } } },
        },
        warehouse: true,
        finishedGoodsMovements: true,
      },
      orderBy: [{ line: "asc" }, { name: "asc" }, { packageWeightG: "asc" }],
    });
    return balances.map((balance) => this.finishedGoodsView(balance));
  }

  @Get("finished-goods/options")
  async finishedGoodsOptions(@Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const variants = await this.database.productVariant.findMany({
      where: {
        active: true,
        product: { active: true, productLine: { active: true, companyId: actor.companyId } },
      },
      include: { product: { include: { productLine: true } } },
      orderBy: [{ product: { name: "asc" } }, { netWeightGrams: "asc" }],
    });
    return {
      variants: variants.map((variant) => ({
        id: variant.id, sku: variant.sku, product: variant.product.name,
        line: variant.product.productLine.name, lineCode: variant.product.productLine.code,
        presentationGrams: variant.netWeightGrams, salesUnit: variant.salesUnit,
      })),
    };
  }

  @Post("finished-goods/stock-in")
  async stockInFinishedGoods(
    @Body() body: { productVariantId?: string; quantity?: number; reason?: string },
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    const productVariantId = String(body.productVariantId ?? "").trim();
    const quantity = Number(body.quantity ?? 0);
    if (!productVariantId) throw new BadRequestException("Selecione o produto.");
    if (!Number.isSafeInteger(quantity) || quantity <= 0)
      throw new BadRequestException("Quantidade deve ser um número inteiro maior que zero.");

    return this.database.$transaction(async (transaction) => {
      const variant = await transaction.productVariant.findFirst({
        where: {
          id: productVariantId, active: true,
          product: { active: true, productLine: { active: true, companyId: actor.companyId } },
        },
        include: { product: { include: { productLine: true } } },
      });
      if (!variant) throw new NotFoundException("Produto acabado não encontrado.");

      let warehouse = await transaction.warehouse.findFirst({
        where: { companyId: actor.companyId, code: "PA" },
      });
      if (!warehouse) {
        warehouse = await transaction.warehouse.create({
          data: { id: randomUUID(), companyId: actor.companyId, name: "Produto Acabado", code: "PA", type: "FINISHED_GOODS" },
        });
      }

      let balance = await transaction.finishedProduct.findFirst({
        where: { companyId: actor.companyId, productVariantId: variant.id, warehouseId: warehouse.id },
      });
      if (!balance) {
        const price = await transaction.productPrice.findFirst({
          where: { companyId: actor.companyId, productVariantId: variant.id, active: true },
          orderBy: { price: "asc" },
        });
        balance = await transaction.finishedProduct.create({
          data: {
            id: randomUUID(), companyId: actor.companyId, warehouseId: warehouse.id,
            productVariantId: variant.id, sku: variant.sku, name: variant.product.name,
            line: variant.product.productLine.code, packageWeightG: variant.netWeightGrams,
            quantityOnHand: 0, reservedQuantity: 0, standardPrice: price?.price ?? 0,
          },
        });
      }

      const updated = await transaction.finishedProduct.update({
        where: { id: balance.id }, data: { quantityOnHand: { increment: quantity } },
      });

      await transaction.finishedGoodsMovement.create({
        data: {
          id: randomUUID(), companyId: actor.companyId, finishedProductId: updated.id,
          productVariantId: variant.id, warehouseId: warehouse.id, type: FinishedGoodsMovementType.ADJUSTMENT_IN,
          packageQuantity: quantity, unit: variant.salesUnit,
          totalWeightKg: (quantity * variant.netWeightGrams) / 1000,
          sourceType: "MANUAL_STOCK_IN", sourceId: actor.id,
          reason: String(body.reason ?? "").trim() || ("Entrada manual por " + actor.name),
        },
      });

      return {
        ok: true, productVariantId: variant.id, sku: variant.sku, product: variant.product.name,
        quantityAdded: quantity, physicalUnits: updated.quantityOnHand, reservedUnits: updated.reservedQuantity,
        availableUnits: updated.quantityOnHand - updated.reservedQuantity, warehouse: warehouse.name,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
  @Get("finished-goods/:productVariantId/movements")
  async listFinishedGoodsMovements(
    @Param("productVariantId") productVariantId: string,
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    return this.database.finishedGoodsMovement.findMany({
      where: { productVariantId, companyId: actor.companyId },
      include: {
        productionOrder: { select: { id: true, code: true } },
        warehouse: { select: { id: true, code: true, name: true } },
      },
      orderBy: { occurredAt: "desc" },
    });
  }

  @Get("finished-goods/:productVariantId")
  async getFinishedGoodsByVariant(
    @Param("productVariantId") productVariantId: string,
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    const variant = await this.database.productVariant.findUnique({
      where: { id: productVariantId },
      include: { product: { include: { productLine: true } } },
    });
    if (!variant) throw new NotFoundException("ProductVariant não encontrado.");
    if (variant.product.productLine.companyId !== actor.companyId)
      throw new NotFoundException("Produto não encontrado.");
    const balances = await this.database.finishedProduct.findMany({
      where: { productVariantId, companyId: actor.companyId },
      include: { warehouse: true, finishedGoodsMovements: true },
    });
    const physicalUnits = balances.reduce(
      (sum, balance) => sum + balance.quantityOnHand,
      0,
    );
    const reservedUnits = balances.reduce(
      (sum, balance) => sum + balance.reservedQuantity,
      0,
    );
    const balance = calculateFinishedGoodsBalance(physicalUnits, reservedUnits);
    const movements = balances.flatMap((item) => item.finishedGoodsMovements);
    return {
      productVariantId: variant.id,
      line: variant.product.productLine.name,
      lineCode: variant.product.productLine.code,
      product: variant.product.name,
      sku: variant.sku,
      presentationGrams: variant.netWeightGrams,
      salesUnit: variant.salesUnit,
      ...balance,
      entries: movements
        .filter((item) => this.isFinishedGoodsEntry(item.type))
        .reduce((sum, item) => sum + item.packageQuantity, 0),
      exits: movements
        .filter((item) => this.isFinishedGoodsExit(item.type))
        .reduce((sum, item) => sum + item.packageQuantity, 0),
      locations: balances.map((item) => ({
        warehouseId: item.warehouseId,
        warehouse: item.warehouse.name,
        ...calculateFinishedGoodsBalance(
          item.quantityOnHand,
          item.reservedQuantity,
        ),
      })),
    };
  }

  @Get("lots")
  async listLots(@Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const lots = await this.database.coffeeLot.findMany({
      where: { companyId: actor.companyId },
      include: {
        supplier: true,
        warehouse: true,
        receipt: {
          include: {
            labSample: true,
            purchase: {
              include: { originUnit: { include: { coffeeRegion: true } } },
            },
          },
        },
        industrialEvents: { orderBy: { occurredAt: "asc" } },
      },
      orderBy: { receivedAt: "desc" },
    });
    return lots.map((lot) => this.lotView(lot));
  }

  @Get("lots/:id")
  async getLot(@Param("id") id: string, @Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const lot = await this.database.coffeeLot.findFirst({
      where: { id, companyId: actor.companyId },
      include: {
        supplier: true,
        warehouse: true,
        receipt: {
          include: {
            labSample: true,
            purchase: {
              include: { originUnit: { include: { coffeeRegion: true } } },
            },
          },
        },
        industrialEvents: { orderBy: { occurredAt: "desc" } },
        costEvents: { orderBy: { occurredAt: "asc" } },
      },
    });
    if (!lot) throw new NotFoundException("Lote não encontrado.");
    return this.lotView(lot);
  }

  @Get("movements")
  async listMovements(@Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    return this.database.industrialEvent.findMany({
      where: {
        companyId: actor.companyId,
        type: {
          in: [EventType.RECEIPT, EventType.TRANSFER, EventType.ADJUSTMENT],
        },
      },
      include: { coffeeLot: true, warehouse: true },
      orderBy: { occurredAt: "desc" },
      take: 200,
    });
  }

  @Get("summary")
  async getSummary(@Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    const lots: GreenCoffeeSummaryLot[] =
      await this.database.coffeeLot.findMany({
        where: { companyId: actor.companyId },
        select: {
          currentWeightKg: true,
          reservedWeightKg: true,
          landedCost: true,
          initialWeightKg: true,
          status: true,
        },
      });
    const totalGreenCoffeeKg = lots.reduce(
      (sum, lot) =>
        sum + Number(lot.currentWeightKg) + Number(lot.reservedWeightKg),
      0,
    );
    const availableGreenCoffeeKg = lots.reduce(
      (sum, lot) => sum + productionAvailableWeight(lot.status, Number(lot.currentWeightKg)),
      0,
    );
    const reservedGreenCoffeeKg = lots
      .filter((lot) => lot.status === "APPROVED")
      .reduce((sum, lot) => sum + Number(lot.reservedWeightKg), 0);
    const blockedGreenCoffeeKg = lots
      .filter((lot) => lot.status === "BLOCKED")
      .reduce((sum, lot) => sum + Number(lot.currentWeightKg), 0);
    const underAnalysisGreenCoffeeKg = lots
      .filter((lot) => lot.status === "QUALITY_REVIEW")
      .reduce((sum, lot) => sum + Number(lot.currentWeightKg), 0);
    const consumedGreenCoffeeKg = lots.reduce(
      (sum, lot) =>
        sum +
        Math.max(
          0,
          Number(lot.initialWeightKg) -
            Number(lot.currentWeightKg) -
            Number(lot.reservedWeightKg),
        ),
      0,
    );
    const financialStockValue = lots.reduce((sum, lot) => {
      const unitCost =
        Number(lot.initialWeightKg) > 0
          ? Number(lot.landedCost) / Number(lot.initialWeightKg)
          : 0;
      return (
        sum +
        (Number(lot.currentWeightKg) + Number(lot.reservedWeightKg)) * unitCost
      );
    }, 0);
    return {
      totalGreenCoffeeKg,
      availableGreenCoffeeKg,
      reservedGreenCoffeeKg,
      blockedGreenCoffeeKg,
      underAnalysisGreenCoffeeKg,
      consumedGreenCoffeeKg,
      financialStockValue,
      averageCostPerKg:
        totalGreenCoffeeKg > 0 ? financialStockValue / totalGreenCoffeeKg : 0,
      activeLots: lots.filter((lot) => isGreenCoffeeProductionAvailable(lot.status, Number(lot.currentWeightKg))).length,
      blockedLots: lots.filter((lot) => lot.status === "BLOCKED").length,
      attentionLots: lots.filter((lot) => lot.status === "QUALITY_REVIEW")
        .length,
      estimatedCoverageDays: null,
    };
  }

  private lotView(
    lot: Prisma.CoffeeLotGetPayload<{
      include: {
        supplier: true;
        warehouse: true;
        receipt: {
          include: {
            labSample: true;
            purchase: {
              include: { originUnit: { include: { coffeeRegion: true } } };
            };
          };
        };
        industrialEvents: true;
      };
    }>,
  ) {
    const receipt = lot.receipt;
    const purchase = receipt?.purchase;
    const approved = lot.status === "APPROVED";
    const traceability = [
      purchase && {
        id: `purchase-${purchase.id}`,
        label: "Compra",
        detail: purchase.purchaseNumber,
        occurredAt: purchase.createdAt,
        status: "complete",
      },
      receipt && {
        id: `receipt-${receipt.id}`,
        label: "Recebimento",
        detail: `${receipt.receiptNumber} · ${Number(receipt.netWeightKg).toLocaleString("pt-BR")} kg`,
        occurredAt: receipt.confirmedAt,
        status: "complete",
      },
      receipt?.labSample && {
        id: `sample-${receipt.labSample.id}`,
        label: "Amostra",
        detail: receipt.labSample.sampleNumber,
        occurredAt: receipt.labSample.createdAt,
        status:
          receipt.qualityStatus === "AWAITING_ANALYSIS"
            ? "current"
            : "complete",
      },
      receipt && {
        id: `quality-${receipt.id}`,
        label: "Laboratório",
        detail: receipt.qualityStatus,
        occurredAt: receipt.updatedAt,
        status:
          receipt.qualityStatus === "AWAITING_ANALYSIS"
            ? "current"
            : "complete",
      },
      {
        id: `stock-${lot.id}`,
        label: "Estoque",
        detail: approved
          ? `${Number(lot.currentWeightKg).toLocaleString("pt-BR")} kg disponíveis`
          : "Aguardando liberação",
        occurredAt: lot.receivedAt,
        status: approved ? "current" : "future",
      },
    ].filter(Boolean);
    return {
      ...lot,
      availableWeightKg: productionAvailableWeight(lot.status, Number(lot.currentWeightKg)),
      supplier: lot.supplier,
      originUnit: purchase?.originUnit ?? null,
      receipt,
      traceability,
    };
  }

  /** Linhas em que o lote de café verde pode ser usado (até 3). */
  @Patch("lots/:id/lines")
  async setLotLines(@Param("id") id: string, @Body() body: { lines?: unknown }, @Req() req: Request) {
    const actor = await requireSession(req, this.auth);
    let lines: string[];
    try { lines = parseIntendedLines(body?.lines); }
    catch (error) { throw new BadRequestException(error instanceof Error ? error.message : "Linhas inválidas."); }
    const updated = await this.database.coffeeLot.updateMany({
      where: { id, companyId: actor.companyId },
      data: { intendedLines: lines },
    });
    if (!updated.count) throw new NotFoundException("Lote não encontrado.");
    return { ok: true, id, intendedLines: lines };
  }

  /** Contagem física: o saldo livre do lote passa a ser o peso contado (fica registrado quem, quando e por quê). */
  @Post("lots/:id/count")
  async countLot(
    @Param("id") id: string,
    @Body() body: { countedKg?: unknown; reason?: unknown },
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    if (!LOT_COUNT_ROLES.includes(String(actor.role)))
      throw new ForbiddenException("Só a diretoria ou a produção pode ajustar o estoque de café verde.");
    return this.database.$transaction(
      async (transaction) => {
        const lot = await transaction.coffeeLot.findFirst({ where: { id, companyId: actor.companyId } });
        if (!lot) throw new NotFoundException("Lote não encontrado.");
        const count = parseLotCount(body, Number(lot.currentWeightKg));
        await transaction.coffeeLot.update({
          where: { id },
          data: { currentWeightKg: new Prisma.Decimal(count.countedKg) },
        });
        const event = await transaction.industrialEvent.create({
          data: {
            companyId: lot.companyId,
            coffeeLotId: lot.id,
            warehouseId: lot.warehouseId,
            type: EventType.ADJUSTMENT,
            quantityKg: Math.abs(count.diffKg),
            metadata: {
              movementType: "inventory-count",
              userId: actor.id,
              userName: actor.name,
              reason: count.reason,
              adjustmentDirection: count.diffKg > 0 ? "increase" : "decrease",
              previousKg: count.previousKg,
              countedKg: count.countedKg,
              diffKg: count.diffKg,
              availableAfterKg: count.countedKg,
              reservedAfterKg: Number(lot.reservedWeightKg),
            },
          },
        });
        return { eventId: event.id, lotId: lot.id, code: lot.code, ...count };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  @Post("lots/:id/movements")
  async registerMovement(
    @Param("id") id: string,
    @Body() body: RegisterMovementBody,
    @Req() req: Request,
  ) {
    const actor = await requireSession(req, this.auth);
    body.userId = actor.id;
    body.userName = actor.name;
    if (!Number.isFinite(body.quantityKg) || body.quantityKg <= 0)
      throw new BadRequestException("Quantidade deve ser maior que zero.");
    return this.database.$transaction(
      async (transaction) => {
        const lot = await transaction.coffeeLot.findFirst({
          where: { id, companyId: actor.companyId },
        });
        if (!lot) throw new NotFoundException("Lote não encontrado.");
        const available = Number(lot.currentWeightKg);
        const reserved = Number(lot.reservedWeightKg);
        if (lot.status !== "APPROVED" && body.type === "production-reservation")
          throw new BadRequestException(
            "Somente lote liberado pela Qualidade pode ser reservado para produção.",
          );
        if (lot.status === "BLOCKED" && body.type === "exit")
          throw new BadRequestException("Lote bloqueado não pode sair.");
        let nextAvailable = available;
        let nextReserved = reserved;
        if (body.type === "entry") nextAvailable += body.quantityKg;
        if (body.type === "exit") nextAvailable -= body.quantityKg;
        if (body.type === "production-reservation") {
          nextAvailable -= body.quantityKg;
          nextReserved += body.quantityKg;
        }
        if (body.type === "reservation-release") {
          nextReserved -= body.quantityKg;
          nextAvailable += body.quantityKg;
        }
        if (body.type === "inventory-adjustment")
          nextAvailable +=
            body.adjustmentDirection === "increase"
              ? body.quantityKg
              : -body.quantityKg;
        if (nextAvailable < 0 || nextReserved < 0)
          throw new BadRequestException(
            "Movimentação recusada: saldo negativo.",
          );
        const updated = await transaction.coffeeLot.update({
          where: { id },
          data: {
            currentWeightKg: new Prisma.Decimal(nextAvailable),
            reservedWeightKg: new Prisma.Decimal(nextReserved),
            warehouseId:
              body.type === "internal-transfer" && body.destinationWarehouseId
                ? body.destinationWarehouseId
                : lot.warehouseId,
          },
        });
        const event = await transaction.industrialEvent.create({
          data: {
            companyId: lot.companyId,
            coffeeLotId: lot.id,
            warehouseId: updated.warehouseId,
            type: movementEventType[body.type],
            quantityKg: body.quantityKg,
            metadata: {
              movementType: body.type,
              userId: body.userId,
              userName: body.userName,
              origin: body.origin,
              destination: body.destination,
              reason: body.reason,
              adjustmentDirection: body.adjustmentDirection ?? null,
              availableAfterKg: nextAvailable,
              reservedAfterKg: nextReserved,
            },
          },
        });
        return {
          eventId: event.id,
          lotId: lot.id,
          availableQuantityKg: nextAvailable,
          reservedQuantityKg: nextReserved,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private finishedGoodsView(
    balance: Prisma.FinishedProductGetPayload<{
      include: {
        productVariant: {
          include: { product: { include: { productLine: true } } };
        };
        warehouse: true;
        finishedGoodsMovements: true;
      };
    }>,
  ) {
    const stock = calculateFinishedGoodsBalance(
      balance.quantityOnHand,
      balance.reservedQuantity,
    );
    return {
      finishedProductId: balance.id,
      productVariantId: balance.productVariantId,
      source: balance.productVariant ? "catalog" : "legacy",
      line: balance.productVariant?.product.productLine.name ?? balance.line,
      lineCode:
        balance.productVariant?.product.productLine.code ?? balance.line,
      product: balance.productVariant?.product.name ?? balance.name,
      sku: balance.productVariant?.sku ?? balance.sku,
      presentationGrams:
        balance.productVariant?.netWeightGrams ?? balance.packageWeightG,
      salesUnit: balance.productVariant?.salesUnit ?? "UN",
      warehouseId: balance.warehouseId,
      location: balance.warehouse.name,
      ...stock,
      entries: balance.finishedGoodsMovements
        .filter((item) => this.isFinishedGoodsEntry(item.type))
        .reduce((sum, item) => sum + item.packageQuantity, 0),
      exits: balance.finishedGoodsMovements
        .filter((item) => this.isFinishedGoodsExit(item.type))
        .reduce((sum, item) => sum + item.packageQuantity, 0),
      updatedAt: balance.updatedAt,
    };
  }

  private isFinishedGoodsEntry(type: FinishedGoodsMovementType) {
    return (
      [
        FinishedGoodsMovementType.ENTRY,
        FinishedGoodsMovementType.PRODUCTION_IN,
        FinishedGoodsMovementType.ADJUSTMENT_IN,
        FinishedGoodsMovementType.RETURN_IN,
      ] as FinishedGoodsMovementType[]
    ).includes(type);
  }

  private isFinishedGoodsExit(type: FinishedGoodsMovementType) {
    return (
      [
        FinishedGoodsMovementType.EXIT,
        FinishedGoodsMovementType.SALE_OUT,
        FinishedGoodsMovementType.ADJUSTMENT_OUT,
        FinishedGoodsMovementType.LOSS_OUT,
      ] as FinishedGoodsMovementType[]
    ).includes(type);
  }
}
