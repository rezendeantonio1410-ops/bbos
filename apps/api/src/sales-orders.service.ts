import { receivableCustomerId } from "./sales-order-payer";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { isSignaPackagingOrder } from "./order-packaging-policy";
import { autoPackKey, autoPackStep } from "./order-auto-pack";
import { shipmentWasPosted } from "./manual-delivery-policy";
import {
  nextSignaStage,
  recordSignaStage,
  type SignaAction,
} from "./signa-operational-flow";
import {
  FinishedGoodsMovementType,
  InventoryReservationStatus,
  Prisma,
  prisma,
  SalesOrderStatus,
} from "@bbos/database";
import { cancelOpenSalesCommission } from "./sales-commission";
import {
  releaseSalesStock,
  reserveSalesStock,
  salesInventoryBalance,
  shipSalesStock,
} from "@bbos/shared";
import { SalesOrderCustomerLifecycleService } from "./sales-order-customer-lifecycle.service";
import { SalesOrderTermApprovalService } from "./sales-order-term-approval.service";
import {
  resolveSalesOrderType,
  SAMPLE_FISCAL_PACKAGE_VALUE,
  type SalesOrderType,
} from "./sales-order-sample-policy";
import {
  assessCustomerFiscalReadiness,
  customerFiscalReadinessMessage,
} from "./customer-fiscal-readiness";
import { salesOrderPortfolioWhere } from "./sales-portfolio";
import { scheduledJobsDisabled } from "./scheduled-jobs";

export type CreateSalesOrderInput = {
  code: string;
  orderNumber?: string;
  orderType?: SalesOrderType;
  customerId: string;
  salesChannelId?: string;
  currency?: string;
  exchangeRateToBrl?: number;
  exchangeRateDate?: string;
  customsDeclaredValue?: number;
  exportDepartureLocation?: string;
  exportDepartureState?: string;
  expectedDeliveryDate?: string;
  discount?: number;
  freight?: number;
  brokerId?: string;
  brokerCommissionMode?: "PERCENTAGE" | "PER_PACKAGE";
  brokerCommissionPercent?: number;
  brokerCommissionPerPackage?: number;
  brokerCommissionAmount?: number;
  createdByStorefrontPartnerId?: string;
  notes?: string;
  items: Array<{
    productVariantId: string;
    warehouseId: string;
    quantity: number;
    unitPrice: number;
    negotiatedUnitPrice?: number;
    pricingSource?: "CHANNEL" | "CUSTOMER" | "SAMPLE";
    baseProductPriceId?: string;
    customerProductPriceId?: string | null;
    priceSnapshot?: Record<string, unknown>;
  }>;
};

type SalesBrokerOption = {
  id: string;
  name: string;
  tradeName: string | null;
  active: boolean;
};

type RoastedWipReservationRow = {
  id: string;
  salesOrderItemId: string;
  packageQuantity: number;
  requestedKg: Prisma.Decimal;
  reservedKg: Prisma.Decimal;
  status: "PENDING" | "PARTIAL" | "RESERVED";
  stockProductName: string;
  stockLineName: string;
};

function isFinishedGoodsLotCoverageError(error: unknown) {
  return (
    error instanceof Error &&
    /Lotes PA insuficientes|Lote rastreável insuficiente/i.test(error.message)
  );
}

type SalesOrderPaymentSummary = {
  salesOrderId: string;
  status: string;
  method: string | null;
  amountCents: number;
  expiresAt: Date | null;
  paidAt: Date | null;
  dueDate?: Date | null;
  /** Saldo em aberto do título (centavos); menor que amountCents quando houve pagamento parcial. */
  openCents?: number | null;
};

type InvoiceEmailRow = { salesOrderId: string; status: string; sentAt: Date | null; destination: string | null };

/** E-mail mascarado (ab***@dominio) para mostrar na lista sem expor o endereço inteiro. */
export function invoiceEmailView(row: InvoiceEmailRow | undefined) {
  if (!row) return null;
  const [user = "", domain = ""] = String(row.destination ?? "").split("@");
  return {
    status: row.status,
    sentAt: row.sentAt,
    to: domain ? `${user.slice(0, 2)}***@${domain}` : null,
  };
}

@Injectable()
export class SalesOrdersService implements OnModuleInit, OnModuleDestroy {
  readonly database = prisma;
  private automaticPackagingTimer?: NodeJS.Timeout;
  private automaticPackagingRunning = false;

  constructor(
    private readonly customerLifecycle: SalesOrderCustomerLifecycleService,
    private readonly termApprovals?: SalesOrderTermApprovalService,
  ) {}

  private async allocateRoastedWipForOrder(
    transaction: Prisma.TransactionClient,
    companyId: string,
    salesOrderId: string,
  ) {
    const items = await transaction.$queryRawUnsafe<any[]>(
      `WITH item_stock AS (
         SELECT soi.id,soi.quantity,soi."productVariantId",pv."netWeightGrams",
                COALESCE(product."baseCoffeeProductId",pv."productId") AS "stockProductId",
                COALESCE((
                  SELECT MAX(fp."quantityOnHand"-fp."reservedQuantity")
                    FROM "FinishedProduct" fp
                   WHERE fp."companyId"=$1 AND fp."productVariantId"=soi."productVariantId"
                ),0)::int AS "finishedAvailable"
           FROM "SalesOrderItem" soi
           JOIN "ProductVariant" pv ON pv.id=soi."productVariantId"
           JOIN "Product" product ON product.id=pv."productId"
           JOIN "ProductLine" line ON line.id=product."productLineId"
          WHERE soi."salesOrderId"=$2 AND soi."companyId"=$1
            AND line.code <> 'GREEN_COFFEE'
       ), distributed AS (
         SELECT item_stock.*,
                COALESCE(SUM(quantity) OVER (
                  PARTITION BY "productVariantId"
                  ORDER BY id
                  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                ),0)::int AS "priorDemand"
           FROM item_stock
       )
       SELECT id,quantity,"productVariantId","netWeightGrams","stockProductId",
              GREATEST(0,"finishedAvailable"-"priorDemand")::int AS "finishedAvailable"
         FROM distributed
        ORDER BY id`,
      companyId,
      salesOrderId,
    );
    for (const item of items) {
      const packageQuantity = Math.max(
        0,
        Number(item.quantity) - Number(item.finishedAvailable ?? 0),
      );
      if (packageQuantity <= 0) continue;
      const requestedKg = Number(
        ((packageQuantity * Number(item.netWeightGrams)) / 1000).toFixed(3),
      );
      const existingRows = await transaction.$queryRawUnsafe<any[]>(
        `SELECT * FROM "RoastedWipReservation"
          WHERE "salesOrderItemId"=$1 FOR UPDATE`,
        item.id,
      );
      let reservation = existingRows[0];
      if (!reservation) {
        const created = await transaction.$queryRawUnsafe<any[]>(
          `INSERT INTO "RoastedWipReservation"
            (id,"companyId","salesOrderId","salesOrderItemId","productVariantId","packageQuantity","requestedKg","reservedKg",status,"createdAt","updatedAt")
           VALUES ($1,$2,$3,$4,$5,$6,$7,0,'PENDING',NOW(),NOW())
           RETURNING *`,
          randomUUID(),
          companyId,
          salesOrderId,
          item.id,
          item.productVariantId,
          packageQuantity,
          requestedKg,
        );
        reservation = created[0];
      }
      if (!["PENDING", "PARTIAL"].includes(String(reservation.status)))
        continue;
      await this.fillRoastedReservation(
        transaction,
        companyId,
        reservation,
        item.stockProductId,
      );
    }
  }

  /** Reserva café torrado da linha (por ordem de torra) até cobrir a reserva do item. */
  private async fillRoastedReservation(
    transaction: Prisma.TransactionClient,
    companyId: string,
    reservation: {
      id: string;
      requestedKg: unknown;
      reservedKg: unknown;
      sourceProductLineId?: string | null;
    },
    stockProductId: string,
  ) {
      let remainingKg = Math.max(
        0,
        Number(reservation.requestedKg) - Number(reservation.reservedKg),
      );
      if (remainingKg <= 0.0005) return;
      const lots = await transaction.$queryRawUnsafe<any[]>(
        `SELECT w.id,(w."availableKg"-w."reservedKg")::float AS available
           FROM "RoastedWipLot" w
          JOIN "ProductionOrder" source_op ON source_op.id=w."productionOrderId"
          JOIN "ProductVariant" source_variant ON source_variant.id=COALESCE(w."productVariantId",source_op."productVariantId")
          JOIN "Product" source_product ON source_product.id=source_variant."productId"
          JOIN "Product" target_product ON target_product.id=$2
          WHERE w."companyId"=$1
            -- Linha escolhida pela diretoria só para este item, senão a do café-base.
            AND source_product."productLineId"=COALESCE($3::text,target_product."productLineId")
            AND w.status IN ('AVAILABLE','PARTIALLY_PACKED')
            AND w."availableKg"-w."reservedKg">0.0005
          ORDER BY w."producedAt",w.id
          FOR UPDATE OF w`,
        companyId,
        stockProductId,
        reservation.sourceProductLineId ?? null,
      );
      let allocatedKg = 0;
      for (const lot of lots) {
        if (remainingKg <= 0.0005) break;
        const takeKg = Number(
          Math.min(Number(lot.available), remainingKg).toFixed(3),
        );
        if (takeKg <= 0) continue;
        await transaction.$executeRawUnsafe(
          `UPDATE "RoastedWipLot"
              SET "reservedKg"="reservedKg"+$2,"updatedAt"=NOW()
            WHERE id=$1`,
          lot.id,
          takeKg,
        );
        await transaction.$executeRawUnsafe(
          `INSERT INTO "RoastedWipReservationAllocation"
            (id,"companyId","reservationId","wipLotId","quantityKg","consumedKg","createdAt")
           VALUES ($1,$2,$3,$4,$5,0,NOW())
           ON CONFLICT ("reservationId","wipLotId") DO UPDATE
             SET "quantityKg"="RoastedWipReservationAllocation"."quantityKg"+EXCLUDED."quantityKg"`,
          randomUUID(),
          companyId,
          reservation.id,
          lot.id,
          takeKg,
        );
        allocatedKg += takeKg;
        remainingKg = Number((remainingKg - takeKg).toFixed(3));
      }
      const totalReservedKg = Number(
        (Number(reservation.reservedKg) + allocatedKg).toFixed(3),
      );
      await transaction.$executeRawUnsafe(
        `UPDATE "RoastedWipReservation"
            SET "reservedKg"=$2,
                status=CASE
                  WHEN $2 >= "requestedKg"-0.0005 THEN 'RESERVED'
                  WHEN $2 > 0 THEN 'PARTIAL'
                  ELSE 'PENDING'
                END,
                "updatedAt"=NOW()
          WHERE id=$1`,
        reservation.id,
        totalReservedKg,
      );
  }

  private async allocateGreenCoffeeForOrder(
    transaction: Prisma.TransactionClient,
    companyId: string,
    salesOrderId: string,
  ) {
    const items = await transaction.salesOrderItem.findMany({
      where: {
        companyId,
        salesOrderId,
        productVariant: { product: { productLine: { code: "GREEN_COFFEE" } } },
      },
      include: {
        productVariant: true,
        greenCoffeeSalesReservations: true,
      },
      orderBy: { id: "asc" },
    });

    for (const item of items) {
      if (
        item.greenCoffeeSalesReservations.some(
          (reservation) =>
            reservation.status === InventoryReservationStatus.CONSUMED,
        )
      )
        continue;

      const requestedKg = Number(
        ((item.quantity * item.productVariant.netWeightGrams) / 1000).toFixed(
          3,
        ),
      );
      const alreadyReservedKg = item.greenCoffeeSalesReservations
        .filter(
          (reservation) =>
            reservation.status === InventoryReservationStatus.ACTIVE,
        )
        .reduce(
          (total, reservation) => total + Number(reservation.quantityKg),
          0,
        );
      let remainingKg = Number(
        Math.max(0, requestedKg - alreadyReservedKg).toFixed(3),
      );
      if (remainingKg <= 0.0005) continue;

      const lots = await transaction.$queryRawUnsafe<
        Array<{
          id: string;
          warehouseId: string;
          currentWeightKg: Prisma.Decimal;
        }>
      >(
        `SELECT id,"warehouseId","currentWeightKg"
           FROM "CoffeeLot"
          WHERE "companyId"=$1
            AND status='APPROVED'
            AND "currentWeightKg">0.0005
          ORDER BY "receivedAt",id
          FOR UPDATE`,
        companyId,
      );

      for (const lot of lots) {
        if (remainingKg <= 0.0005) break;
        const quantityKg = Number(
          Math.min(Number(lot.currentWeightKg), remainingKg).toFixed(3),
        );
        if (quantityKg <= 0) continue;

        await transaction.coffeeLot.update({
          where: { id: lot.id },
          data: {
            currentWeightKg: { decrement: quantityKg },
            reservedWeightKg: { increment: quantityKg },
          },
        });
        await transaction.greenCoffeeSalesReservation.upsert({
          where: {
            salesOrderItemId_coffeeLotId: {
              salesOrderItemId: item.id,
              coffeeLotId: lot.id,
            },
          },
          create: {
            companyId,
            salesOrderId,
            salesOrderItemId: item.id,
            productVariantId: item.productVariantId,
            coffeeLotId: lot.id,
            warehouseId: lot.warehouseId,
            quantityKg,
            idempotencyKey: `GREEN_SALES_RESERVATION:${item.id}:${lot.id}`,
          },
          update: {
            quantityKg: { increment: quantityKg },
            status: InventoryReservationStatus.ACTIVE,
            releasedAt: null,
            consumedAt: null,
          },
        });
        remainingKg = Number((remainingKg - quantityKg).toFixed(3));
      }
    }
  }

  private greenCoffeeReservationComplete(
    item: {
      quantity: number;
      productVariant: { netWeightGrams: number };
    },
    reservations: Array<{ quantityKg: Prisma.Decimal | number }>,
  ) {
    const requestedKg =
      (item.quantity * item.productVariant.netWeightGrams) / 1000;
    const reservedKg = reservations.reduce(
      (total, reservation) => total + Number(reservation.quantityKg),
      0,
    );
    return reservedKg + 0.0005 >= requestedKg;
  }

  private async automaticallyPackageReadyOrder(
    companyId: string,
    salesOrderId: string,
    manualActor?: { id: string; name: string },
  ) {
    const notReady = (reason: string): { advanced: false; reason: string } => {
      const messages: Record<string, string> = {
        NOT_FOUND: "pedido não encontrado",
        NOT_ELIGIBLE: "o pedido não está na etapa de embalagem",
        WAITING_GREEN_COFFEE: "há café verde ainda sem reserva completa",
        WAITING_ROASTED_COFFEE:
          "o saldo de café torrado reservado ainda não cobre o pedido",
        NO_FINISHED_WAREHOUSE: "configure o armazém de produto acabado",
        WAITING_FINISHED_STOCK: "o saldo de pacotes ainda não cobre o pedido",
        WAITING_RESERVATIONS: "há itens sem reserva completa",
      };
      if (manualActor)
        throw new BadRequestException({
          code: reason,
          message: `Embalagem não confirmada: ${messages[reason] ?? "confira a etapa, o estoque e as reservas"}.`,
        });
      return { advanced: false, reason };
    };
    const result = await this.database.$transaction(
      async (transaction) => {
        const locked = await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT id
            FROM "SalesOrder"
           WHERE id=${salesOrderId} AND "companyId"=${companyId}
           FOR UPDATE
        `;
        if (!locked[0]) return notReady("NOT_FOUND");

        const order = await transaction.salesOrder.findFirst({
          where: {
            id: salesOrderId,
            companyId,
          },
          include: {
            customer: true,
            createdByStorefrontPartner: true,
            items: {
              include: {
                productVariant: {
                  include: { product: { include: { productLine: true } } },
                },
                reservations: {
                  where: { status: InventoryReservationStatus.ACTIVE },
                },
                greenCoffeeSalesReservations: {
                  where: { status: InventoryReservationStatus.ACTIVE },
                },
              },
            },
          },
        });
        if (!order?.items.length) return notReady("NOT_ELIGIBLE");

        const signaOrder =
          order.orderType !== "SAMPLE" &&
          isSignaPackagingOrder(
            order.customer?.name,
            order.createdByStorefrontPartner,
          );
        if (manualActor && !signaOrder)
          throw new BadRequestException(
            "Este fluxo é exclusivo dos pedidos Signa.",
          );
        if (
          manualActor &&
          order.status === SalesOrderStatus.PICKING &&
          order.signaOperationalStage === "PACKED"
        )
          return { advanced: true, reason: "ALREADY_PACKED" };
        if (
          ![
            SalesOrderStatus.CONFIRMED,
            SalesOrderStatus.IN_PRODUCTION,
          ].includes(order.status as "CONFIRMED" | "IN_PRODUCTION")
        )
          return notReady("NOT_ELIGIBLE");
        if (signaOrder && !manualActor)
          return notReady("WAITING_MANUAL_PACKAGING_CONFIRMATION");
        if (manualActor) {
          if (!signaOrder)
            throw new BadRequestException(
              "Este fluxo é exclusivo dos pedidos Signa.",
            );
          try {
            nextSignaStage(
              order.status,
              order.signaOperationalStage,
              "CONFIRM_PACKED",
            );
          } catch (error) {
            throw new BadRequestException((error as Error).message);
          }
        }

        await this.allocateRoastedWipForOrder(
          transaction,
          companyId,
          salesOrderId,
        );
        await this.allocateGreenCoffeeForOrder(
          transaction,
          companyId,
          salesOrderId,
        );

        const greenReservations =
          await transaction.greenCoffeeSalesReservation.findMany({
            where: {
              companyId,
              salesOrderId,
              status: InventoryReservationStatus.ACTIVE,
            },
          });
        const greenByItem = new Map<string, typeof greenReservations>();
        for (const reservation of greenReservations) {
          const current = greenByItem.get(reservation.salesOrderItemId) ?? [];
          current.push(reservation);
          greenByItem.set(reservation.salesOrderItemId, current);
        }
        const greenItems = order.items.filter(
          (item) =>
            item.productVariant?.product?.productLine?.code === "GREEN_COFFEE",
        );
        if (
          greenItems.some(
            (item) =>
              !this.greenCoffeeReservationComplete(
                item,
                greenByItem.get(item.id) ?? [],
              ),
          )
        )
          return notReady("WAITING_GREEN_COFFEE");

        const bulkReservations = await transaction.$queryRawUnsafe<
          Array<{
            id: string;
            salesOrderItemId: string;
            packageQuantity: number;
            requestedKg: Prisma.Decimal;
            reservedKg: Prisma.Decimal;
            status: string;
          }>
        >(
          `SELECT id,"salesOrderItemId","packageQuantity","requestedKg","reservedKg",status
             FROM "RoastedWipReservation"
            WHERE "companyId"=$1 AND "salesOrderId"=$2
              AND status IN ('PENDING','PARTIAL','RESERVED')
            ORDER BY id
            FOR UPDATE`,
          companyId,
          salesOrderId,
        );
        if (
          bulkReservations.some(
            (reservation) =>
              reservation.status !== "RESERVED" ||
              Number(reservation.reservedKg) + 0.0005 <
                Number(reservation.requestedKg),
          )
        )
          return notReady("WAITING_ROASTED_COFFEE");

        const bulkByItem = new Map(
          bulkReservations.map((reservation) => [
            reservation.salesOrderItemId,
            reservation,
          ]),
        );
        const nonGreenItems = order.items.filter(
          (item) =>
            item.productVariant?.product?.productLine?.code !== "GREEN_COFFEE",
        );
        const finishedWarehouse = nonGreenItems.length
          ? await transaction.warehouse.findFirst({
              where: { companyId, type: "FINISHED_GOODS" },
              orderBy: { code: "asc" },
            })
          : null;
        if (nonGreenItems.length && !finishedWarehouse)
          return notReady("NO_FINISHED_WAREHOUSE");

        for (const item of nonGreenItems) {
          const bulkReservation = bulkByItem.get(item.id);
          const existingReservation = item.reservations[0] ?? null;
          const effectiveReservation = existingReservation;
          const existingReservedUnits = Number(
            existingReservation?.quantity ?? 0,
          );
          if (!bulkReservation && existingReservedUnits >= item.quantity)
            continue;

          let finishedProduct = existingReservation
            ? await transaction.finishedProduct.findFirst({
                where: {
                  id: existingReservation.finishedProductId,
                  companyId,
                },
              })
            : await transaction.finishedProduct.findFirst({
                where: {
                  companyId,
                  productVariantId: item.productVariantId,
                  warehouseId: finishedWarehouse!.id,
                },
                orderBy: { createdAt: "asc" },
              });
          if (!finishedProduct) {
            try {
              finishedProduct = await transaction.finishedProduct.create({
                data: {
                  companyId,
                  blendId: null,
                  productionOrderId: null,
                  productVariantId: item.productVariantId,
                  warehouseId: finishedWarehouse!.id,
                  sku: item.sku,
                  name: item.productName,
                  line: item.productVariant.product.productLine.code,
                  packageWeightG: item.productVariant.netWeightGrams,
                  quantityOnHand: 0,
                  reservedQuantity: 0,
                  standardPrice: item.unitPrice,
                },
              });
            } catch (error) {
              if (!(error instanceof Prisma.PrismaClientKnownRequestError))
                throw error;
              finishedProduct = await transaction.finishedProduct.findFirst({
                where: {
                  companyId,
                  productVariantId: item.productVariantId,
                  warehouseId: finishedWarehouse!.id,
                },
              });
              if (!finishedProduct) throw error;
            }
          }

          await transaction.$queryRaw`
            SELECT id
              FROM "FinishedProduct"
             WHERE id=${finishedProduct.id}
             FOR UPDATE
          `;
          const currentBalance =
            await transaction.finishedProduct.findUniqueOrThrow({
              where: { id: finishedProduct.id },
            });
          const bulkRows = await transaction.$queryRawUnsafe<any[]>(
            `SELECT * FROM "RoastedWipReservation"
              WHERE "companyId"=$1 AND "salesOrderItemId"=$2
              FOR UPDATE`,
            companyId,
            item.id,
          );
          let bulk = bulkRows[0] ?? null;
          const packedRows = await transaction.$queryRawUnsafe<
            Array<{ packages: number; kg: number }>
          >(
            `SELECT COALESCE(SUM("packageQuantity"),0)::int AS packages,
                    COALESCE(SUM("totalWeightKg"),0)::float AS kg
               FROM "FinishedGoodsMovement"
              WHERE "companyId"=$1 AND "salesOrderItemId"=$2
                AND type::text='PRODUCTION_IN'
                AND "sourceType"='SALES_ORDER_WIP_PACKAGING'`,
            companyId,
            item.id,
          );
          const packedPackages = Number(packedRows[0]?.packages ?? 0);
          const packedKg = Number(packedRows[0]?.kg ?? 0);
          const effectiveReservedUnits =
            existingReservation?.status === InventoryReservationStatus.ACTIVE
              ? Number(existingReservation.quantity)
              : 0;
          const stepInput = () => ({
            quantity: item.quantity,
            reservedUnits: effectiveReservedUnits,
            onHand: currentBalance.quantityOnHand,
            reservedQuantity: currentBalance.reservedQuantity,
            packageWeightG: item.productVariant.netWeightGrams,
            bulk: bulk
              ? {
                  packageQuantity: Number(bulk.packageQuantity),
                  requestedKg: Number(bulk.requestedKg),
                  status: String(bulk.status),
                }
              : null,
            packedPackages,
            packedKg,
          });
          let step = autoPackStep(stepInput());
          if (step.topUpPackages > 0 && bulk) {
            // Pacotes embalados para este item foram entregues a outro
            // pedido: amplia a reserva de café torrado para embalar o que
            // falta, usando o saldo da linha (sem nova torra quando há café).
            await transaction.$executeRawUnsafe(
              `UPDATE "RoastedWipReservation"
                  SET "packageQuantity"="packageQuantity"+$2,
                      "requestedKg"="requestedKg"+$3,
                      status=CASE WHEN "reservedKg">0 THEN 'PARTIAL' ELSE 'PENDING' END,
                      "updatedAt"=NOW()
                WHERE id=$1`,
              bulk.id,
              step.topUpPackages,
              step.topUpKg,
            );
            const reopened = await transaction.$queryRawUnsafe<any[]>(
              `SELECT * FROM "RoastedWipReservation" WHERE id=$1`,
              bulk.id,
            );
            await this.fillRoastedReservation(
              transaction,
              companyId,
              reopened[0],
              item.productVariant.product.baseCoffeeProductId ??
                item.productVariant.productId,
            );
            const refreshed = await transaction.$queryRawUnsafe<any[]>(
              `SELECT * FROM "RoastedWipReservation" WHERE id=$1`,
              bulk.id,
            );
            bulk = refreshed[0];
            if (String(bulk.status) !== "RESERVED")
              return notReady("WAITING_ROASTED_COFFEE");
            step = autoPackStep(stepInput());
          }

          const availableNow =
            currentBalance.quantityOnHand - currentBalance.reservedQuantity;
          if (availableNow + step.packagesToCreate < step.reserveIncrement)
            return notReady("WAITING_FINISHED_STOCK");

          // A reserva nasce antes de os pacotes entrarem no estoque: assim a
          // regra automática de estoque não entrega esses pacotes a outro
          // pedido (foi o que travou um pedido em dez/2026).
          const reservation = effectiveReservation
            ? await transaction.inventoryReservation.update({
                where: { id: effectiveReservation.id },
                data: {
                  productVariantId: item.productVariantId,
                  finishedProductId: currentBalance.id,
                  warehouseId: currentBalance.warehouseId,
                  quantity: item.quantity,
                  status: InventoryReservationStatus.ACTIVE,
                  releasedAt: null,
                  consumedAt: null,
                },
              })
            : await transaction.inventoryReservation.upsert({
                where: { salesOrderItemId: item.id },
                create: {
                  companyId,
                  salesOrderId,
                  salesOrderItemId: item.id,
                  productVariantId: item.productVariantId,
                  finishedProductId: currentBalance.id,
                  warehouseId: currentBalance.warehouseId,
                  quantity: item.quantity,
                  status: InventoryReservationStatus.ACTIVE,
                  idempotencyKey: `SALES_RESERVATION:${item.id}`,
                },
                update: {
                  productVariantId: item.productVariantId,
                  finishedProductId: currentBalance.id,
                  warehouseId: currentBalance.warehouseId,
                  quantity: item.quantity,
                  status: InventoryReservationStatus.ACTIVE,
                  releasedAt: null,
                  consumedAt: null,
                },
              });
          if (step.packagesToCreate > 0 || step.reserveIncrement > 0) {
            // Entrada e reserva no mesmo comando: o saldo livre não muda.
            await transaction.finishedProduct.update({
              where: { id: currentBalance.id },
              data: {
                quantityOnHand: { increment: step.packagesToCreate },
                reservedQuantity: { increment: step.reserveIncrement },
              },
            });
          }
          if (step.packagesToCreate > 0) {
            await transaction.finishedGoodsMovement.create({
              data: {
                companyId,
                productionOrderId: null,
                salesOrderId,
                salesOrderItemId: item.id,
                reservationId: reservation.id,
                productVariantId: item.productVariantId,
                finishedProductId: currentBalance.id,
                warehouseId: currentBalance.warehouseId,
                type: "PRODUCTION_IN",
                packageQuantity: step.packagesToCreate,
                unit: "UN",
                totalWeightKg: step.kgToCreate,
                sourceType: "SALES_ORDER_WIP_PACKAGING",
                sourceId: salesOrderId,
                idempotencyKey: autoPackKey(
                  item.id,
                  packedPackages,
                  Number(bulk!.packageQuantity),
                ),
                reason: `${packedPackages > 0 ? "Embalagem complementar" : "Empacotamento automático"} do pedido ${order.orderNumber ?? order.code}${isSignaPackagingOrder(order.customer?.name, order.createdByStorefrontPartner) ? " · embalagens fornecidas pela Signa, custo de aquisição R$ 0,00" : ""}`,
              },
            });
          }
        }

        const readyFinishedItems = await transaction.inventoryReservation.count(
          {
            where: {
              salesOrderId,
              status: InventoryReservationStatus.ACTIVE,
            },
          },
        );
        if (readyFinishedItems + greenItems.length < order.items.length)
          return notReady("WAITING_RESERVATIONS");

        await transaction.$executeRawUnsafe(
          `UPDATE "SalesOrderItem"
              SET "pickedQuantity"=quantity,"pickedAt"=NOW()
            WHERE "salesOrderId"=$1 AND "companyId"=$2`,
          salesOrderId,
          companyId,
        );
        await transaction.salesOrder.update({
          where: { id: salesOrderId },
          data: manualActor
            ? {
                status: SalesOrderStatus.PICKING,
                signaOperationalStage: "PACKED",
              }
            : { status: SalesOrderStatus.READY_TO_SHIP },
        });
        if (manualActor)
          await recordSignaStage(transaction, order, "PACKED", manualActor);
        return { advanced: true, reason: "READY_TO_INVOICE" };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    if (result.advanced && !manualActor) {
      try {
        await this.customerLifecycle.record(
          salesOrderId,
          "ORDER_READY_TO_INVOICE",
          "Pedido pronto para emissão da NF-e",
          "O estoque necessário foi reservado automaticamente conforme o pedido. A emissão da NF-e continua dependendo de ação manual.",
          "BBOS",
          `sales-order:auto-packaged:${salesOrderId}`,
          {},
          false,
        );
      } catch (error) {
        console.error("Falha ao registrar embalagem automática do pedido", {
          orderId: salesOrderId,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return result;
  }

  private async reconcileAutomaticPackaging() {
    if (this.automaticPackagingRunning) return;
    this.automaticPackagingRunning = true;
    try {
      const candidates = await this.database.salesOrder.findMany({
        where: {
          status: {
            in: [SalesOrderStatus.CONFIRMED, SalesOrderStatus.IN_PRODUCTION],
          },
        },
        select: { id: true, companyId: true },
        orderBy: { orderedAt: "asc" },
        take: 200,
      });
      try {
        await this.releaseRedundantRoastedReservations();
      } catch (error) {
        console.error("Falha ao soltar café torrado de pedidos já atendidos", {
          message: error instanceof Error ? error.message : String(error),
        });
      }
      for (const order of candidates) {
        try {
          await this.automaticallyPackageReadyOrder(order.companyId, order.id);
        } catch (error) {
          console.error("Falha ao automatizar embalagem do pedido", {
            orderId: order.id,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    } finally {
      this.automaticPackagingRunning = false;
    }
  }

  /**
   * Item que já recebeu pacotes do estoque (reserva de pacotes completa) e
   * passou da embalagem não precisa mais do café torrado reservado para ele.
   * Solta essa reserva para a linha poder atender outros pedidos.
   */
  private async releaseRedundantRoastedReservations() {
    await this.database.$transaction(async (transaction) => {
      const rows = await transaction.$queryRawUnsafe<
        Array<{ allocationId: string; wipLotId: string; releasable: number }>
      >(
        `SELECT allocation.id AS "allocationId",allocation."wipLotId",
                (allocation."quantityKg"-allocation."consumedKg")::float AS releasable
           FROM "RoastedWipReservation" reservation
           JOIN "SalesOrder" so ON so.id=reservation."salesOrderId"
           JOIN "SalesOrderItem" soi ON soi.id=reservation."salesOrderItemId"
           JOIN "InventoryReservation" ir ON ir."salesOrderItemId"=soi.id
           JOIN "RoastedWipReservationAllocation" allocation ON allocation."reservationId"=reservation.id
          WHERE reservation.status IN ('PENDING','PARTIAL','RESERVED')
            AND so.status::text IN ('RESERVED','PICKING','READY_TO_SHIP','INVOICED','SHIPPED','DELIVERED')
            AND ir.status::text IN ('ACTIVE','CONSUMED') AND ir.quantity>=soi.quantity
            AND NOT EXISTS (
              SELECT 1 FROM "RoastedWipReservationAllocation" used
               WHERE used."reservationId"=reservation.id AND used."consumedKg">0)
            AND NOT EXISTS (
              SELECT 1 FROM "FinishedGoodsMovement" m
               WHERE m."salesOrderItemId"=soi.id AND m."sourceType"='SALES_ORDER_WIP_PACKAGING')
          ORDER BY allocation."wipLotId"
          FOR UPDATE OF reservation,allocation`,
      );
      for (const row of rows) {
        if (Number(row.releasable) <= 0) continue;
        await transaction.$executeRawUnsafe(
          `UPDATE "RoastedWipLot"
              SET "reservedKg"=GREATEST(0,"reservedKg"-$2),"updatedAt"=NOW()
            WHERE id=$1`,
          row.wipLotId,
          Number(row.releasable),
        );
      }
      if (!rows.length) return;
      await transaction.$executeRawUnsafe(
        `UPDATE "RoastedWipReservation" reservation
            SET status='RELEASED',"updatedAt"=NOW()
          WHERE reservation.id IN (
            SELECT allocation."reservationId" FROM "RoastedWipReservationAllocation" allocation
             WHERE allocation.id = ANY($1::text[]))`,
        rows.map((row) => row.allocationId),
      );
    });
  }

  onModuleInit() {
    // Preview instances sharing the production database must stay passive.
    if (scheduledJobsDisabled()) return;
    void this.reconcileAutomaticPackaging();
    this.automaticPackagingTimer = setInterval(
      () => void this.reconcileAutomaticPackaging(),
      30_000,
    );
    this.automaticPackagingTimer.unref?.();
  }

  private async releaseRoastedWipForOrder(
    transaction: Prisma.TransactionClient,
    companyId: string,
    salesOrderId: string,
  ) {
    const allocations = await transaction.$queryRawUnsafe<any[]>(
      `SELECT allocation.id,allocation."wipLotId",
              (allocation."quantityKg"-allocation."consumedKg")::float AS releasable
         FROM "RoastedWipReservationAllocation" allocation
         JOIN "RoastedWipReservation" reservation ON reservation.id=allocation."reservationId"
        WHERE reservation."companyId"=$1 AND reservation."salesOrderId"=$2
          AND reservation.status IN ('PENDING','PARTIAL','RESERVED')
        ORDER BY allocation."wipLotId"
        FOR UPDATE OF allocation`,
      companyId,
      salesOrderId,
    );
    for (const allocation of allocations) {
      const releasable = Number(allocation.releasable ?? 0);
      if (releasable <= 0) continue;
      await transaction.$executeRawUnsafe(
        `UPDATE "RoastedWipLot"
            SET "reservedKg"=GREATEST(0,"reservedKg"-$2),"updatedAt"=NOW()
          WHERE id=$1`,
        allocation.wipLotId,
        releasable,
      );
    }
    await transaction.$executeRawUnsafe(
      `UPDATE "RoastedWipReservation"
          SET status='RELEASED',"updatedAt"=NOW()
        WHERE "companyId"=$1 AND "salesOrderId"=$2
          AND status IN ('PENDING','PARTIAL','RESERVED')`,
      companyId,
      salesOrderId,
    );
  }

  onModuleDestroy() {
    if (this.automaticPackagingTimer)
      clearInterval(this.automaticPackagingTimer);
    return this.database.$disconnect();
  }

  async list(
    companyId: string,
    excludePlatformOrders = false,
    storefrontPartnerId?: string | null,
  ) {
    const platformScope: Prisma.SalesOrderWhereInput = excludePlatformOrders
      ? {
          externalOrderId: null,
          importedAt: null,
          OR: [
            { salesChannelId: null },
            {
              salesChannel: {
                is: {
                  OR: [
                    { type: { not: "ECOMMERCE" }, platformCode: null },
                    { platformCode: "BISPO_STORE" },
                  ],
                },
              },
            },
          ],
        }
      : {};
    const orders = await this.database.salesOrder.findMany({
      where: {
        companyId,
        status: { not: SalesOrderStatus.CANCELLED },
        ...platformScope,
        ...(storefrontPartnerId
          ? salesOrderPortfolioWhere(storefrontPartnerId)
          : {}),
      },
      include: this.orderInclude,
      orderBy: { orderedAt: "desc" },
    });
    if (!orders.length) return orders;
    const [shipments, payments, fiscalDocuments, invoiceEmails] = await Promise.all([
      this.database.$queryRawUnsafe<
        Array<{
          salesOrderId: string;
          status: string;
          carrierName: string | null;
          serviceName: string | null;
          trackingCode: string | null;
          authorizationCode: string | null;
          reexpeditionId: string | null;
          latestEventTitle: string | null;
          latestEventDetail: string | null;
          latestEventAt: Date | null;
          updatedAt: Date;
        }>
      >(
        `SELECT DISTINCT ON (shipment."salesOrderId")
                shipment."salesOrderId",shipment.status,shipment."carrierName",shipment."serviceName",
                shipment."trackingCode",shipment.metadata->>'authorization_code' AS "authorizationCode",
                shipment.metadata->>'reexpeditionId' AS "reexpeditionId",
                event.title AS "latestEventTitle",event.detail AS "latestEventDetail",
                event."occurredAt" AS "latestEventAt",shipment."updatedAt"
           FROM "Shipment" shipment
           LEFT JOIN LATERAL (
             SELECT "replacementShipmentId"
               FROM "SalesOrderReexpedition"
              WHERE "salesOrderId"=shipment."salesOrderId"
              ORDER BY "attemptNumber" DESC LIMIT 1
           ) reexpedition ON TRUE
           LEFT JOIN LATERAL (
             SELECT title,detail,"occurredAt"
               FROM "SalesOrderCustomerEvent"
              WHERE "salesOrderId"=shipment."salesOrderId" AND source='CARRIER'
              ORDER BY "occurredAt" DESC LIMIT 1
           ) event ON TRUE
          WHERE shipment.provider='MELHOR_ENVIO'
            AND shipment."salesOrderId"=ANY($1::text[])
          ORDER BY shipment."salesOrderId",
                   CASE WHEN shipment.id=reexpedition."replacementShipmentId" THEN 0 ELSE 1 END,
                   shipment."createdAt" DESC,shipment."updatedAt" DESC`,
        orders.map((order) => order.id),
      ),
      this.database.$queryRawUnsafe<SalesOrderPaymentSummary[]>(
        `SELECT orders.id AS "salesOrderId",
                CASE
                  WHEN receivable.status='PAID' OR attempt.status='PAID' THEN 'PAID'
                  ELSE attempt.status
                END AS status,
                COALESCE(payment.method,attempt.method) AS method,
                ROUND(COALESCE(receivable.amount,orders."totalAmount")*100)::int AS "amountCents",
                attempt."expiresAt",
                COALESCE(receivable."paymentDate",attempt."paidAt") AS "paidAt",
                CASE WHEN receivable.status::text IN ('OPEN','PARTIALLY_PAID','OVERDUE') THEN receivable."dueDate" END AS "dueDate",
                CASE WHEN receivable.status::text IN ('OPEN','PARTIALLY_PAID','OVERDUE') THEN ROUND(receivable."openAmount"*100)::int END AS "openCents"
           FROM "SalesOrder" orders
           LEFT JOIN "AccountsReceivable" receivable ON receivable."salesOrderId"=orders.id
           LEFT JOIN LATERAL (
             SELECT item.method,item."paidAt"
               FROM "Payment" item
              WHERE item."accountsReceivableId"=receivable.id
              ORDER BY item."paidAt" DESC,item."createdAt" DESC LIMIT 1
           ) payment ON TRUE
           LEFT JOIN LATERAL (
             SELECT item.status,item.method,item."expiresAt",item."paidAt"
               FROM "SalesOrderPaymentAttempt" item
              WHERE item."salesOrderId"=orders.id
              ORDER BY item."attemptNumber" DESC LIMIT 1
           ) attempt ON TRUE
          WHERE orders.id=ANY($1::text[])
            AND (receivable.id IS NOT NULL OR attempt.status IS NOT NULL)`,
        orders.map((order) => order.id),
      ),
      this.database.$queryRawUnsafe<
        Array<{
          salesOrderId: string;
          status: string;
          externalId: string | null;
          number: string | null;
        }>
      >(
        `SELECT DISTINCT ON ("salesOrderId") "salesOrderId",status,"externalId",number
           FROM "FiscalDocument"
          WHERE direction='OUTBOUND' AND "salesOrderId"=ANY($1::text[])
          ORDER BY "salesOrderId","createdAt" DESC`,
        orders.map((order) => order.id),
      ),
      this.invoiceEmails(orders.map((order) => order.id)),
    ]);
    const emailByOrder = new Map(
      invoiceEmails.map((email) => [email.salesOrderId, email]),
    );
    const byOrder = new Map(
      shipments.map((shipment) => [shipment.salesOrderId, shipment]),
    );
    const paymentByOrder = new Map(
      payments.map((payment) => [payment.salesOrderId, payment]),
    );
    const fiscalByOrder = new Map(
      fiscalDocuments.map((document) => [document.salesOrderId, document]),
    );
    return orders.map((order) => ({
      ...order,
      shipment: byOrder.get(order.id) ?? null,
      payment: paymentByOrder.get(order.id) ?? null,
      fiscalStatus: fiscalByOrder.get(order.id)?.status ?? null,
      fiscalExternalId: fiscalByOrder.get(order.id)?.externalId ?? null,
      fiscalNumber: fiscalByOrder.get(order.id)?.number ?? null,
      invoiceEmail: invoiceEmailView(emailByOrder.get(order.id)),
    }));
  }

  /** Último e-mail da NF (PDF + XML) de cada pedido: se saiu, quando e para quem. */
  private invoiceEmails(orderIds: string[]) {
    if (!orderIds.length) return Promise.resolve([] as InvoiceEmailRow[]);
    return this.database.$queryRawUnsafe<InvoiceEmailRow[]>(
      `SELECT DISTINCT ON ("salesOrderId") "salesOrderId",status::text AS status,"sentAt",destination
         FROM "CustomerNotificationOutbox"
        WHERE template='INVOICE_ISSUED' AND channel='EMAIL' AND "salesOrderId"=ANY($1::text[])
        ORDER BY "salesOrderId",("sentAt" IS NOT NULL) DESC,"sentAt" DESC NULLS LAST,"createdAt" DESC`,
      orderIds,
    );
  }

  async get(companyId: string, id: string) {
    const order = await this.database.salesOrder.findFirst({
      where: { id, companyId },
      include: this.orderInclude,
    });
    if (!order) throw new NotFoundException("Pedido não encontrado.");
    if (typeof (this.database as any).$queryRawUnsafe !== "function") {
      return { ...order, payment: null };
    }
    const [payments, fiscalDocuments, invoiceEmails] = await Promise.all([
      this.database.$queryRawUnsafe<SalesOrderPaymentSummary[]>(
        `SELECT orders.id AS "salesOrderId",
                CASE
                  WHEN receivable.status='PAID' OR attempt.status='PAID' THEN 'PAID'
                  ELSE attempt.status
                END AS status,
                COALESCE(payment.method,attempt.method) AS method,
                ROUND(COALESCE(receivable.amount,orders."totalAmount")*100)::int AS "amountCents",
                attempt."expiresAt",
                COALESCE(receivable."paymentDate",attempt."paidAt") AS "paidAt",
                CASE WHEN receivable.status::text IN ('OPEN','PARTIALLY_PAID','OVERDUE') THEN receivable."dueDate" END AS "dueDate",
                CASE WHEN receivable.status::text IN ('OPEN','PARTIALLY_PAID','OVERDUE') THEN ROUND(receivable."openAmount"*100)::int END AS "openCents"
           FROM "SalesOrder" orders
           LEFT JOIN "AccountsReceivable" receivable ON receivable."salesOrderId"=orders.id
           LEFT JOIN LATERAL (
             SELECT item.method,item."paidAt"
               FROM "Payment" item
              WHERE item."accountsReceivableId"=receivable.id
              ORDER BY item."paidAt" DESC,item."createdAt" DESC LIMIT 1
           ) payment ON TRUE
           LEFT JOIN LATERAL (
             SELECT item.status,item.method,item."expiresAt",item."paidAt"
               FROM "SalesOrderPaymentAttempt" item
              WHERE item."salesOrderId"=orders.id
              ORDER BY item."attemptNumber" DESC LIMIT 1
           ) attempt ON TRUE
          WHERE orders.id=$1
            AND (receivable.id IS NOT NULL OR attempt.status IS NOT NULL)
          LIMIT 1`,
        order.id,
      ),
      this.database.$queryRawUnsafe<any[]>(
        `SELECT status,"externalId",number
           FROM "FiscalDocument"
          WHERE "salesOrderId"=$1 AND direction='OUTBOUND'
          ORDER BY "createdAt" DESC LIMIT 1`,
        order.id,
      ),
      this.invoiceEmails([order.id]),
    ]);
    return {
      ...order,
      invoiceEmail: invoiceEmailView(invoiceEmails[0]),
      payment: payments[0] ?? null,
      fiscalStatus: fiscalDocuments[0]?.status ?? null,
      fiscalExternalId: fiscalDocuments[0]?.externalId ?? null,
      fiscalNumber: fiscalDocuments[0]?.number ?? null,
    };
  }

  async exportOverview(companyId: string) {
    const orders = await this.database.salesOrder.findMany({
      where: { companyId, salesChannel: { type: "EXPORTACAO" } },
      select: {
        id: true,
        code: true,
        orderNumber: true,
        status: true,
        totalAmount: true,
        quantity: true,
        orderedAt: true,
        expectedDeliveryDate: true,
        incoterm: true,
        incotermLocation: true,
        customerReference: true,
        customer: { select: { name: true } },
        salesChannel: { select: { name: true, currency: true } },
        items: {
          select: {
            id: true,
            sku: true,
            productName: true,
            quantity: true,
          },
        },
      },
      orderBy: { orderedAt: "desc" },
    });
    const active = orders.filter((order) => order.status !== "CANCELLED");
    const currencyFor = (order: (typeof orders)[number]) =>
      order.salesChannel?.currency?.trim().toUpperCase() || "UNSPECIFIED";
    const totalsByCurrency = Array.from(
      active.reduce((totals, order) => {
        const currency = currencyFor(order);
        totals.set(
          currency,
          (totals.get(currency) ?? 0) + Number(order.totalAmount),
        );
        return totals;
      }, new Map<string, number>()),
    ).map(([currency, amount]) => ({ currency, amount }));
    const items = orders.map((order) => {
      const missing = [
        ...(currencyFor(order) === "UNSPECIFIED" ? ["Moeda"] : []),
        ...(!order.incoterm ? ["Incoterm"] : []),
        ...(!order.incotermLocation ? ["Local nomeado"] : []),
        ...(!order.expectedDeliveryDate ? ["Prazo prometido"] : []),
      ];
      return {
        ...order,
        totalAmount: Number(order.totalAmount),
        currency: currencyFor(order),
        readiness: { ready: missing.length === 0, missing },
      };
    });
    return {
      metrics: {
        orders: orders.length,
        open: active.filter(
          (order) => !["DELIVERED", "CANCELLED"].includes(order.status),
        ).length,
        ready: items.filter(
          (order) => order.status !== "CANCELLED" && order.readiness.ready,
        ).length,
        attention: items.filter(
          (order) =>
            !order.readiness.ready &&
            !["DELIVERED", "CANCELLED"].includes(order.status),
        ).length,
        totalsByCurrency,
      },
      items,
      source: "database" as const,
      updatedAt: new Date().toISOString(),
    };
  }

  async options(companyId: string, storefrontPartnerId?: string | null) {
    const [customers, balances, brokers, greenVariants, greenStock] =
      await Promise.all([
        this.database.customer.findMany({
          where: {
            companyId,
            ...(storefrontPartnerId
              ? {
                  storefrontPartners: {
                    some: { partnerId: storefrontPartnerId },
                  },
                }
              : {}),
          },
          orderBy: { name: "asc" },
        }),
        this.database.finishedProduct.findMany({
          where: {
            productVariantId: { not: null },
            productVariant: {
              active: true,
              product: {
                active: true,
                productLine: { companyId, code: { not: "GREEN_COFFEE" } },
              },
            },
          },
          include: {
            warehouse: true,
            productVariant: {
              include: { product: { include: { productLine: true } } },
            },
          },
        }),
        this.database.$queryRaw<SalesBrokerOption[]>(Prisma.sql`
        SELECT broker.id,
               partner.name,
               partner."tradeName",
               broker.active
          FROM "Broker" broker
          JOIN "StorefrontPartner" partner
            ON partner.id = broker."businessPartnerId"
         WHERE broker."companyId" = ${companyId}
           AND broker.active = TRUE
           AND partner.active = TRUE
           AND partner."isSalesBroker" = TRUE
           AND (${storefrontPartnerId ?? null}::text IS NULL OR partner.id = ${storefrontPartnerId ?? null})
         ORDER BY partner.name ASC
      `),
        this.database.productVariant.findMany({
          where: {
            active: true,
            product: {
              active: true,
              productLine: { companyId, code: "GREEN_COFFEE" },
            },
          },
          include: { product: { include: { productLine: true } } },
          orderBy: [{ product: { name: "asc" } }, { netWeightGrams: "asc" }],
        }),
        this.database.$queryRaw<
          Array<{
            warehouseId: string;
            warehouse: string;
            quantityOnHand: Prisma.Decimal;
            reservedQuantity: Prisma.Decimal;
          }>
        >(Prisma.sql`
        SELECT warehouse.id AS "warehouseId",
               warehouse.name AS warehouse,
               COALESCE(SUM(lot."currentWeightKg"),0) AS "quantityOnHand",
               COALESCE(SUM(lot."reservedWeightKg"),0) AS "reservedQuantity"
          FROM "CoffeeLot" lot
          JOIN "Warehouse" warehouse ON warehouse.id=lot."warehouseId"
         WHERE lot."companyId"=${companyId}
           AND lot.status='APPROVED'
         GROUP BY warehouse.id,warehouse.name
         ORDER BY COALESCE(SUM(lot."currentWeightKg"),0) DESC,warehouse.name ASC
      `),
      ]);
    const primaryGreenStock = greenStock[0] ?? null;
    return {
      customers: customers.map((customer) => ({
        id: customer.id,
        name: customer.name,
        segment: customer.segment,
        active: customer.active,
        paymentTerms: customer.paymentTerms,
        creditStatus: customer.creditStatus,
        creditLimit: customer.creditLimit,
        fiscalReadiness: assessCustomerFiscalReadiness(customer),
      })),
      brokers,
      variants: [
        ...balances.map((item) => ({
          productVariantId: item.productVariantId,
          warehouseId: item.warehouseId,
          warehouse: item.warehouse.name,
          line: item.productVariant!.product.productLine.name,
          lineCode: item.productVariant!.product.productLine.code,
          product: item.productVariant!.product.name,
          sku: item.productVariant!.sku,
          presentationGrams: item.productVariant!.netWeightGrams,
          salesUnit: item.productVariant!.salesUnit,
          ...salesInventoryBalance(item.quantityOnHand, item.reservedQuantity),
        })),
        ...greenVariants.map((variant) => {
          const freeKg = Number(primaryGreenStock?.quantityOnHand ?? 0);
          const reservedKg = Number(primaryGreenStock?.reservedQuantity ?? 0);
          const physicalKg = freeKg + reservedKg;
          const unitKg = variant.netWeightGrams / 1000;
          return {
            productVariantId: variant.id,
            warehouseId: primaryGreenStock?.warehouseId ?? "",
            warehouse: primaryGreenStock?.warehouse ?? "Estoque de café verde",
            line: variant.product.productLine.name,
            lineCode: variant.product.productLine.code,
            product: variant.product.name,
            sku: variant.sku,
            presentationGrams: variant.netWeightGrams,
            salesUnit: variant.salesUnit,
            onHand: unitKg > 0 ? Math.floor(physicalKg / unitKg) : 0,
            reserved: unitKg > 0 ? Math.ceil(reservedKg / unitKg) : 0,
            available: unitKg > 0 ? Math.floor(freeKg / unitKg) : 0,
          };
        }),
      ],
    };
  }

  async create(
    companyId: string,
    input: CreateSalesOrderInput,
    externalTransaction?: Prisma.TransactionClient,
  ) {
    const orderType = resolveSalesOrderType(input.orderType);
    if (!input.items.length)
      throw new BadRequestException("O pedido deve possuir ao menos um item.");
    if (
      new Set(input.items.map((item) => item.productVariantId)).size !==
      input.items.length
    )
      throw new BadRequestException(
        "Agrupe quantidades do mesmo SKU em um único item.",
      );
    for (const item of input.items) {
      if (
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0 ||
        item.unitPrice < 0
      )
        throw new BadRequestException(
          "Quantidade e preço do item são inválidos.",
        );
    }
    if (orderType === "SAMPLE" && input.brokerId) {
      throw new BadRequestException(
        "Pedido de amostra não pode gerar comissão comercial.",
      );
    }
    const pricedItems = input.items.map((item) => ({
      ...item,
      unitPrice:
        orderType === "SAMPLE" ? SAMPLE_FISCAL_PACKAGE_VALUE : item.unitPrice,
    }));
    const createInTransaction = async (
      transaction: Prisma.TransactionClient,
    ) => {
      const customer = await transaction.customer.findFirst({
        where: { id: input.customerId, companyId },
      });
      if (!customer) throw new BadRequestException("Cliente não encontrado.");
      const fiscalError = customerFiscalReadinessMessage(customer);
      if (fiscalError) throw new BadRequestException(fiscalError);
      if (input.brokerId) {
        const brokers = await transaction.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
              SELECT broker.id
                FROM "Broker" broker
                JOIN "StorefrontPartner" partner
                  ON partner.id = broker."businessPartnerId"
               WHERE broker.id = ${input.brokerId}
                 AND broker."companyId" = ${customer.companyId}
                 AND broker.active = TRUE
                 AND partner.active = TRUE
                 AND partner."isSalesBroker" = TRUE
               LIMIT 1
            `,
        );
        if (!brokers.length)
          throw new BadRequestException(
            "Corretor inválido ou inativo para esta empresa.",
          );
      }
      const salesChannel = input.salesChannelId
        ? await transaction.salesChannel.findFirst({
            where: {
              id: input.salesChannelId,
              companyId: customer.companyId,
              active: true,
            },
          })
        : null;
      if (input.salesChannelId && !salesChannel)
        throw new BadRequestException(
          "Canal de venda inválido para a empresa.",
        );
      const isInternationalSample =
        orderType === "SAMPLE" && salesChannel?.type === "EXPORTACAO";
      const customsDeclaredValue = Number(input.customsDeclaredValue);
      if (
        isInternationalSample &&
        (!Number.isFinite(customsDeclaredValue) || customsDeclaredValue <= 0)
      ) {
        throw new BadRequestException(
          "A amostra internacional exige valor aduaneiro declarado positivo.",
        );
      }
      const variants = await transaction.productVariant.findMany({
        where: {
          id: { in: pricedItems.map((item) => item.productVariantId) },
        },
        include: { product: { include: { productLine: true } } },
      });
      if (variants.length !== pricedItems.length)
        throw new BadRequestException(
          "Um ou mais ProductVariants não foram encontrados.",
        );
      const invalid = variants.find(
        (item) =>
          !item.active ||
          !item.product.active ||
          !item.product.productLine.active,
      );
      if (invalid)
        throw new BadRequestException(`SKU ${invalid.sku} está inativo.`);
      if (
        variants.some(
          (item) => item.product.productLine.companyId !== customer.companyId,
        )
      )
        throw new BadRequestException(
          "Cliente e produtos devem pertencer à mesma empresa.",
        );
      const discount = orderType === "SAMPLE" ? 0 : (input.discount ?? 0);
      const freight = orderType === "SAMPLE" ? 0 : (input.freight ?? 0);
      const totalQuantity = pricedItems.reduce(
        (sum, item) => sum + item.quantity,
        0,
      );
      const totalAmount = pricedItems.reduce(
        (sum, item) => sum + item.quantity * item.unitPrice,
        0,
      );
      return transaction.salesOrder.create({
        data: {
          companyId: customer.companyId,
          customerId: customer.id,
          createdByStorefrontPartnerId:
            input.createdByStorefrontPartnerId ?? undefined,
          brokerId: input.brokerId,
          brokerCommissionMode:
            orderType === "SAMPLE" ? undefined : input.brokerCommissionMode,
          brokerCommissionPercent:
            orderType === "SAMPLE" ? undefined : input.brokerCommissionPercent,
          brokerCommissionPerPackage:
            orderType === "SAMPLE"
              ? undefined
              : input.brokerCommissionPerPackage,
          brokerCommissionAmount:
            orderType === "SAMPLE" ? undefined : input.brokerCommissionAmount,
          salesChannelId: salesChannel?.id,
          currency:
            String(input.currency ?? salesChannel?.currency ?? "BRL")
              .trim()
              .toUpperCase() || "BRL",
          exchangeRateToBrl: input.exchangeRateToBrl,
          exchangeRateDate: input.exchangeRateDate
            ? new Date(input.exchangeRateDate)
            : undefined,
          customsDeclaredValue: isInternationalSample
            ? customsDeclaredValue
            : undefined,
          exportDepartureLocation: input.exportDepartureLocation,
          exportDepartureState: input.exportDepartureState,
          code: input.code,
          orderNumber: input.orderNumber ?? input.code,
          orderType,
          quantity: totalQuantity,
          unitPrice: totalQuantity ? totalAmount / totalQuantity : 0,
          totalAmount: totalAmount - discount + freight,
          subtotal: totalAmount,
          discount,
          freight,
          notes: input.notes,
          orderDate: new Date(),
          expectedDeliveryDate: input.expectedDeliveryDate
            ? new Date(input.expectedDeliveryDate)
            : undefined,
          status: SalesOrderStatus.DRAFT,
          items: {
            create: pricedItems.map((item) => {
              const variant = variants.find(
                (candidate) => candidate.id === item.productVariantId,
              )!;
              return {
                companyId: customer.companyId,
                productVariantId: variant.id,
                productName: variant.product.name,
                sku: variant.sku,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                totalAmount: item.quantity * item.unitPrice,
                pricingSource:
                  orderType === "SAMPLE"
                    ? "SAMPLE"
                    : (item.pricingSource ?? "CHANNEL"),
                baseProductPriceId:
                  orderType === "SAMPLE" ? undefined : item.baseProductPriceId,
                customerProductPriceId:
                  orderType === "SAMPLE"
                    ? undefined
                    : item.customerProductPriceId,
                priceSnapshot: item.priceSnapshot ?? {
                  capturedAt: new Date().toISOString(),
                  source:
                    orderType === "SAMPLE"
                      ? "SAMPLE"
                      : (item.pricingSource ?? "CHANNEL"),
                  effectiveUnitPrice: item.unitPrice,
                  currency:
                    String(input.currency ?? salesChannel?.currency ?? "BRL")
                      .trim()
                      .toUpperCase() || "BRL",
                },
              };
            }) as Prisma.SalesOrderItemUncheckedCreateWithoutSalesOrderInput[],
          },
        },
        include: this.orderInclude,
      });
    };
    // When called as part of partner submission, the caller owns commit/rollback.
    // Existing callers retain the same standalone transaction and isolation level.
    return externalTransaction
      ? createInTransaction(externalTransaction)
      : this.database.$transaction(createInTransaction, {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        });
  }

  async confirm(
    companyId: string,
    id: string,
    operator?: { id: string; name: string },
  ) {
    const result = await this.database.$transaction(async (transaction) => {
      const order = await transaction.salesOrder.findFirst({
        where: { id, companyId },
        include: {
          customer: true,
          items: true,
          createdByStorefrontPartner: {
            select: { portalAccessLevel: true, name: true },
          },
        },
      });
      if (!order) throw new NotFoundException("Pedido não encontrado.");
      const productionToOrder =
        order.createdByStorefrontPartner?.portalAccessLevel === "DISTRIBUTOR";
      const signaOrder =
        order.orderType !== "SAMPLE" &&
        isSignaPackagingOrder(
          order.customer?.name,
          order.createdByStorefrontPartner,
        );
      if (
        signaOrder &&
        order.status === SalesOrderStatus.DRAFT &&
        !order.expectedDeliveryDate
      )
        throw new BadRequestException(
          "Defina a previsão de retirada ou entrega antes de aceitar o pedido Signa.",
        );
      await this.termApprovals?.assertApproved(transaction, companyId, id);
      if (
        order.status === SalesOrderStatus.CONFIRMED ||
        (productionToOrder && order.status === SalesOrderStatus.IN_PRODUCTION)
      ) {
        await this.allocateRoastedWipForOrder(transaction, companyId, id);
        await this.allocateGreenCoffeeForOrder(transaction, companyId, id);
        return { orderId: id, idempotent: true, status: order.status };
      }
      if (order.status !== SalesOrderStatus.DRAFT)
        throw new BadRequestException(
          "Somente pedidos em rascunho podem ser confirmados.",
        );
      if (!order.items.length)
        throw new BadRequestException(
          "Pedido legado sem itens não pode ser reservado automaticamente.",
        );
      await transaction.salesOrder.update({
        where: { id },
        data: {
          status: productionToOrder
            ? SalesOrderStatus.IN_PRODUCTION
            : SalesOrderStatus.CONFIRMED,
          ...(signaOrder ? { signaOperationalStage: "ACCEPTED" } : {}),
        },
      });
      if (signaOrder)
        await recordSignaStage(
          transaction,
          order,
          "ACCEPTED",
          operator ?? { id: "BBOS", name: "Equipe Bispo" },
        );
      await this.allocateRoastedWipForOrder(transaction, companyId, id);
      await this.allocateGreenCoffeeForOrder(transaction, companyId, id);
      return {
        orderId: id,
        idempotent: false,
        status: productionToOrder
          ? SalesOrderStatus.IN_PRODUCTION
          : SalesOrderStatus.CONFIRMED,
      };
    });
    await this.customerLifecycle.record(
      id,
      "ORDER_CONFIRMED",
      "Pedido confirmado",
      "O pedido foi confirmado pela equipe Bispo Coffees.",
      "BBOS",
      `sales-order:confirmed:${id}`,
      {},
      false,
    );
    let automaticPackaging: Awaited<
      ReturnType<SalesOrdersService["automaticallyPackageReadyOrder"]>
    > | null = null;
    try {
      automaticPackaging = await this.automaticallyPackageReadyOrder(
        companyId,
        id,
      );
    } catch (error) {
      console.error("Falha ao automatizar embalagem após confirmar pedido", {
        orderId: id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return { ...result, automaticPackaging };
  }

  async reserve(
    companyId: string,
    id: string,
    warehouseByVariant?: Record<string, string>,
  ) {
    return this.reserveWithStatuses(
      companyId,
      id,
      [SalesOrderStatus.CONFIRMED],
      warehouseByVariant,
    );
  }

  async reserveForPayment(
    companyId: string,
    id: string,
    warehouseByVariant?: Record<string, string>,
  ) {
    return this.reserveWithStatuses(
      companyId,
      id,
      [
        SalesOrderStatus.DRAFT,
        SalesOrderStatus.CONFIRMED,
        SalesOrderStatus.CANCELLED,
      ],
      warehouseByVariant,
    );
  }

  private async reserveWithStatuses(
    companyId: string,
    id: string,
    allowedStatuses: SalesOrderStatus[],
    warehouseByVariant?: Record<string, string>,
  ) {
    return this.database.$transaction(
      async (transaction) => {
        const locked = await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT id
            FROM "SalesOrder"
           WHERE id=${id} AND "companyId"=${companyId}
           FOR UPDATE
        `;
        if (!locked[0]) throw new NotFoundException("Pedido não encontrado.");

        const order = await transaction.salesOrder.findFirst({
          where: { id, companyId },
          include: {
            items: {
              include: {
                productVariant: {
                  include: { product: { include: { productLine: true } } },
                },
              },
            },
            reservations: true,
            greenCoffeeSalesReservations: true,
          },
        });
        if (!order) throw new NotFoundException("Pedido não encontrado.");
        const activeReservations = order.reservations.filter(
          (reservation) =>
            reservation.status === InventoryReservationStatus.ACTIVE,
        );
        const activeGreenReservations = (
          order.greenCoffeeSalesReservations ?? []
        ).filter(
          (reservation) =>
            reservation.status === InventoryReservationStatus.ACTIVE,
        );
        const greenItems = order.items.filter(
          (item) =>
            item.productVariant?.product?.productLine?.code === "GREEN_COFFEE",
        );
        const greenComplete = greenItems.every((item) =>
          this.greenCoffeeReservationComplete(
            item,
            activeGreenReservations.filter(
              (reservation) => reservation.salesOrderItemId === item.id,
            ),
          ),
        );
        const coveredFinishedItemIds = new Set(
          activeReservations
            .map((reservation) => reservation.salesOrderItemId)
            .filter(Boolean),
        );
        const coveredFinishedItems =
          coveredFinishedItemIds.size || activeReservations.length;
        if (
          (order.status === SalesOrderStatus.RESERVED ||
            order.status === SalesOrderStatus.PICKING ||
            order.status === SalesOrderStatus.READY_TO_SHIP ||
            order.status === SalesOrderStatus.INVOICED) &&
          coveredFinishedItems + greenItems.length === order.items.length &&
          greenComplete
        )
          return {
            orderId: id,
            idempotent: true,
            reservations: activeReservations,
            greenCoffeeReservations: activeGreenReservations,
            status: order.status,
          };
        if (activeReservations.length) {
          throw new BadRequestException(
            "O pedido possui uma reserva de estoque incompleta e requer conferência.",
          );
        }
        if (!allowedStatuses.includes(order.status))
          throw new BadRequestException(
            "Somente pedidos confirmados podem reservar estoque.",
          );
        if (!order.items.length)
          throw new BadRequestException(
            "Pedido legado sem itens não pode ser reservado automaticamente.",
          );
        const unmappedWhiteLabel = order.items.find(
          (item) =>
            item.productVariant.product.commercialKind === "WHITE_LABEL" &&
            !item.productVariant.product.baseCoffeeProductId,
        );
        if (unmappedWhiteLabel)
          throw new BadRequestException(
            `O White Label ${unmappedWhiteLabel.productName} ainda não possui café-base definido. Vincule-o a uma linha e perfil antes de reservar.`,
          );

        await this.allocateRoastedWipForOrder(transaction, companyId, id);
        await this.allocateGreenCoffeeForOrder(transaction, companyId, id);
        const allocatedGreenReservations =
          await transaction.greenCoffeeSalesReservation.findMany({
            where: {
              companyId,
              salesOrderId: id,
              status: InventoryReservationStatus.ACTIVE,
            },
          });
        for (const item of greenItems) {
          const itemReservations = allocatedGreenReservations.filter(
            (reservation) => reservation.salesOrderItemId === item.id,
          );
          if (!this.greenCoffeeReservationComplete(item, itemReservations)) {
            const requestedKg =
              (item.quantity * item.productVariant.netWeightGrams) / 1000;
            const reservedKg = itemReservations.reduce(
              (total, reservation) => total + Number(reservation.quantityKg),
              0,
            );
            throw new BadRequestException(
              `Café verde aprovado insuficiente: necessário ${requestedKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg, reservado ${reservedKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg.`,
            );
          }
        }
        const bulkReservations = await transaction.$queryRawUnsafe<
          RoastedWipReservationRow[]
        >(
          `SELECT reservation.id,reservation."salesOrderItemId",
                    reservation."packageQuantity",reservation."requestedKg",
                    reservation."reservedKg",reservation.status,
                    stock_product.name AS "stockProductName",
                    stock_line.name AS "stockLineName"
               FROM "RoastedWipReservation" reservation
               JOIN "SalesOrderItem" item ON item.id=reservation."salesOrderItemId"
               JOIN "ProductVariant" variant ON variant.id=item."productVariantId"
               JOIN "Product" sale_product ON sale_product.id=variant."productId"
               JOIN "Product" stock_product
                 ON stock_product.id=COALESCE(sale_product."baseCoffeeProductId",sale_product.id)
               JOIN "ProductLine" stock_line ON stock_line.id=stock_product."productLineId"
              WHERE reservation."companyId"=$1
                AND reservation."salesOrderId"=$2
                AND reservation.status IN ('PENDING','PARTIAL','RESERVED')
              ORDER BY reservation.id
              FOR UPDATE OF reservation`,
          companyId,
          id,
        );
        for (const reservation of bulkReservations) {
          const requestedKg = Number(reservation.requestedKg);
          const reservedKg = Number(reservation.reservedKg);
          if (reservedKg + 0.0005 < requestedKg) {
            const missingKg = Math.max(0, requestedKg - reservedKg);
            throw new BadRequestException(
              `Café torrado a granel insuficiente na linha ${reservation.stockLineName}: necessário ${requestedKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg, reservado ${reservedKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg, faltante ${missingKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg.`,
            );
          }
        }
        const bulkByItem = new Map(
          bulkReservations.map((reservation) => [
            reservation.salesOrderItemId,
            reservation,
          ]),
        );
        const requestedBalances = [];
        for (const item of order.items) {
          if (
            item.productVariant?.product?.productLine?.code === "GREEN_COFFEE"
          )
            continue;
          const warehouseId = warehouseByVariant?.[item.productVariantId];
          const bulkReservation = bulkByItem.get(item.id);
          const finishedQuantity = Math.max(
            0,
            item.quantity - Number(bulkReservation?.packageQuantity ?? 0),
          );
          if (finishedQuantity <= 0) continue;
          const previousReservation = order.reservations.find(
            (reservation) => reservation.salesOrderItemId === item.id,
          );
          if (
            previousReservation?.status === InventoryReservationStatus.CONSUMED
          ) {
            throw new BadRequestException(
              "Estoque já consumido não pode ser reservado novamente.",
            );
          }
          const balance = previousReservation
            ? await transaction.finishedProduct.findFirst({
                where: {
                  id: previousReservation.finishedProductId,
                  companyId,
                  ...(warehouseId ? { warehouseId } : {}),
                },
              })
            : await transaction.finishedProduct.findFirst({
                where: {
                  companyId,
                  productVariantId: item.productVariantId,
                  ...(warehouseId ? { warehouseId } : {}),
                },
              });
          if (!balance) throw this.insufficient(item, 0);
          requestedBalances.push({
            item,
            balance,
            previousReservation,
            reserveQuantity: finishedQuantity,
          });
        }
        requestedBalances.sort((a, b) =>
          a.balance.id.localeCompare(b.balance.id),
        );
        for (const entry of requestedBalances) {
          await transaction.$queryRaw`SELECT id FROM "FinishedProduct" WHERE id = ${entry.balance.id} FOR UPDATE`;
          const current = await transaction.finishedProduct.findUniqueOrThrow({
            where: { id: entry.balance.id },
          });
          const available = current.quantityOnHand - current.reservedQuantity;
          if (entry.reserveQuantity > available)
            throw this.insufficient(entry.item, available);
          reserveSalesStock(
            salesInventoryBalance(
              current.quantityOnHand,
              current.reservedQuantity,
            ),
            entry.reserveQuantity,
          );
          await transaction.finishedProduct.update({
            where: { id: current.id },
            data: { reservedQuantity: { increment: entry.reserveQuantity } },
          });
          if (entry.previousReservation) {
            await transaction.inventoryReservation.update({
              where: { id: entry.previousReservation.id },
              data: {
                productVariantId: entry.item.productVariantId,
                finishedProductId: current.id,
                warehouseId: current.warehouseId,
                quantity: entry.reserveQuantity,
                status: InventoryReservationStatus.ACTIVE,
                releasedAt: null,
              },
            });
          } else {
            await transaction.inventoryReservation.create({
              data: {
                companyId: order.companyId,
                salesOrderId: order.id,
                salesOrderItemId: entry.item.id,
                productVariantId: entry.item.productVariantId,
                finishedProductId: current.id,
                warehouseId: current.warehouseId,
                quantity: entry.reserveQuantity,
                idempotencyKey: `SALES_RESERVATION:${entry.item.id}`,
              },
            });
          }
        }
        const nextStatus = bulkReservations.length
          ? SalesOrderStatus.IN_PRODUCTION
          : SalesOrderStatus.RESERVED;
        await transaction.salesOrder.update({
          where: { id },
          data: { status: nextStatus },
        });
        return {
          orderId: id,
          idempotent: false,
          reservations: await transaction.inventoryReservation.findMany({
            where: { salesOrderId: id },
          }),
          greenCoffeeReservations: allocatedGreenReservations,
          bulkReservations: bulkReservations.map((reservation) => ({
            id: reservation.id,
            salesOrderItemId: reservation.salesOrderItemId,
            packageQuantity: Number(reservation.packageQuantity),
            requestedKg: Number(reservation.requestedKg),
            reservedKg: Number(reservation.reservedKg),
            status: reservation.status,
            line: reservation.stockLineName,
            product: reservation.stockProductName,
          })),
          status: nextStatus,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async cancel(companyId: string, id: string) {
    return this.database.$transaction(
      async (transaction) => {
        const locked = await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT id
            FROM "SalesOrder"
           WHERE id=${id} AND "companyId"=${companyId}
           FOR UPDATE
        `;
        if (!locked[0]) throw new NotFoundException("Pedido não encontrado.");

        const order = await transaction.salesOrder.findFirst({
          where: { id, companyId },
          include: {
            reservations: true,
            greenCoffeeSalesReservations: true,
          },
        });
        if (!order) throw new NotFoundException("Pedido não encontrado.");
        const activeReservations = order.reservations.filter(
          (reservation) =>
            reservation.status === InventoryReservationStatus.ACTIVE,
        );
        const activeGreenReservations = (
          order.greenCoffeeSalesReservations ?? []
        ).filter(
          (reservation) =>
            reservation.status === InventoryReservationStatus.ACTIVE,
        );
        if (
          order.status === SalesOrderStatus.CANCELLED &&
          activeReservations.length === 0 &&
          activeGreenReservations.length === 0
        )
          return { orderId: id, idempotent: true };
        if (
          order.status === SalesOrderStatus.SHIPPED ||
          order.status === SalesOrderStatus.DELIVERED
        )
          throw new BadRequestException(
            "Pedido expedido não pode ser cancelado por este fluxo.",
          );
        const receivable = await transaction.accountsReceivable.findUnique({
          where: { salesOrderId: order.id },
          select: { status: true, openAmount: true },
        });
        if (
          receivable?.status === "PAID" ||
          (receivable && Number(receivable.openAmount) <= 0)
        ) {
          throw new BadRequestException(
            "Pedido com pagamento confirmado não pode ser cancelado sem estorno financeiro.",
          );
        }
        for (const reservation of activeReservations.sort((a, b) =>
          a.finishedProductId.localeCompare(b.finishedProductId),
        )) {
          await transaction.$queryRaw`SELECT id FROM "FinishedProduct" WHERE id = ${reservation.finishedProductId} FOR UPDATE`;
          const balance = await transaction.finishedProduct.findUniqueOrThrow({
            where: { id: reservation.finishedProductId },
          });
          releaseSalesStock(
            salesInventoryBalance(
              balance.quantityOnHand,
              balance.reservedQuantity,
            ),
            reservation.quantity,
          );
          await transaction.finishedProduct.update({
            where: { id: balance.id },
            data: { reservedQuantity: { decrement: reservation.quantity } },
          });
          await transaction.inventoryReservation.update({
            where: { id: reservation.id },
            data: {
              status: InventoryReservationStatus.RELEASED,
              releasedAt: new Date(),
            },
          });
        }
        for (const reservation of activeGreenReservations.sort((a, b) =>
          a.coffeeLotId.localeCompare(b.coffeeLotId),
        )) {
          await transaction.$queryRaw`SELECT id FROM "CoffeeLot" WHERE id = ${reservation.coffeeLotId} FOR UPDATE`;
          await transaction.coffeeLot.update({
            where: { id: reservation.coffeeLotId },
            data: {
              currentWeightKg: { increment: reservation.quantityKg },
              reservedWeightKg: { decrement: reservation.quantityKg },
            },
          });
          await transaction.greenCoffeeSalesReservation.update({
            where: { id: reservation.id },
            data: {
              status: InventoryReservationStatus.RELEASED,
              releasedAt: new Date(),
            },
          });
        }
        await this.releaseRoastedWipForOrder(transaction, companyId, id);
        await transaction.salesOrder.update({
          where: { id },
          data: { status: SalesOrderStatus.CANCELLED },
        });
        await cancelOpenSalesCommission(
          transaction,
          id,
          "Pedido cancelado antes da quitação do cliente.",
        );
        return { orderId: id, idempotent: false };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async ship(
    companyId: string,
    id: string,
    options: {
      allowMissingCarrierLabel?: boolean;
      skipCustomerNotification?: boolean;
      skipCarrierPosting?: boolean;
      unpaidReleaseAuthorizedBy?: {
        actorId: string;
        name: string;
        role: string;
      };
    } = {},
  ) {
    let carrierHandover = false;
    const result = await this.database.$transaction(
      async (transaction) => {
        const order = await transaction.salesOrder.findFirst({
          where: { id, companyId },
          include: {
            reservations: {
              include: { productVariant: true, salesOrderItem: true },
            },
            greenCoffeeSalesReservations: {
              include: { productVariant: true, salesOrderItem: true },
            },
            finishedGoodsMovements: true,
          },
        });
        if (!order) throw new NotFoundException("Pedido não encontrado.");
        carrierHandover = order.shippingProvider === "MELHOR_ENVIO";
        const hasActiveReservations =
          order.reservations.some(
            (reservation) =>
              reservation.status === InventoryReservationStatus.ACTIVE,
          ) ||
          (order.greenCoffeeSalesReservations ?? []).some(
            (reservation) =>
              reservation.status === InventoryReservationStatus.ACTIVE,
          );
        const consumedGreenReservations = (
          order.greenCoffeeSalesReservations ?? []
        ).filter(
          (reservation) =>
            reservation.status === InventoryReservationStatus.CONSUMED,
        );
        if (
          order.status === SalesOrderStatus.SHIPPED &&
          (order.finishedGoodsMovements.length ||
            consumedGreenReservations.length)
        )
          return {
            orderId: id,
            idempotent: true,
            movements: order.finishedGoodsMovements,
            greenCoffeeReservations: consumedGreenReservations,
          };
        if (
          !hasActiveReservations &&
          (order.finishedGoodsMovements.length ||
            consumedGreenReservations.length) &&
          (
            [
              SalesOrderStatus.READY_TO_SHIP,
              SalesOrderStatus.INVOICED,
              SalesOrderStatus.SHIPPED,
            ] as SalesOrderStatus[]
          ).includes(order.status)
        ) {
          if (order.status !== SalesOrderStatus.SHIPPED) {
            await transaction.salesOrder.update({
              where: { id },
              data: { status: SalesOrderStatus.SHIPPED },
            });
          }
          return {
            orderId: id,
            idempotent: true,
            movements: order.finishedGoodsMovements,
            greenCoffeeReservations: consumedGreenReservations,
          };
        }
        const shippableStatuses: SalesOrderStatus[] = [
          SalesOrderStatus.CONFIRMED,
          SalesOrderStatus.RESERVED,
          SalesOrderStatus.PICKING,
          SalesOrderStatus.READY_TO_SHIP,
          SalesOrderStatus.INVOICED,
        ];
        if (!shippableStatuses.includes(order.status))
          throw new BadRequestException(
            "Somente pedidos reservados e prontos para expedição podem ser expedidos.",
          );
        const fiscalDocuments = await transaction.$queryRawUnsafe<any[]>(
          `SELECT status FROM "FiscalDocument"
            WHERE "salesOrderId"=$1 AND direction='OUTBOUND'
            ORDER BY "createdAt" DESC LIMIT 1`,
          order.id,
        );
        if (String(fiscalDocuments[0]?.status) !== "AUTHORIZED") {
          throw new BadRequestException(
            "A NF-e vigente precisa estar autorizada pela SEFAZ antes da expedição.",
          );
        }
        const normalizedTerms = String(order.paymentTermsSnapshot ?? "")
          .trim()
          .toLowerCase();
        const cashSale =
          order.paymentType === "CASH" ||
          (order.paymentType === "LEGACY" &&
            (!normalizedTerms ||
              normalizedTerms === "à vista" ||
              normalizedTerms === "a vista" ||
              normalizedTerms === "pix"));
        if (cashSale) {
          const paymentRows = await transaction.$queryRawUnsafe<
            Array<{ paid: boolean }>
          >(
            `SELECT (
                EXISTS (
                  SELECT 1 FROM "SalesOrderPaymentAttempt" attempt
                   WHERE attempt."salesOrderId"=$1 AND attempt.status='PAID'
                ) OR EXISTS (
                  SELECT 1 FROM "AccountsReceivable" receivable
                   WHERE receivable."salesOrderId"=$1 AND receivable.status='PAID'
                )
              ) AS paid`,
            order.id,
          );
          if (!paymentRows[0]?.paid) {
            const authorizedBy = options.unpaidReleaseAuthorizedBy;
            if (
              !authorizedBy?.actorId ||
              !authorizedBy.name ||
              !["ADMIN", "EXECUTIVE"].includes(authorizedBy.role)
            ) {
              throw new BadRequestException(
                "Venda à vista com pagamento pendente exige autorização administrativa de expedição.",
              );
            }
            // Audit is committed atomically with the shipment and inventory movements.
            // Financial status and AccountsReceivable are intentionally untouched.
            await transaction.$executeRawUnsafe(
              `INSERT INTO "SalesOrderCustomerEvent"
                (id,"companyId","salesOrderId","eventType",title,detail,source,public,metadata,"idempotencyKey","occurredAt","createdAt")
               VALUES ($1,$2,$3,'UNPAID_SHIPMENT_AUTHORIZED',
                       'Expedição autorizada com pagamento pendente',
                       'A Bispo autorizou a expedição sem baixa financeira. A cobrança continua em aberto.',
                       'ADMIN',FALSE,$4::jsonb,$5,NOW(),NOW())
               ON CONFLICT ("idempotencyKey") DO NOTHING`,
              randomUUID(),
              order.companyId,
              order.id,
              JSON.stringify({
                authorizedByUserId: authorizedBy.actorId,
                authorizedByName: authorizedBy.name,
                authorizedByRole: authorizedBy.role,
                paymentPendingAtAuthorization: true,
              }),
              `sales-order:unpaid-shipment-authorized:${id}`,
            );
          }
        }
        if (
          order.shippingProvider === "MELHOR_ENVIO" &&
          !options.allowMissingCarrierLabel
        ) {
          const shipments = await transaction.$queryRawUnsafe<any[]>(
            `SELECT status,"labelUrl" FROM "Shipment" WHERE "salesOrderId"=$1 ORDER BY "createdAt" DESC LIMIT 1`,
            order.id,
          );
          const shipment = shipments[0];
          if (
            !shipment?.labelUrl ||
            ![
              "LABEL_READY",
              "POSTED",
              "IN_TRANSIT",
              "OUT_FOR_DELIVERY",
              "DELIVERED",
            ].includes(String(shipment.status))
          ) {
            throw new BadRequestException(
              "A etiqueta do Melhor Envio precisa estar pronta antes de expedir o pedido.",
            );
          }
        }
        const active = order.reservations
          .filter((item) => item.status === InventoryReservationStatus.ACTIVE)
          .sort((a, b) =>
            a.finishedProductId.localeCompare(b.finishedProductId),
          );
        const activeGreen = (order.greenCoffeeSalesReservations ?? [])
          .filter((item) => item.status === InventoryReservationStatus.ACTIVE)
          .sort((a, b) => a.coffeeLotId.localeCompare(b.coffeeLotId));
        if (!active.length && !activeGreen.length)
          throw new BadRequestException("Pedido não possui reservas ativas.");
        if (order.status !== SalesOrderStatus.INVOICED) {
          await transaction.salesOrder.update({
            where: { id },
            data: {
              status: SalesOrderStatus.INVOICED,
              invoicedAt: order.invoicedAt ?? new Date(),
            },
          });
        }
        const movementIds: string[] = [];
        for (const reservation of active) {
          await transaction.$queryRaw`SELECT id FROM "FinishedProduct" WHERE id = ${reservation.finishedProductId} FOR UPDATE`;
          const balance = await transaction.finishedProduct.findUniqueOrThrow({
            where: { id: reservation.finishedProductId },
          });
          shipSalesStock(
            salesInventoryBalance(
              balance.quantityOnHand,
              balance.reservedQuantity,
            ),
            reservation.quantity,
          );
          await transaction.finishedProduct.update({
            where: { id: balance.id },
            data: {
              quantityOnHand: { decrement: reservation.quantity },
              reservedQuantity: { decrement: reservation.quantity },
            },
          });
          const movement = await transaction.finishedGoodsMovement.create({
            data: {
              companyId: order.companyId,
              salesOrderId: order.id,
              salesOrderItemId: reservation.salesOrderItemId,
              reservationId: reservation.id,
              productVariantId: reservation.productVariantId,
              finishedProductId: reservation.finishedProductId,
              warehouseId: reservation.warehouseId,
              type: FinishedGoodsMovementType.SALE_OUT,
              packageQuantity: reservation.quantity,
              unit: reservation.productVariant.salesUnit,
              totalWeightKg:
                (reservation.quantity *
                  reservation.productVariant.netWeightGrams) /
                1000,
              sourceType: "SALES_ORDER",
              sourceId: order.id,
              idempotencyKey: `SALE_OUT:${reservation.salesOrderItemId}`,
              reason: `Expedição do pedido ${order.code}`,
            },
          });
          movementIds.push(movement.id);
          await transaction.inventoryReservation.update({
            where: { id: reservation.id },
            data: {
              status: InventoryReservationStatus.CONSUMED,
              consumedAt: new Date(),
            },
          });
        }
        const greenReservationIds: string[] = [];
        for (const reservation of activeGreen) {
          await transaction.$queryRaw`SELECT id FROM "CoffeeLot" WHERE id = ${reservation.coffeeLotId} FOR UPDATE`;
          const lot = await transaction.coffeeLot.findUniqueOrThrow({
            where: { id: reservation.coffeeLotId },
          });
          if (
            Number(lot.reservedWeightKg) + 0.0005 <
            Number(reservation.quantityKg)
          )
            throw new BadRequestException(
              `O lote verde ${lot.code} não possui a quantidade reservada necessária para expedição.`,
            );
          await transaction.coffeeLot.update({
            where: { id: lot.id },
            data: { reservedWeightKg: { decrement: reservation.quantityKg } },
          });
          await transaction.industrialEvent.create({
            data: {
              companyId: order.companyId,
              coffeeLotId: lot.id,
              warehouseId: reservation.warehouseId,
              type: "ADJUSTMENT",
              quantityKg: -Number(reservation.quantityKg),
              metadata: {
                movementType: "green-coffee-export-sale",
                salesOrderId: order.id,
                salesOrderItemId: reservation.salesOrderItemId,
                productVariantId: reservation.productVariantId,
                sku: reservation.salesOrderItem.sku,
              },
            },
          });
          await transaction.greenCoffeeSalesReservation.update({
            where: { id: reservation.id },
            data: {
              status: InventoryReservationStatus.CONSUMED,
              consumedAt: new Date(),
            },
          });
          greenReservationIds.push(reservation.id);
        }
        if (carrierHandover) {
          // Entrega em mãos: a etiqueta não foi para a transportadora, não marca como postada.
          if (!options.skipCarrierPosting) await transaction.$executeRawUnsafe(
            `UPDATE "Shipment" SET status=CASE WHEN status IN ('PENDING','CARTED','PURCHASED','LABEL_READY') THEN 'POSTED' ELSE status END,
              "postedAt"=COALESCE("postedAt",NOW()),
              metadata=COALESCE(metadata,'{}'::jsonb) || jsonb_build_object('carrierHandoverConfirmedAt',NOW()),"updatedAt"=NOW()
             WHERE id=(SELECT id FROM "Shipment" WHERE "companyId"=$1 AND "salesOrderId"=$2
               AND provider='MELHOR_ENVIO' AND status NOT IN ('CANCELLED','DELIVERED')
               ORDER BY "createdAt" DESC LIMIT 1)`,
            companyId,
            id,
          );
          await transaction.$executeRawUnsafe(
            `UPDATE "StorefrontOrder" SET status='SHIPPED',"updatedAt"=NOW()
              WHERE "companyId"=$1 AND id IN (SELECT "storefrontOrderId" FROM "Shipment"
                WHERE "companyId"=$1 AND "salesOrderId"=$2) AND status='INVOICED'`,
            companyId,
            id,
          );
        }
        await transaction.salesOrder.update({
          where: { id },
          data: { status: SalesOrderStatus.SHIPPED },
        });
        return {
          orderId: id,
          idempotent: false,
          movementIds,
          greenReservationIds,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    if (!options.skipCustomerNotification) {
      await this.customerLifecycle.record(
        id,
        carrierHandover ? "CARRIER_HANDOVER" : "SHIPPED",
        carrierHandover ? "Entregue à transportadora" : "Pedido a caminho",
        carrierHandover
          ? "A Bispo entregou o pedido à transportadora. Acompanhe o rastreamento até a entrega ao destinatário."
          : "Seu pedido foi expedido pela Bispo Coffees e está a caminho.",
        "BBOS",
        `sales-order:shipped:${id}`,
      );
    }
    return result;
  }

  async advanceSignaOperation(
    companyId: string,
    id: string,
    action: SignaAction,
    actor: { id: string; name: string },
  ) {
    if (action === "CONFIRM_PACKED") {
      const result = await this.automaticallyPackageReadyOrder(
        companyId,
        id,
        actor,
      );
      if (!result.advanced)
        throw new BadRequestException(
          `Embalagem não confirmada: estoque, lotes ou reservas ainda pendentes (${result.reason}).`,
        );
      return { ok: true, signaOperationalStage: "PACKED" };
    }
    return this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "SalesOrder" WHERE id=${id} AND "companyId"=${companyId} FOR UPDATE`;
      const order = await tx.salesOrder.findFirst({
        where: { id, companyId },
        include: {
          customer: true,
          createdByStorefrontPartner: true,
          items: {
            include: {
              productVariant: {
                include: { product: { include: { productLine: true } } },
              },
              greenCoffeeSalesReservations: {
                where: { status: InventoryReservationStatus.ACTIVE },
              },
            },
          },
        },
      });
      if (!order) throw new NotFoundException("Pedido não encontrado.");
      if (
        order.orderType === "SAMPLE" ||
        !isSignaPackagingOrder(
          order.customer.name,
          order.createdByStorefrontPartner,
        )
      )
        throw new BadRequestException(
          "Este fluxo é exclusivo dos pedidos Signa.",
        );
      let next;
      try {
        next = nextSignaStage(
          order.status,
          order.signaOperationalStage,
          action,
        );
      } catch (error) {
        throw new BadRequestException((error as Error).message);
      }
      if (action === "RELEASE_INVOICE") {
        const fiscalError = customerFiscalReadinessMessage(order.customer);
        if (fiscalError) throw new BadRequestException(fiscalError);
        const reservations = await tx.inventoryReservation.findMany({
          where: {
            companyId,
            salesOrderId: id,
            status: InventoryReservationStatus.ACTIVE,
          },
        });
        if (
          order.items.some((item) =>
            item.productVariant?.product?.productLine?.code === "GREEN_COFFEE"
              ? !this.greenCoffeeReservationComplete(
                  item,
                  item.greenCoffeeSalesReservations,
                )
              : reservations
                  .filter((r) => r.salesOrderItemId === item.id)
                  .reduce((s, r) => s + r.quantity, 0) < item.quantity,
          )
        )
          throw new BadRequestException(
            "Confira as quantidades embaladas e reservadas antes de liberar a NF-e.",
          );
      }
      const updated = await tx.salesOrder.update({
        where: { id },
        data: {
          status:
            action === "START_PRODUCTION"
              ? SalesOrderStatus.IN_PRODUCTION
              : SalesOrderStatus.READY_TO_SHIP,
          signaOperationalStage: next,
        },
      });
      await recordSignaStage(tx, order, next, actor);
      return { ok: true, status: updated.status, signaOperationalStage: next };
    });
  }

  async deliver(
    companyId: string,
    id: string,
    input: {
      method: "PICKUP" | "MANUAL_DELIVERY";
      actorName?: string | null;
      actorRole?: string | null;
      unpaidReleaseAuthorizedBy?: {
        actorId: string;
        name: string;
        role: string;
      };
    },
  ) {
    const current = await this.database.salesOrder.findFirst({
      where: { id, companyId },
      select: {
        id: true,
        status: true,
        shippingProvider: true,
        freightResponsibility: true,
      },
    });
    if (!current) throw new NotFoundException("Pedido não encontrado.");
    // Etiqueta comprada e ainda não postada não prende o pedido: ele pode ser
    // entregue em mãos, e a etiqueta fica marcada como não usada.
    let unusedCarrierLabel = false;
    if (
      current.shippingProvider === "MELHOR_ENVIO" &&
      current.freightResponsibility !== "PICKUP"
    ) {
      const tracked = await this.database.$queryRawUnsafe<
        Array<{
          id: string;
          status?: string | null;
          postedAt?: Date | null;
          carrierPostedAt?: string | null;
        }>
      >(
        `SELECT id,status,"postedAt",metadata->>'posted_at' AS "carrierPostedAt"
           FROM "Shipment" WHERE "companyId"=$1 AND "salesOrderId"=$2
          AND provider='MELHOR_ENVIO' AND status<>'CANCELLED'
          AND (NULLIF("labelUrl",'') IS NOT NULL OR NULLIF("trackingCode",'') IS NOT NULL)
          ORDER BY "createdAt" DESC`,
        companyId,
        id,
      );
      if (tracked.some((shipment) => shipmentWasPosted(shipment)))
        throw new BadRequestException(
          "Este pedido é acompanhado pela transportadora. Confirme a entrega à transportadora em Expedição; a entrega ao cliente será confirmada pelo rastreamento.",
        );
      unusedCarrierLabel =
        tracked.length > 0 && current.status !== SalesOrderStatus.DELIVERED;
    }
    if (current.status === SalesOrderStatus.CANCELLED) {
      throw new BadRequestException(
        "Pedido cancelado não pode ser concluído como entregue.",
      );
    }
    const deliveredAt = new Date();
    const actorName = String(input.actorName ?? "Operador BBOS").trim();
    const reconcileShipment = async () => {
      if (typeof (this.database as any).$executeRawUnsafe !== "function")
        return;
      await this.database.$executeRawUnsafe(
        `UPDATE "Shipment"
            SET status='DELIVERED',
                "deliveredAt"=COALESCE("deliveredAt",$3),
                metadata=COALESCE(metadata,'{}'::jsonb) || $4::jsonb,
                "updatedAt"=NOW()
          WHERE id=(
            SELECT id FROM "Shipment"
             WHERE "companyId"=$1 AND "salesOrderId"=$2
             ORDER BY "updatedAt" DESC
             LIMIT 1
          )`,
        companyId,
        id,
        deliveredAt,
        JSON.stringify({
          manualDeliveryConfirmedAt: deliveredAt.toISOString(),
          manualDeliveryConfirmedBy: actorName,
          manualDeliveryMethod: input.method,
          ...(unusedCarrierLabel
            ? { carrierLabelUnused: true, carrierLabelUnusedAt: deliveredAt.toISOString() }
            : {}),
        }),
      );
    };
    const recordReconciliation = async () =>
      this.customerLifecycle.record(
        id,
        "DELIVERED",
        "Entrega confirmada no BBOS",
        `A entrega física foi confirmada por ${actorName}; eventuais ocorrências anteriores da transportadora permanecem apenas no histórico.`,
        "BBOS",
        `sales-order:delivery-reconciled:${id}`,
        {
          completionMethod: input.method,
          actorName,
          actorRole: input.actorRole ?? null,
          deliveredAt: deliveredAt.toISOString(),
          reconciled: true,
        },
      );

    if (current.status === SalesOrderStatus.DELIVERED) {
      await reconcileShipment();
      await recordReconciliation();
      return {
        orderId: id,
        idempotent: true,
        status: "DELIVERED",
        deliveredAt,
        shipmentReconciled: true,
      };
    }

    if (current.status !== SalesOrderStatus.SHIPPED) {
      try {
        await this.ship(companyId, id, {
          allowMissingCarrierLabel: true,
          skipCustomerNotification: true,
          // Entrega em mãos não passa pela transportadora: a etiqueta não vira "postada".
          skipCarrierPosting: true,
          ...(input.unpaidReleaseAuthorizedBy
            ? { unpaidReleaseAuthorizedBy: input.unpaidReleaseAuthorizedBy }
            : {}),
        });
      } catch (error) {
        if (isFinishedGoodsLotCoverageError(error)) {
          throw new BadRequestException(
            "O estoque total existe, mas os lotes rastreáveis não cobrem toda a retirada. Revise os lotes do produto e tente novamente.",
          );
        }
        throw error;
      }
    }

    await this.database.salesOrder.update({
      where: { id },
      data: {
        status: SalesOrderStatus.DELIVERED,
        deliveredAt,
      },
    });
    await reconcileShipment();

    const pickup = input.method === "PICKUP";
    await this.customerLifecycle.record(
      id,
      "DELIVERED",
      pickup ? "Pedido retirado" : "Pedido entregue",
      pickup
        ? `A retirada foi confirmada no BBOS por ${actorName}.`
        : `A entrega foi confirmada manualmente no BBOS por ${actorName}.`,
      "BBOS",
      `sales-order:delivered:${id}`,
      {
        completionMethod: input.method,
        actorName,
        actorRole: input.actorRole ?? null,
        deliveredAt: deliveredAt.toISOString(),
      },
    );

    return {
      orderId: id,
      idempotent: false,
      status: "DELIVERED",
      deliveredAt,
      shipmentReconciled: true,
      carrierLabelUnused: unusedCarrierLabel,
    };
  }

  async transition(
    companyId: string,
    id: string,
    target: "PICKING" | "READY_TO_SHIP" | "INVOICED",
  ) {
    const allowed: Record<string, SalesOrderStatus[]> = {
      PICKING: [SalesOrderStatus.RESERVED],
      READY_TO_SHIP: [SalesOrderStatus.PICKING],
      INVOICED: [SalesOrderStatus.READY_TO_SHIP],
    };
    const status = SalesOrderStatus[target];
    const result = await this.database.$transaction(async (transaction) => {
      const order = await transaction.salesOrder.findFirst({
        where: { id, companyId },
        select: {
          id: true,
          status: true,
          companyId: true,
          customerId: true,
          totalAmount: true,
          orderNumber: true,
          code: true,
          brokerId: true,
          brokerCommissionPercent: true,
          brokerCommissionMode: true,
          brokerCommissionPerPackage: true,
          brokerCommissionAmount: true,
          orderType: true,
          signaOperationalStage: true,
        },
      });
      if (!order) throw new NotFoundException("Pedido não encontrado.");
      if (order.signaOperationalStage && target !== "INVOICED")
        throw new BadRequestException(
          "Use os botões de produção, embalagem e liberação fiscal do pedido Signa.",
        );
      if (order.status === status)
        return { orderId: id, idempotent: true, status };
      if (!allowed[target]!.includes(order.status))
        throw new BadRequestException(
          `Transição inválida: ${order.status} → ${target}.`,
        );
      await transaction.salesOrder.update({
        where: { id },
        data: {
          status,
          ...(target === "INVOICED" ? { invoicedAt: new Date() } : {}),
        },
      });
      if (target === "INVOICED" && order.orderType !== "SAMPLE") {
        const invoice = await transaction.accountsReceivable.findUnique({
          where: { salesOrderId: id },
        });
        if (!invoice) {
          const issueDate = new Date();
          const dueDate = new Date(issueDate);
          dueDate.setDate(dueDate.getDate() + 30);
          await transaction.accountsReceivable.create({
            data: {
              companyId: order.companyId,
              customerId: await receivableCustomerId(transaction, id, order.customerId),
              salesOrderId: id,
              issueDate,
              dueDate,
              amount: order.totalAmount,
              openAmount: order.totalAmount,
              status: "OPEN",
            },
          });
        }
      }
      return { orderId: id, idempotent: false, status };
    });
    if (target === "PICKING") {
      await this.customerLifecycle.record(
        id,
        "PREPARING",
        "Pedido em preparação",
        "Seu café entrou na fila de separação e preparação da Bispo Coffees.",
        "BBOS",
        `sales-order:preparing:${id}`,
      );
    }
    return result;
  }

  async confirmPicking(
    companyId: string,
    id: string,
    pickedByItem: Record<string, number>,
  ) {
    return this.database.$transaction(async (transaction) => {
      const order = await transaction.salesOrder.findFirst({
        where: { id, companyId },
        include: { items: { include: { reservations: true } } },
      });
      if (!order) throw new NotFoundException("Pedido não encontrado.");
      if (order.signaOperationalStage)
        throw new BadRequestException(
          "Use Liberar para emissão da NF-e no fluxo do pedido Signa.",
        );
      if (order.status === SalesOrderStatus.READY_TO_SHIP)
        return { orderId: id, idempotent: true, status: order.status };
      if (order.status !== SalesOrderStatus.PICKING)
        throw new BadRequestException("O pedido precisa estar em separação.");
      for (const item of order.items) {
        const reservation = item.reservations.find(
          (entry) => entry.status === InventoryReservationStatus.ACTIVE,
        );
        const reserved = reservation?.quantity ?? 0;
        const picked = pickedByItem[item.id] ?? -1;
        if (
          !Number.isSafeInteger(picked) ||
          picked < 0 ||
          picked !== reserved
        ) {
          throw new BadRequestException({
            code: "PICKING_DIVERGENCE",
            itemId: item.id,
            reserved,
            picked: picked < 0 ? null : picked,
            message:
              "A quantidade separada deve ser exatamente igual à reservada.",
          });
        }
        await transaction.salesOrderItem.update({
          where: { id: item.id },
          data: { pickedQuantity: picked, pickedAt: new Date() },
        });
      }
      await transaction.salesOrder.update({
        where: { id },
        data: { status: SalesOrderStatus.READY_TO_SHIP },
      });
      return {
        orderId: id,
        idempotent: false,
        status: SalesOrderStatus.READY_TO_SHIP,
      };
    });
  }

  private insufficient(
    item: { sku: string; productName: string; quantity: number },
    available: number,
  ) {
    const missing = Math.max(0, item.quantity - available);
    return new BadRequestException({
      message: `Estoque insuficiente para ${item.productName} (${item.sku}): solicitado ${item.quantity}, disponível ${available}, faltante ${missing}.`,
      code: "INSUFFICIENT_STOCK",
      product: item.productName,
      sku: item.sku,
      requested: item.quantity,
      available,
      missing,
    });
  }

  private readonly orderInclude = {
    customer: true,
    createdByStorefrontPartner: {
      select: {
        id: true,
        name: true,
        tradeName: true,
        portalAccessLevel: true,
      },
    },
    broker: true,
    salesChannel: true,
    finishedProduct: true,
    items: {
      include: {
        productVariant: {
          include: { product: { include: { productLine: true } } },
        },
        reservations: true,
      },
    },
    reservations: true,
    finishedGoodsMovements: true,
  } satisfies Prisma.SalesOrderInclude;
}
