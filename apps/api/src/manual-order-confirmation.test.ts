import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { validateManualConfirmation, validatePaymentOverride } from "./manual-order-confirmation";

test("confirmação pelo vendedor exige canal e quem aprovou", () => {
  assert.deepEqual(validateManualConfirmation({ channel: "whatsapp", customerContact: "  Ana  Exemplo ", note: "" }), { channel: "WHATSAPP", customerContact: "Ana Exemplo", note: null });
  assert.throws(() => validateManualConfirmation({ channel: "SMS", customerContact: "Ana" }), /Escolha como o cliente aprovou/);
  assert.throws(() => validateManualConfirmation({ channel: "PHONE", customerContact: " " }), /nome de quem aprovou/);
});

test("confirmação pelo vendedor segue as regras do link e não libera pedido à vista", () => {
  const source = readFileSync(join(__dirname, "sales-order-approvals.controller.ts"), "utf8");
  const route = source.slice(source.indexOf('@Post(":orderId/manual-confirm")'), source.indexOf('@Get(":orderId/history")'));
  assert.match(route, /assertOrderVisibleToActor/);
  assert.match(route, /termApprovals\.assertApproved/);
  assert.match(route, /SalesDiscountRequest/);
  assert.match(route, /policy\.mode === "PIX"/);
  assert.match(route, /status='APPROVED'|'APPROVED'/);
  assert.match(route, /salesOrders\.confirm/);
  assert.match(route, /confirmado por \$\{actor\.name\}/);
});

test("confirmação sem Pix exige forma de pagamento e vencimento válido", () => {
  assert.deepEqual(validatePaymentOverride({ paymentReason: "transfer" }, "2026-01-10"), {
    reason: "TRANSFER", label: "Pagou por transferência", note: null, dueDate: "2026-01-10",
  });
  assert.equal(validatePaymentOverride({ paymentReason: "BOLETO", dueDate: "2026-02-09" }, "2026-01-10").dueDate, "2026-02-09");
  assert.throws(() => validatePaymentOverride({ paymentReason: "FIADO" }, "2026-01-10"), /como o cliente vai pagar/);
  assert.throws(() => validatePaymentOverride({ paymentReason: "OTHER", paymentNote: " " }, "2026-01-10"), /motivo/);
  assert.throws(() => validatePaymentOverride({ paymentReason: "CASH", dueDate: "2026-06-30" }, "2026-01-10"), /90 dias/);
  assert.throws(() => validatePaymentOverride({ paymentReason: "CASH", dueDate: "10/01/2026" }, "2026-01-10"), /formato/);
});

test("confirmação sem Pix só para usuário liberado e cria a conta a receber", () => {
  const source = readFileSync(join(__dirname, "sales-order-approvals.controller.ts"), "utf8");
  const route = source.slice(source.indexOf('@Post(":orderId/manual-confirm")'), source.indexOf('@Get(":orderId/history")'));
  assert.match(route, /canConfirmWithoutPayment/);
  assert.match(route, /accountsReceivable\.create/);
  assert.match(route, /CONFIRMED_WITHOUT_PAYMENT/);
});
