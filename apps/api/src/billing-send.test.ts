import assert from "node:assert/strict";
import test from "node:test";
import { billingWhatsappText, maskEmail, whatsappNumber, whatsappUrl } from "./billing-send";

test("número de WhatsApp aceita formatos comuns e recusa o que não é celular", () => {
  assert.equal(whatsappNumber("(43) 99999-0000"), "5543999990000");
  assert.equal(whatsappNumber("+55 43 99999-0000"), "5543999990000");
  assert.equal(whatsappNumber("043 3333-0000"), "554333330000");
  assert.equal(whatsappNumber("12345"), null);
  assert.equal(whatsappNumber(null), null);
});

test("mensagem de cobrança com valor, vencimento e Pix", () => {
  const text = billingWhatsappText({
    customerName: "Cafeteria Exemplo", orderCode: "B-2026-000001", invoiceNumber: "000100",
    openCents: 123450, dueDate: new Date("2027-01-14T00:00:00Z"), pix: "00020126PIX", today: "2026-12-15",
  });
  assert.match(text, /^Olá, Cafeteria! Segue a cobrança do pedido B-2026-000001 \(NF 000100\)/);
  assert.match(text, /R\$\s?1\.234,50 · vencimento 14\/01\/2027/);
  assert.match(text, /00020126PIX/);
  const late = billingWhatsappText({
    customerName: "", orderCode: "B-1", invoiceNumber: null, openCents: 100,
    dueDate: new Date("2026-12-01T00:00:00Z"), pix: "x", today: "2026-12-15",
  });
  assert.match(late, /^Olá! .*venceu em 01\/12\/2026/s);
  assert.equal(maskEmail("financeiro@exemplo.com.br"), "fi***@exemplo.com.br");
  assert.equal(whatsappUrl("5543999990000", "a b"), "https://wa.me/5543999990000?text=a%20b");
});

test("link do PDF de cobrança: assinado por pedido e recusado sem segredo", async () => {
  const { billingShareToken, validBillingShareToken } = await import("./billing-share-token");
  const env = { ORDER_TRACKING_SECRET: "segredo-de-teste" };
  const token = billingShareToken("pedido-1", env);
  assert.ok(token.length > 20);
  assert.equal(validBillingShareToken("pedido-1", token, env), true);
  assert.equal(validBillingShareToken("pedido-2", token, env), false);
  assert.equal(validBillingShareToken("pedido-1", "x", env), false);
  assert.equal(billingShareToken("pedido-1", {}), "");
  assert.equal(validBillingShareToken("pedido-1", "", {}), false);
});

test("mensagem leva o link do PDF quando informado", () => {
  const text = billingWhatsappText({
    customerName: "Ana", orderCode: "B-1", invoiceNumber: null, openCents: 100,
    dueDate: new Date("2027-01-01T00:00:00Z"), pix: "PIX", today: "2026-12-15", pdfUrl: "https://exemplo/fatura.pdf",
  });
  assert.match(text, /Fatura em PDF: https:\/\/exemplo\/fatura\.pdf/);
});
