import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import { prisma } from "@bbos/database";
import { AuthService } from "./auth.service";
import {
  groupRoastedStockByLine,
  type RoastedStockRow,
} from "./roasted-stock-by-line";
import {
  buildRoastedLots,
  type RoastedLotRow,
  type RoastedMovementRow,
  type RoastedReservationRow,
} from "./roasted-lots";

@Controller("operations-flow")
export class OperationsFlowController {
  private readonly db = prisma;
  constructor(private readonly auth: AuthService) {}

  private async actor(request: any) {
    const actor = await this.auth.resolve(this.auth.readToken(request));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  @Get("summary")
  async summary(@Req() request: any) {
    const actor = await this.actor(request);
    const wip = await this.db
      .$queryRawUnsafe<any[]>(
        'SELECT COALESCE(SUM("availableKg"),0)::float AS "physicalKg", COALESCE(SUM("reservedKg"),0)::float AS "reservedKg", COALESCE(SUM(GREATEST("availableKg"-"reservedKg",0)),0)::float AS "availableKg", COUNT(*) FILTER (WHERE "availableKg">0)::int AS lots FROM "RoastedWipLot" WHERE "companyId"=$1',
        actor.companyId,
      )
      .catch(() => [{ physicalKg: 0, reservedKg: 0, availableKg: 0, lots: 0 }]);
    const finished = await this.db
      .$queryRawUnsafe<any[]>(
        'SELECT COALESCE(SUM("quantityOnHand"),0)::int AS units, COUNT(*) FILTER (WHERE "quantityOnHand">0)::int AS lots, COUNT(*) FILTER (WHERE "quantityOnHand">0 AND "expiresAt" IS NULL)::int AS "missingExpiry" FROM "FinishedGoodsLot" WHERE "companyId"=$1',
        actor.companyId,
      )
      .catch(() => [{ units: 0, lots: 0, missingExpiry: 0 }]);
    const packaging = await this.db
      .$queryRawUnsafe<any[]>(
        'SELECT COUNT(*) FILTER (WHERE m.tracked AND (b."onHand"-b.reserved)<=m."minimumStock")::int AS alerts FROM "PackagingMaterial" m LEFT JOIN "PackagingInventoryBalance" b ON b."materialId"=m.id WHERE m."companyId"=$1 AND m.active=true',
        actor.companyId,
      )
      .catch(() => [{ alerts: 0 }]);
    return { wip: wip[0], finishedGoods: finished[0], packaging: packaging[0] };
  }

  @Get("wip")
  async wip(@Req() request: any) {
    const actor = await this.actor(request);
    return this.db.$queryRawUnsafe<any[]>(
      'SELECT w.*, GREATEST(w."availableKg"-w."reservedKg",0)::float AS "allocatableKg", po.code AS "productionOrderCode", po."productName", po.sku, pb.code AS "batchCode" FROM "RoastedWipLot" w JOIN "ProductionOrder" po ON po.id=w."productionOrderId" JOIN "ProductionBatch" pb ON pb.id=w."productionBatchId" WHERE w."companyId"=$1 ORDER BY w."producedAt" DESC',
      actor.companyId,
    );
  }

  /** Café torrado a granel por torra: entrou, usado em pedidos, reservado (para quem) e livre. */
  @Get("roasted-lots")
  async roastedLots(@Req() request: any) {
    const actor = await this.actor(request);
    // Torras com saldo e as dos últimos 60 dias (para ver para onde o café foi).
    const lots = await this.db.$queryRawUnsafe<RoastedLotRow[]>(
      `WITH scope AS (
         SELECT DISTINCT w."productionOrderId" AS id
           FROM "RoastedWipLot" w
          WHERE w."companyId"=$1
            AND (w."availableKg">0.0005 OR w."producedAt">=NOW()-INTERVAL '60 days')
       )
       SELECT po.id AS "opId",po.code AS "opCode",p.name AS "coffeeName",po."roastPurpose"::text AS purpose,
              pl.name AS "lineName",pl.code::text AS "lineCode",pl."sortOrder" AS "lineSortOrder",
              to_char(w."producedAt" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "producedAt",
              w."producedKg"::float AS "producedKg",w."availableKg"::float AS "availableKg",w."reservedKg"::float AS "reservedKg"
         FROM "RoastedWipLot" w
         JOIN scope ON scope.id=w."productionOrderId"
         JOIN "ProductionOrder" po ON po.id=w."productionOrderId"
         JOIN "ProductVariant" pv ON pv.id=COALESCE(w."productVariantId",po."productVariantId")
         JOIN "Product" p ON p.id=pv."productId"
         JOIN "ProductLine" pl ON pl.id=p."productLineId"
        WHERE w."companyId"=$1`,
      actor.companyId,
    );
    const ids = [...new Set(lots.map((row) => row.opId))];
    if (!ids.length) return buildRoastedLots([], [], []);
    const [reservations, movements] = await Promise.all([
      this.db.$queryRawUnsafe<RoastedReservationRow[]>(
        `SELECT w."productionOrderId" AS "opId",so.id AS "orderId",so.code AS "orderCode",c.name AS "customerName",
                SUM(GREATEST(a."quantityKg"-a."consumedKg",0))::float AS kg
           FROM "RoastedWipReservationAllocation" a
           JOIN "RoastedWipReservation" r ON r.id=a."reservationId"
           JOIN "RoastedWipLot" w ON w.id=a."wipLotId"
           JOIN "SalesOrder" so ON so.id=r."salesOrderId"
           LEFT JOIN "Customer" c ON c.id=so."customerId"
          WHERE a."companyId"=$1 AND w."productionOrderId"=ANY($2::text[])
            AND r.status::text IN ('PENDING','PARTIAL','RESERVED')
          GROUP BY w."productionOrderId",so.id,so.code,c.name`,
        actor.companyId,
        ids,
      ),
      this.db.$queryRawUnsafe<RoastedMovementRow[]>(
        `SELECT w."productionOrderId" AS "opId",m.type::text AS type,m."quantityKg"::float AS kg,
                to_char(m."occurredAt" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "occurredAt",
                so.id AS "orderId",so.code AS "orderCode",m.reason
           FROM "RoastedWipMovement" m
           JOIN "RoastedWipLot" w ON w.id=m."wipLotId"
           LEFT JOIN "SalesOrderItem" soi ON soi.id=m.metadata->>'salesOrderItemId'
           LEFT JOIN "SalesOrder" so ON so.id=soi."salesOrderId"
          WHERE w."companyId"=$1 AND w."productionOrderId"=ANY($2::text[])`,
        actor.companyId,
        ids,
      ),
    ]);
    return buildRoastedLots(lots, reservations, movements);
  }

  @Get("roasted-stock-by-line")
  async roastedStockByLine(@Req() request: any) {
    const actor = await this.actor(request);
    const rows = await this.db
      .$queryRawUnsafe<RoastedStockRow[]>(
        `SELECT
          pl.code::text AS "lineCode",
          pl.name AS "lineName",
          pl."sortOrder" AS "lineSortOrder",
          p.id AS "productId",
          p.name || CASE po."roastPurpose"::text WHEN 'ESPRESSO' THEN ' · Espresso' WHEN 'FILTRO' THEN ' · Filtro' ELSE '' END AS "profileName",
          COALESCE(SUM(w."availableKg"), 0)::float AS "physicalKg",
          COALESCE(SUM(w."reservedKg"), 0)::float AS "reservedKg",
          COALESCE(SUM(GREATEST(w."availableKg" - w."reservedKg", 0)), 0)::float AS "availableKg",
          COUNT(*)::int AS "lotCount",
          MAX(w."producedAt") AS "lastRoastedAt"
        FROM "RoastedWipLot" w
        JOIN "ProductionOrder" po ON po.id = w."productionOrderId"
        JOIN "ProductVariant" pv ON pv.id = COALESCE(w."productVariantId", po."productVariantId")
        JOIN "Product" p ON p.id = pv."productId"
        JOIN "ProductLine" pl ON pl.id = p."productLineId"
        WHERE w."companyId" = $1
          AND w."availableKg" > 0.0005
          AND pl.code::text IN ('SUPERIOR', 'GOURMET', 'CLASSICOS', 'EPICOS', 'RAROS')
        GROUP BY pl.code, pl.name, pl."sortOrder", p.id, p.name, po."roastPurpose"
        ORDER BY pl."sortOrder", p.name, po."roastPurpose"`,
        actor.companyId,
      )
      .catch(() => []);

    return groupRoastedStockByLine(rows);
  }

  @Get("finished-lots")
  async finishedLots(@Req() request: any) {
    const actor = await this.actor(request);
    return this.db.$queryRawUnsafe<any[]>(
      'SELECT l.*, fp.name, fp.sku, fp."packageWeightG", wh.name AS warehouse, po.code AS "productionOrderCode" FROM "FinishedGoodsLot" l JOIN "FinishedProduct" fp ON fp.id=l."finishedProductId" JOIN "Warehouse" wh ON wh.id=l."warehouseId" LEFT JOIN "ProductionOrder" po ON po.id=l."productionOrderId" WHERE l."companyId"=$1 ORDER BY l."manufacturedAt" DESC',
      actor.companyId,
    );
  }

  @Get("packaging")
  async packaging(@Req() request: any) {
    const actor = await this.actor(request);
    return this.db
      .$queryRawUnsafe<any[]>(
        'SELECT m.*, COALESCE(b."onHand",0)::float AS "onHand", COALESCE(b.reserved,0)::float AS reserved, (COALESCE(b."onHand",0)-COALESCE(b.reserved,0))::float AS available FROM "PackagingMaterial" m LEFT JOIN "PackagingInventoryBalance" b ON b."materialId"=m.id WHERE m."companyId"=$1 AND m.active=true ORDER BY m.category,m.name',
        actor.companyId,
      )
      .catch(() => []);
  }

  @Post("packaging/:id/stock-in")
  async stockIn(
    @Param("id") id: string,
    @Body() body: { quantity: number; unitCost?: number; reason?: string },
    @Req() request: any,
  ) {
    const actor = await this.actor(request);
    if (!Number.isFinite(body.quantity) || body.quantity <= 0)
      throw new BadRequestException("Quantidade inválida.");
    return this.db.$transaction(async (tx) => {
      const materials = await tx.$queryRawUnsafe<any[]>(
        'SELECT * FROM "PackagingMaterial" WHERE id=$1 AND "companyId"=$2',
        id,
        actor.companyId,
      );
      if (!materials[0])
        throw new BadRequestException("Insumo não encontrado.");
      await tx.$executeRawUnsafe(
        'INSERT INTO "PackagingInventoryBalance"(id,"companyId","materialId","onHand","averageUnitCost") VALUES($1,$2,$3,$4,$5) ON CONFLICT ("materialId") DO UPDATE SET "onHand"="PackagingInventoryBalance"."onHand"+EXCLUDED."onHand","averageUnitCost"=CASE WHEN EXCLUDED."averageUnitCost">0 THEN EXCLUDED."averageUnitCost" ELSE "PackagingInventoryBalance"."averageUnitCost" END,"updatedAt"=NOW()',
        `pkgbal-${id}`,
        actor.companyId,
        id,
        body.quantity,
        Number(body.unitCost ?? 0),
      );
      await tx.$executeRawUnsafe(
        'INSERT INTO "PackagingMovement"(id,"companyId","materialId",type,quantity,"unitCost",reason) VALUES($1,$2,$3,\'ENTRY\',$4,$5,$6)',
        `pkgentry-${Date.now()}-${id}`,
        actor.companyId,
        id,
        body.quantity,
        Number(body.unitCost ?? 0),
        body.reason ?? "Entrada de estoque",
      );
      return { ok: true };
    });
  }

  @Get("demand")
  async demand(@Req() request: any) {
    const actor = await this.actor(request);
    return this.db
      .$queryRawUnsafe<any[]>(
        `WITH uncovered AS (
      SELECT soi."productVariantId", SUM(GREATEST(soi.quantity-COALESCE(r.reserved,0),0))::int AS demand
      FROM "SalesOrderItem" soi JOIN "SalesOrder" so ON so.id=soi."salesOrderId"
      LEFT JOIN (SELECT "salesOrderItemId",SUM(quantity)::int AS reserved FROM "InventoryReservation" WHERE status='ACTIVE' GROUP BY "salesOrderItemId") r ON r."salesOrderItemId"=soi.id
      WHERE so."companyId"=$1 AND so.status::text IN ('CONFIRMED','RESERVED','PICKING','READY_TO_SHIP','INVOICED','IN_PRODUCTION')
      GROUP BY soi."productVariantId"
    ), stock AS (
      SELECT "productVariantId",SUM("quantityOnHand"-"reservedQuantity")::int AS available FROM "FinishedProduct" WHERE "companyId"=$1 AND "productVariantId" IS NOT NULL GROUP BY "productVariantId"
    )
    SELECT pv.id AS "productVariantId",p.name,pv.sku,pv."netWeightGrams",COALESCE(u.demand,0)::int AS "uncoveredDemand",COALESCE(s.available,0)::int AS available,COALESCE(pol."minimumUnits",0)::int AS "minimumUnits",COALESCE(pol."targetUnits",0)::int AS "targetUnits",COALESCE(pol."safetyUnits",0)::int AS "safetyUnits",GREATEST(0,COALESCE(u.demand,0)+GREATEST(COALESCE(pol."targetUnits",0),COALESCE(pol."minimumUnits",0))+COALESCE(pol."safetyUnits",0)-COALESCE(s.available,0))::int AS "recommendedUnits"
    FROM "ProductVariant" pv JOIN "Product" p ON p.id=pv."productId" JOIN "ProductLine" pl ON pl.id=p."productLineId"
    LEFT JOIN uncovered u ON u."productVariantId"=pv.id LEFT JOIN stock s ON s."productVariantId"=pv.id LEFT JOIN "ProductStockPolicy" pol ON pol."productVariantId"=pv.id AND pol."companyId"=$1 AND pol.active=true
    WHERE pl."companyId"=$1 AND pv.active=true AND p.active=true AND pl.active=true
    ORDER BY "recommendedUnits" DESC,p.name,pv."netWeightGrams"`,
        actor.companyId,
      )
      .catch(() => []);
  }

  @Post("stock-policy/:productVariantId")
  async stockPolicy(
    @Param("productVariantId") productVariantId: string,
    @Body()
    body: { minimumUnits: number; targetUnits: number; safetyUnits?: number },
    @Req() request: any,
  ) {
    const actor = await this.actor(request);
    const values = [body.minimumUnits, body.targetUnits, body.safetyUnits ?? 0];
    if (values.some((v) => !Number.isSafeInteger(v) || v < 0))
      throw new BadRequestException("Política de estoque inválida.");
    await this.db.$executeRawUnsafe(
      'INSERT INTO "ProductStockPolicy"(id,"companyId","productVariantId","minimumUnits","targetUnits","safetyUnits") VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT ("companyId","productVariantId") DO UPDATE SET "minimumUnits"=EXCLUDED."minimumUnits","targetUnits"=EXCLUDED."targetUnits","safetyUnits"=EXCLUDED."safetyUnits",active=true,"updatedAt"=NOW()',
      `policy-${productVariantId}`,
      actor.companyId,
      productVariantId,
      body.minimumUnits,
      body.targetUnits,
      body.safetyUnits ?? 0,
    );
    return { ok: true };
  }
}
