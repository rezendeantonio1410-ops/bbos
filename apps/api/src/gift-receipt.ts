import { randomUUID } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@bbos/database";

export type GiftReceiptInput = {
  companyId?: string;
  idempotencyKey: string;
  warehouseId: string;
  supplierId?: string;
  donorName?: string;
  receivedOn: string;
  species: "ARABICA" | "ROBUSTA_CONILON";
  origin: string;
  farmName?: string;
  municipality?: string;
  state?: string;
  country?: string;
  variety?: string;
  harvest?: string;
  process?: string;
  notes?: string;
  netWeightKg: number;
  intendedLines?: string[];
};
type Actor = { id: string; name: string; companyId: string };

export function validateGiftReceipt(
  input: GiftReceiptInput,
  today = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  }),
) {
  if (!input || typeof input !== "object")
    throw new BadRequestException("Informe os dados do presente.");
  for (const key of [
    "supplierId",
    "donorName",
    "farmName",
    "municipality",
    "state",
    "country",
    "variety",
    "harvest",
    "process",
    "notes",
  ] as const) {
    const value = input[key];
    if (
      value !== undefined &&
      (typeof value !== "string" ||
        value.length > (key === "notes" ? 5000 : 250))
    )
      throw new BadRequestException("Dados do presente inválidos.");
  }
  const raw = input as unknown as Record<string, unknown>;
  for (const key of [
    "purchaseId",
    "purchaseOrderNumber",
    "purchaseCost",
    "fiscalDocumentId",
    "invoiceNumber",
    "qualityStatus",
    "confirmedById",
    "responsibleUserId",
  ]) {
    if (raw[key] !== undefined && raw[key] !== null && raw[key] !== "")
      throw new BadRequestException(
        "Presente não pode informar compra, custo de compra, NF ou aprovação de qualidade.",
      );
  }
  for (const key of ["idempotencyKey", "warehouseId", "origin"] as const) {
    if (
      typeof input[key] !== "string" ||
      !input[key].trim() ||
      input[key].length > 250
    )
      throw new BadRequestException(
        `Informe ${key === "origin" ? "a origem" : key === "warehouseId" ? "o armazém" : "o identificador da entrada"}.`,
      );
  }
  if (
    !input.supplierId &&
    (typeof input.donorName !== "string" || !input.donorName.trim())
  )
    throw new BadRequestException("Informe quem presenteou o café.");
  if (
    input.donorName &&
    (typeof input.donorName !== "string" || input.donorName.length > 250)
  )
    throw new BadRequestException("Nome do doador inválido.");
  if (!["ARABICA", "ROBUSTA_CONILON"].includes(input.species))
    throw new BadRequestException("Informe a espécie do café.");
  if (
    !Number.isFinite(input.netWeightKg) ||
    input.netWeightKg <= 0 ||
    input.netWeightKg > 99999999999.999 ||
    Math.abs(input.netWeightKg * 1000 - Math.round(input.netWeightKg * 1000)) >
      0.001
  )
    throw new BadRequestException(
      "Informe um peso líquido positivo, em kg, com até três casas decimais.",
    );
  const date =
    typeof input.receivedOn === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn)
      ? new Date(`${input.receivedOn}T00:00:00.000Z`)
      : null;
  if (
    !date ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== input.receivedOn ||
    input.receivedOn > today
  )
    throw new BadRequestException(
      "Informe uma data de recebimento válida, até hoje.",
    );
  return date;
}

export async function registerGiftReceipt(
  tx: Prisma.TransactionClient,
  input: GiftReceiptInput,
  actor: Actor,
  receivedOn: Date,
  intendedLines: string[],
) {
  const existing = await tx.greenCoffeeReceipt.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    include: { coffeeLot: true, labSample: true },
  });
  if (existing) {
    if (
      existing.companyId !== actor.companyId ||
      existing.receiptType !== "GIFT"
    )
      throw new BadRequestException("Identificador da entrada já utilizado.");
    return {
      receiptId: existing.id,
      receiptNumber: existing.receiptNumber,
      lotId: existing.coffeeLotId,
      lotCode: existing.coffeeLot.code,
      sampleNumber: existing.labSample?.sampleNumber,
      status: existing.qualityStatus,
      stockBalanceKg: Number(existing.coffeeLot.currentWeightKg),
      productionAvailable: existing.coffeeLot.status === "APPROVED",
      duplicate: true,
    };
  }
  const warehouse = await tx.warehouse.findFirst({
    where: {
      id: input.warehouseId,
      companyId: actor.companyId,
      type: "GREEN_COFFEE",
    },
  });
  if (!warehouse)
    throw new BadRequestException(
      "Selecione um armazém de café verde da empresa ativa.",
    );
  let supplier = input.supplierId
    ? await tx.supplier.findFirst({
        where: {
          id: input.supplierId,
          companyId: actor.companyId,
          active: true,
        },
      })
    : await tx.supplier.findFirst({
        where: {
          name: input.donorName!.trim(),
          companyId: actor.companyId,
          active: true,
        },
      });
  if (input.supplierId && !supplier)
    throw new BadRequestException("Doador não pertence à empresa ativa.");
  if (!supplier)
    supplier = await tx.supplier.create({
      data: {
        companyId: actor.companyId,
        name: input.donorName!.trim(),
        supplierType: "OTHER",
        farmName: input.farmName,
        city: input.municipality,
        state: input.state,
        country: input.country ?? null,
      },
    });
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  const year = new Date().getUTCFullYear();
  const receiptNumber = `PRE-${year}-${suffix}`,
    lotCode = `LV-PRE-${year}-${suffix}`,
    sampleNumber = `LAB-PRE-${year}-${suffix}`;
  const lot = await tx.coffeeLot.create({
    data: {
      companyId: actor.companyId,
      supplierId: supplier.id,
      warehouseId: warehouse.id,
      code: lotCode,
      origin: input.origin.trim(),
      harvest: input.harvest || undefined,
      variety: input.variety || undefined,
      initialWeightKg: input.netWeightKg,
      currentWeightKg: input.netWeightKg,
      purchaseCost: 0,
      landedCost: 0,
      intendedLines,
      status: "QUALITY_REVIEW",
    },
  });
  const receipt = await tx.greenCoffeeReceipt.create({
    data: {
      companyId: actor.companyId,
      supplierId: supplier.id,
      warehouseId: warehouse.id,
      coffeeLotId: lot.id,
      receiptType: "GIFT",
      receivedOn,
      receiptNumber,
      idempotencyKey: input.idempotencyKey,
      qualityStatus: "AWAITING_ANALYSIS",
      species: input.species,
      origin: input.origin.trim(),
      farmName: input.farmName || undefined,
      municipality: input.municipality || undefined,
      state: input.state || undefined,
      country: input.country || undefined,
      variety: input.variety || undefined,
      harvest: input.harvest || undefined,
      process: input.process || undefined,
      notes: input.notes || undefined,
      unit: "KG",
      grossWeightKg: input.netWeightKg,
      tareWeightKg: 0,
      netWeightKg: input.netWeightKg,
      packagingType: "OTHER",
      sampleCollected: false,
      confirmedById: actor.id,
      confirmedByName: actor.name,
    },
  });
  await tx.greenCoffeeLabSample.create({
    data: { receiptId: receipt.id, sampleNumber },
  });
  await tx.industrialEvent.create({
    data: {
      companyId: actor.companyId,
      coffeeLotId: lot.id,
      warehouseId: warehouse.id,
      type: "RECEIPT",
      quantityKg: input.netWeightKg,
      metadata: {
        movementType: "entry",
        movementCode: "ENTRADA_PRESENTE",
        receiptId: receipt.id,
        receiptNumber,
        receivedOn: input.receivedOn,
        userId: actor.id,
        userName: actor.name,
        donorName: supplier.name,
        availableAfterKg: input.netWeightKg,
      },
    },
  });
  await tx.greenCoffeeAuditEvent.create({
    data: {
      companyId: actor.companyId,
      receiptId: receipt.id,
      action: "GIFT_RECEIPT_REGISTERED",
      actorId: actor.id,
      actorName: actor.name,
      metadata: {
        receiptNumber,
        lotCode,
        sampleNumber,
        receivedOn: input.receivedOn,
        netWeightKg: input.netWeightKg,
        donorName: supplier.name,
        acquisitionCost: 0,
        purchaseCreated: false,
        payableCreated: false,
      },
    },
  });
  return {
    receiptId: receipt.id,
    receiptNumber,
    lotId: lot.id,
    lotCode,
    sampleNumber,
    status: "AWAITING_ANALYSIS",
    stockBalanceKg: input.netWeightKg,
    productionAvailable: false,
    duplicate: false,
  };
}
