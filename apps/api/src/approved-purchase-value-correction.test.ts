import assert from "node:assert/strict";
import test from "node:test";
import {
  approvedPurchaseCorrectionEligible,
  approvedPurchaseFiscalCorrectionEligible,
  linkedPayableCorrectable,
  parseApprovedPurchaseValueCorrection,
} from "./approved-purchase-value-correction";

test("approved purchase correction accepts the corrected R$ 9.100 and records the old value", () => {
  assert.deepEqual(parseApprovedPurchaseValueCorrection({
    expectedTotalValue: 9000,
    totalValue: 9100,
    reason: "Correção de valor digitado antes da entrada do XML",
  }), {
    expectedTotalValue: 9000, totalValue: 9100,
    reason: "Correção de valor digitado antes da entrada do XML",
  });
});

test("rejects unauthorized fields, fractions of cents and vague reasons", () => {
  for (const input of [
    null, {}, { expectedTotalValue: 9000, totalValue: 9100, reason: "curto" },
    { expectedTotalValue: 9000, totalValue: 9000, reason: "Correção comercial aprovada" },
    { expectedTotalValue: 9000, totalValue: 9100.001, reason: "Correção comercial aprovada" },
    { expectedTotalValue: 9000, totalValue: -9100, reason: "Correção comercial aprovada" },
    { expectedTotalValue: 9000, totalValue: 9100, reason: "Correção comercial aprovada", companyId: "other" },
  ]) assert.throws(() => parseApprovedPurchaseValueCorrection(input));
});

test("only unreceived, unaccepted BRL cash purchases without commission are eligible", () => {
  const purchase = {
    approvalStatus: "APPROVED", status: "CONFIRMED",
    externalAcceptanceStatus: "NOT_SENT",
    operationalStatus: "AWAITING_DELIVERY",
    paymentTermType: "CASH", currency: "BRL",
    brokerCommissionAmount: null, pricePerBag: null,
  };
  assert.equal(approvedPurchaseCorrectionEligible(purchase), true);
  for (const [field, value] of [
    ["approvalStatus", "DRAFT"],
    ["status", "CANCELLED"],
    ["externalAcceptanceStatus", "ACCEPTED"],
    ["operationalStatus", "RECEIVED"],
    ["paymentTermType", "INSTALLMENTS"],
    ["currency", "USD"],
    ["brokerCommissionAmount", 100],
    ["pricePerBag", 1500],
  ] as const) {
    assert.equal(approvedPurchaseCorrectionEligible({ ...purchase, [field]: value }), false, field);
  }
});

test("correcting to the authorized linked NF-e amount keeps the invoice unchanged", () => {
  const invoice = {
    allocationType: "GREEN_COFFEE_PURCHASE",
    direction: "INBOUND",
    status: "AUTHORIZED",
    matchStatus: "DIVERGENT",
    totalAmount: 9100,
  };
  assert.equal(approvedPurchaseFiscalCorrectionEligible([], 9100), true);
  assert.equal(approvedPurchaseFiscalCorrectionEligible([invoice], 9100), true);
  assert.equal(approvedPurchaseFiscalCorrectionEligible([invoice], 9000), false);
  assert.equal(approvedPurchaseFiscalCorrectionEligible([invoice, invoice], 9100), false);
  for (const [field, value] of [
    ["allocationType", "OTHER"],
    ["direction", "OUTBOUND"],
    ["status", "REJECTED"],
    ["matchStatus", "MATCHED"],
    ["totalAmount", 9300],
  ] as const) {
    assert.equal(approvedPurchaseFiscalCorrectionEligible([{ ...invoice, [field]: value }], 9100), false, field);
  }
});

test("the payable created with the purchase follows the correction only while untouched (CP-2026-000005)", () => {
  assert.equal(linkedPayableCorrectable(null, 4400), true);
  assert.equal(linkedPayableCorrectable({ status: "OPEN", amount: 4400, openAmount: "4400.00", payments: 0 }, 4400), true);
  assert.equal(linkedPayableCorrectable({ status: "OPEN", amount: 4400, openAmount: 4400, payments: 1 }, 4400), false);
  assert.equal(linkedPayableCorrectable({ status: "PARTIALLY_PAID", amount: 4400, openAmount: 2000, payments: 0 }, 4400), false);
  assert.equal(linkedPayableCorrectable({ status: "OPEN", amount: 4500, openAmount: 4500, payments: 0 }, 4400), false);
});

test("corrige sacas e valor juntos (1 saca → 2 sacas a 2.270 cada)", () => {
  assert.deepEqual(parseApprovedPurchaseValueCorrection({
    expectedTotalValue: 2270, totalValue: 4540, expectedVolumeQuantity: 1, volumeQuantity: 2,
    reason: "Compra fechada em 2 sacas, lançada como 1.",
  }), { expectedTotalValue: 2270, totalValue: 4540, expectedVolumeQuantity: 1, volumeQuantity: 2, reason: "Compra fechada em 2 sacas, lançada como 1." });
  // só a quantidade muda: o valor pode ficar igual
  assert.equal(parseApprovedPurchaseValueCorrection({
    expectedTotalValue: 2270, totalValue: 2270, expectedVolumeQuantity: 1, volumeQuantity: 2, reason: "Quantidade de sacas errada.",
  }).volumeQuantity, 2);
  // volumes iguais e valor igual: nada a corrigir
  assert.throws(() => parseApprovedPurchaseValueCorrection({
    expectedTotalValue: 2270, totalValue: 2270, expectedVolumeQuantity: 1, volumeQuantity: 1, reason: "Quantidade de sacas errada.",
  }), /diferente/);
  for (const bad of [0, 1.5, -2, "2"]) {
    assert.throws(() => parseApprovedPurchaseValueCorrection({
      expectedTotalValue: 2270, totalValue: 4540, expectedVolumeQuantity: 1, volumeQuantity: bad, reason: "Quantidade de sacas errada.",
    }), /volumes/);
  }
  // data fixa com parcela única também pode ser corrigida
  assert.equal(approvedPurchaseCorrectionEligible({
    approvalStatus: "APPROVED", status: "CONFIRMED", externalAcceptanceStatus: "NOT_SENT", operationalStatus: "AWAITING_DELIVERY",
    paymentTermType: "FIXED_DATE", currency: "BRL", brokerCommissionAmount: null, pricePerBag: null,
  }), true);
});
