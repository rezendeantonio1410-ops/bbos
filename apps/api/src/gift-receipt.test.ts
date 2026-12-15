import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@bbos/database";
import {
  registerGiftReceipt,
  validateGiftReceipt,
  type GiftReceiptInput,
} from "./gift-receipt";

const actor = { id: "user-1", name: "Operador", companyId: "company-1" };
const input: GiftReceiptInput = {
  idempotencyKey: "gift-1",
  donorName: "Jean — Fazenda Santa Mônica",
  warehouseId: "green-1",
  receivedOn: "2026-12-04",
  species: "ARABICA",
  origin: "Ibiraci, MG",
  variety: "Geisha",
  netWeightKg: 10,
};
function fixture() {
  const writes: { model: string; data: any }[] = [];
  let receipt: any = null;
  const create =
    (model: string) =>
    async ({ data }: any) => {
      writes.push({ model, data });
      return { id: `${model}-1`, ...data };
    };
  const tx = {
    greenCoffeeReceipt: {
      findUnique: async () => receipt,
      create: async ({ data }: any) => {
        const result = await create("receipt")({ data });
        receipt = {
          ...result,
          coffeeLot: {
            code: "existing-lot",
            currentWeightKg: 10,
            status: "QUALITY_REVIEW",
          },
          labSample: { sampleNumber: "existing-sample" },
        };
        return result;
      },
    },
    warehouse: {
      findFirst: async ({ where }: any) =>
        where.companyId === actor.companyId &&
        where.id === "green-1" &&
        where.type === "GREEN_COFFEE"
          ? { id: "green-1" }
          : null,
    },
    supplier: { findFirst: async () => null, create: create("supplier") },
    coffeeLot: { create: create("lot") },
    greenCoffeeLabSample: { create: create("lab") },
    industrialEvent: { create: create("event") },
    greenCoffeeAuditEvent: { create: create("audit") },
    greenCoffeePurchase: {
      create: () => {
        throw new Error("Purchase creation forbidden");
      },
      update: () => {
        throw new Error("Purchase update forbidden");
      },
    },
    accountsPayable: {
      create: () => {
        throw new Error("Payable forbidden");
      },
    },
    costEvent: {
      create: () => {
        throw new Error("Purchase cost forbidden");
      },
    },
  };
  return {
    tx: tx as unknown as Prisma.TransactionClient,
    writes,
    setReceipt: (value: any) => {
      receipt = value;
    },
  };
}
test("registers 10 kg as gift with traceability, quarantine and no purchase or payable", async () => {
  const f = fixture();
  const result = await registerGiftReceipt(
    f.tx,
    input,
    actor,
    validateGiftReceipt(input, "2026-12-14"),
    ["RAROS"],
  );
  assert.equal(result.stockBalanceKg, 10);
  assert.equal(result.productionAvailable, false);
  assert.equal(
    f.writes.find((w) => w.model === "supplier")!.data.supplierType,
    "OTHER",
  );
  const receipt = f.writes.find((w) => w.model === "receipt")!.data;
  assert.equal(receipt.receiptType, "GIFT");
  assert.equal(receipt.purchaseId, undefined);
  assert.equal(receipt.invoiceNumber, undefined);
  assert.equal(receipt.receivedOn.toISOString(), "2026-12-04T00:00:00.000Z");
  assert.equal(receipt.confirmedAt, undefined); // actual audit timestamp stays at DB now()
  assert.equal(receipt.confirmedById, actor.id);
  assert.equal(receipt.sampleCollected, false);
  assert.equal(receipt.qualityStatus, "AWAITING_ANALYSIS");
  const lot = f.writes.find((w) => w.model === "lot")!.data;
  assert.equal(lot.currentWeightKg, 10);
  assert.equal(lot.status, "QUALITY_REVIEW");
  assert.equal(lot.purchaseCost, 0);
  assert.deepEqual(lot.intendedLines, ["RAROS"]);
  assert.equal(f.writes.find((w) => w.model === "event")!.data.quantityKg, 10);
  assert.equal(
    f.writes.find((w) => w.model === "audit")!.data.action,
    "GIFT_RECEIPT_REGISTERED",
  );
  assert.deepEqual(
    f.writes.map((w) => w.model),
    ["supplier", "lot", "receipt", "lab", "event", "audit"],
  );
  const again = await registerGiftReceipt(
    f.tx,
    input,
    actor,
    validateGiftReceipt(input, "2026-12-14"),
    [],
  );
  assert.equal(again.duplicate, true);
  assert.equal(f.writes.length, 6);
});
test("rejects unknown warehouse or donor from another tenant before stock writes", async () => {
  const f = fixture();
  await assert.rejects(
    registerGiftReceipt(
      f.tx,
      { ...input, warehouseId: "foreign-warehouse" },
      actor,
      new Date(),
      [],
    ),
    /armazém/,
  );
  await assert.rejects(
    registerGiftReceipt(
      f.tx,
      { ...input, supplierId: "foreign-donor" },
      actor,
      new Date(),
      [],
    ),
    /Doador/,
  );
  assert.equal(f.writes.length, 0);
});
test("idempotency cannot disclose another tenant's receipt", async () => {
  const f = fixture();
  f.setReceipt({ companyId: "other-company", receiptType: "GIFT" });
  await assert.rejects(
    registerGiftReceipt(f.tx, input, actor, new Date(), []),
    /Identificador/,
  );
  assert.equal(f.writes.length, 0);
});
test("gift input cannot smuggle a purchase, invoice, cost or quality approval", () => {
  for (const key of [
    "purchaseId",
    "purchaseOrderNumber",
    "purchaseCost",
    "fiscalDocumentId",
    "invoiceNumber",
    "qualityStatus",
    "confirmedById",
    "responsibleUserId",
  ])
    assert.throws(
      () =>
        validateGiftReceipt(
          { ...input, [key]: key === "purchaseCost" ? 0 : "value" },
          "2026-12-14",
        ),
      /Presente/,
    );
});
test("validates real received date and positive weights without rounding away stock", () => {
  for (const receivedOn of [
    "2026-02-30",
    "2026-12-15",
    "bad",
    "2026-12-04T12:00:00Z",
  ])
    assert.throws(
      () => validateGiftReceipt({ ...input, receivedOn }, "2026-12-14"),
      /data/,
    );
  for (const netWeightKg of [0, -1, NaN, Infinity, 1.0001])
    assert.throws(
      () => validateGiftReceipt({ ...input, netWeightKg }, "2026-12-14"),
      /peso/,
    );
  assert.equal(
    validateGiftReceipt({ ...input, netWeightKg: 0.001 }, "2026-12-14")
      .toISOString()
      .slice(0, 10),
    input.receivedOn,
  );
});
