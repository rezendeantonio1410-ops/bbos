import { BadRequestException, Body, Controller, Get, Post, Put, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { randomUUID } from "node:crypto";
import { prisma } from "@bbos/database";
import { AuthService } from "./auth.service";
import { requireSession } from "./auth-context";
import { closeMonth } from "./accounting-close";
import {
  allocateGreenCost,
  computeRoastMonth,
  machineMonthlyFixed,
  type RoastMachine,
} from "./roast-cost";

const n = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const monthLabel = (month: string) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} de ${month.slice(0, 4)}`;
const shiftMonth = (month: string, delta: number) => {
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
};
const currentMonthBrt = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);

/** Custo do café torrado por mês (capacidade de referência). */
@Controller("costing/roast")
export class RoastCostController {
  private readonly db = prisma;
  constructor(private readonly auth: AuthService) {}

  @Get()
  async overview(@Req() request: Request, @Query("month") month?: string) {
    const actor = await requireSession(request, this.auth);
    const period = closeMonth(month, new Date());
    const settings = await this.settings(actor.companyId);
    const machines = await this.machines(actor.companyId);
    const from = shiftMonth(period.month, -5);
    const batches = await this.batches(actor.companyId, from, shiftMonth(period.month, 1));
    const result = computeRoastMonth({
      batches: batches.filter((batch) => batch.day.startsWith(period.month)),
      machines: machines.roasting,
      referenceKg: settings.referenceKg,
      minutesPerBatch: settings.minutesPerBatch,
    });
    const history = Array.from({ length: 6 }, (_, index) => shiftMonth(from, index)).map((item) => {
      const month = computeRoastMonth({
        batches: batches.filter((batch) => batch.day.startsWith(item)),
        machines: machines.roasting,
        referenceKg: settings.referenceKg,
        minutesPerBatch: settings.minutesPerBatch,
      });
      return {
        month: item,
        label: monthLabel(item),
        batches: month.batches,
        roastedKg: month.roastedKg,
        costPerKg: month.costPerKg,
        fixedPerKg: month.perKg.fixed,
        fixedIfActual: month.perKg.fixedIfActual,
        idleCost: month.idleCost,
      };
    }).filter((item) => item.batches > 0 || item.month === period.month);
    const closes = await this.db.$queryRawUnsafe<any[]>(
      `SELECT month, "costPerKg"::float AS "costPerKg", "idleCost"::float AS "idleCost", "roastedKg"::float AS "roastedKg",
              "lotsUpdated", "closedByName", to_char("updatedAt" - interval '3 hours','DD/MM/YYYY HH24:MI') AS "closedAt"
         FROM "RoastCostClose" WHERE "companyId"=$1 ORDER BY month DESC LIMIT 12`,
      actor.companyId,
    );
    const isCurrent = period.month >= currentMonthBrt();
    return {
      period: { ...period, label: monthLabel(period.month), partial: isCurrent },
      settings,
      result: { ...result, batchCosts: undefined },
      history,
      machines: machines.all.map((machine) => ({
        code: machine.code,
        name: machine.name,
        costCenter: machine.costCenter,
        roasting: machine.roasting,
        purchaseValue: machine.purchaseValue,
        monthlyFixed: machineMonthlyFixed(machine).depreciation + machineMonthlyFixed(machine).maintenance,
        partnerContribution: machine.fundingSource === "PARTNER_CONTRIBUTION",
      })),
      close: closes.find((row) => row.month === period.month) ?? null,
      closes,
      canClose: !isCurrent && result.batches > 0 && result.missingGreenBatches === 0,
    };
  }

  @Put("settings")
  async updateSettings(@Req() request: Request, @Body() body: { referenceKgPerMonth?: unknown; minutesPerBatch?: unknown }) {
    const actor = await requireSession(request, this.auth);
    const reference = Number(body.referenceKgPerMonth);
    const minutes = Number(body.minutesPerBatch);
    if (!Number.isFinite(reference) || reference <= 0 || reference > 10_000_000)
      throw new BadRequestException("Informe o volume de referência em kg por mês.");
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 240)
      throw new BadRequestException("Informe o tempo de uma torra em minutos.");
    await this.db.$executeRawUnsafe(
      `INSERT INTO "FinanceSettings" ("companyId","roastReferenceKgPerMonth","roastMinutesPerBatch","updatedByName","updatedAt")
       VALUES ($1,$2,$3,$4,NOW())
       ON CONFLICT ("companyId") DO UPDATE SET "roastReferenceKgPerMonth"=EXCLUDED."roastReferenceKgPerMonth",
         "roastMinutesPerBatch"=EXCLUDED."roastMinutesPerBatch","updatedByName"=EXCLUDED."updatedByName","updatedAt"=NOW()`,
      actor.companyId,
      reference,
      minutes,
      actor.name ?? null,
    );
    return this.settings(actor.companyId);
  }

  /** Grava o custo do mês nos lotes de torrado e registra a ociosidade. Só para meses encerrados. */
  @Post("close")
  async close(@Req() request: Request, @Body() body: { month?: string }) {
    const actor = await requireSession(request, this.auth);
    const period = closeMonth(body.month, new Date());
    if (period.month >= currentMonthBrt())
      throw new BadRequestException("Só é possível fechar meses já encerrados.");
    const settings = await this.settings(actor.companyId);
    const machines = await this.machines(actor.companyId);
    const batches = await this.batches(actor.companyId, period.month, shiftMonth(period.month, 1));
    const result = computeRoastMonth({
      batches,
      machines: machines.roasting,
      referenceKg: settings.referenceKg,
      minutesPerBatch: settings.minutesPerBatch,
    });
    if (!result.batches) throw new BadRequestException("Não há torras neste mês.");
    if (result.missingGreenBatches)
      throw new BadRequestException("Há torras sem consumo de café verde registrado. Revise as ordens de produção.");
    if (!machines.roasting.length)
      throw new BadRequestException("Cadastre o torrador no centro de custo Torrefação.");

    const ids = result.batchCosts.map((batch) => batch.id);
    const costs = result.batchCosts.map((batch) => batch.costPerKg);
    const details: Partial<typeof result> = { ...result };
    delete details.batchCosts;
    const lotsUpdated = await this.db.$transaction(async (transaction) => {
      const updated = await transaction.$executeRawUnsafe(
        `UPDATE "RoastedWipLot" l
            SET "costPerKg" = x.cost,
                "producedCost" = ROUND(l."producedKg" * x.cost, 2),
                "availableCost" = ROUND(l."availableKg" * x.cost, 2),
                "updatedAt" = CURRENT_TIMESTAMP
           FROM (SELECT unnest($2::text[]) AS id, unnest($3::numeric[]) AS cost) x
          WHERE l."companyId" = $1 AND l."productionBatchId" = x.id`,
        actor.companyId,
        ids,
        costs,
      );
      await transaction.$executeRawUnsafe(
        `INSERT INTO "RoastCostClose" (id,"companyId",month,batches,"greenKg","roastedKg","greenCost","utilitiesCost",
           "fixedMonthly","absorbedFixed","idleCost","costPerKg","referenceKg","minutesPerBatch","lotsUpdated",details,
           "closedById","closedByName","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,NOW())
         ON CONFLICT ("companyId",month) DO UPDATE SET batches=EXCLUDED.batches,"greenKg"=EXCLUDED."greenKg",
           "roastedKg"=EXCLUDED."roastedKg","greenCost"=EXCLUDED."greenCost","utilitiesCost"=EXCLUDED."utilitiesCost",
           "fixedMonthly"=EXCLUDED."fixedMonthly","absorbedFixed"=EXCLUDED."absorbedFixed","idleCost"=EXCLUDED."idleCost",
           "costPerKg"=EXCLUDED."costPerKg","referenceKg"=EXCLUDED."referenceKg","minutesPerBatch"=EXCLUDED."minutesPerBatch",
           "lotsUpdated"=EXCLUDED."lotsUpdated",details=EXCLUDED.details,"closedById"=EXCLUDED."closedById",
           "closedByName"=EXCLUDED."closedByName","updatedAt"=NOW()`,
        `roast-close-${randomUUID()}`,
        actor.companyId,
        period.month,
        result.batches,
        result.greenKg,
        result.roastedKg,
        result.greenCost,
        result.utilitiesCost,
        result.fixed.monthly,
        result.absorbedFixed,
        result.idleCost,
        result.costPerKg,
        settings.referenceKg,
        settings.minutesPerBatch,
        updated,
        JSON.stringify({ ...details, machines: machines.roasting.map((m) => m.code) }),
        actor.id ?? null,
        actor.name ?? null,
      );
      return updated;
    });
    return { month: period.month, costPerKg: result.costPerKg, idleCost: result.idleCost, lotsUpdated };
  }

  private async settings(companyId: string) {
    const rows = await this.db.$queryRawUnsafe<any[]>(
      `SELECT "roastReferenceKgPerMonth"::float AS "referenceKg", "roastMinutesPerBatch"::float AS "minutesPerBatch"
         FROM "FinanceSettings" WHERE "companyId"=$1 LIMIT 1`,
      companyId,
    );
    return { referenceKg: n(rows[0]?.referenceKg) || 6000, minutesPerBatch: n(rows[0]?.minutesPerBatch) || 15 };
  }

  private async machines(companyId: string) {
    const rows = await this.db.$queryRawUnsafe<any[]>(
      `SELECT r.code, r.name, c.code AS "centerCode", c.name AS "costCenter",
              r."purchaseValue"::float AS "purchaseValue", r."residualValue"::float AS "residualValue",
              r."usefulLifeMonths", r."maintenanceCostEstimate"::float AS maintenance,
              r."energyConsumption"::float AS "energyKwhPerHour", r."energyRatePerKwh"::float AS "energyRatePerKwh",
              r."gasConsumption"::float AS "gasPerHour", r."gasRatePerUnit"::float AS "gasRatePerUnit",
              r."otherHourlyCost"::float AS "otherPerHour", r."fundingSource"
         FROM "ProductiveResource" r JOIN "CostCenter" c ON c.id = r."costCenterId"
        WHERE r."companyId"=$1 AND r.active ORDER BY r.code`,
      companyId,
    );
    const all = rows.map((row) => ({
      code: row.code as string,
      name: row.name as string,
      costCenter: row.costCenter as string,
      roasting: row.centerCode === "IND-TOR",
      purchaseValue: n(row.purchaseValue),
      residualValue: n(row.residualValue),
      usefulLifeMonths: Number(row.usefulLifeMonths) || 0,
      maintenancePerMonth: n(row.maintenance),
      energyKwhPerHour: n(row.energyKwhPerHour),
      energyRatePerKwh: n(row.energyRatePerKwh),
      gasPerHour: n(row.gasPerHour),
      gasRatePerUnit: n(row.gasRatePerUnit),
      otherPerHour: n(row.otherPerHour),
      fundingSource: row.fundingSource as string,
    }));
    const roasting: RoastMachine[] = all.filter((machine) => machine.roasting);
    return { all, roasting };
  }

  /** Torras entre dois meses (horário de Brasília), com o custo do café verde de cada uma. */
  private async batches(companyId: string, fromMonth: string, toMonth: string) {
    const rows = await this.db.$queryRawUnsafe<any[]>(
      `SELECT b.id, b."productionOrderId" AS "orderId", o.code AS "orderCode", o."productName" AS product,
              to_char(b."completedAt" - interval '3 hours','YYYY-MM-DD') AS day,
              b."greenInputKg"::float AS "greenKg", b."roastedOutputKg"::float AS "roastedKg"
         FROM "ProductionBatch" b JOIN "ProductionOrder" o ON o.id = b."productionOrderId"
        WHERE b."companyId"=$1
          AND b."completedAt" >= ($2 || '-01')::timestamp + interval '3 hours'
          AND b."completedAt" <  ($3 || '-01')::timestamp + interval '3 hours'
        ORDER BY b."completedAt"`,
      companyId,
      fromMonth,
      toMonth,
    );
    const orderIds = [...new Set(rows.map((row) => row.orderId as string))];
    const green = orderIds.length
      ? await this.db.$queryRawUnsafe<any[]>(
          `SELECT "productionOrderId" AS id, SUM("consumedKg")::float AS kg, SUM("consumedKg" * "realCostPerKg")::float AS cost
             FROM "ProductionConsumption" WHERE "companyId"=$1 AND "productionOrderId" = ANY($2::text[])
            GROUP BY "productionOrderId"`,
          companyId,
          orderIds,
        )
      : [];
    return allocateGreenCost(
      rows.map((row) => ({
        id: row.id,
        orderId: row.orderId,
        orderCode: row.orderCode,
        product: row.product,
        day: row.day,
        greenKg: n(row.greenKg),
        roastedKg: n(row.roastedKg),
      })),
      new Map(green.map((row) => [row.id as string, { kg: n(row.kg), cost: n(row.cost) }])),
    );
  }
}
