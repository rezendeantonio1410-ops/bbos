import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BISPO_PIX_KEY, pixCrc16 } from "./billing-pix";
import { PIX_DIRECT_PROVIDER, buildDirectPix, pixProvider } from "./pix-direct";

test("Pix próprio é o padrão; Mercado Pago só quando pedido explicitamente", () => {
  assert.equal(pixProvider({}), PIX_DIRECT_PROVIDER);
  assert.equal(pixProvider({ PIX_PROVIDER: "" }), PIX_DIRECT_PROVIDER);
  for (const value of ["cnpj", "CNPJ", "pix-cnpj", "direto", "itau", "qualquer"])
    assert.equal(pixProvider({ PIX_PROVIDER: value }), PIX_DIRECT_PROVIDER);
  for (const value of ["mercado_pago", "Mercado Pago", "mercado-pago", "mercadopago"])
    assert.equal(pixProvider({ PIX_PROVIDER: value }), "MERCADO_PAGO");
});

test("QR do Pix direto leva a chave CNPJ, o valor exato e CRC válido", async () => {
  const pix = await buildDirectPix(12_345, "storefront:attempt-teste");
  assert.equal(pix.key, BISPO_PIX_KEY);
  assert.ok(pix.qrCode.includes(`01${String(BISPO_PIX_KEY.length).padStart(2, "0")}${BISPO_PIX_KEY}`));
  assert.ok(pix.qrCode.includes("5406123.45"));
  assert.ok(pix.qrCode.includes(`0525${pix.txid}`));
  assert.equal(pix.txid.length, 25);
  const body = pix.qrCode.slice(0, -4);
  assert.equal(pix.qrCode.slice(-4), pixCrc16(body));
  assert.ok(pix.qrCodeBase64.length > 100);
  assert.ok(!pix.qrCodeBase64.startsWith("data:"));
  assert.equal(pix.manual, true);
});

test("cada tentativa tem referência própria e estável", async () => {
  const a1 = await buildDirectPix(1000, "storefront:a");
  const a2 = await buildDirectPix(1000, "storefront:a");
  const b = await buildDirectPix(1000, "storefront:b");
  assert.equal(a1.txid, a2.txid);
  assert.notEqual(a1.txid, b.txid);
});

test("valor inválido não gera Pix", async () => {
  await assert.rejects(buildDirectPix(0, "x"));
  await assert.rejects(buildDirectPix(10.5, "x"));
});

test("link do pedido gera o Pix mesmo depois de confirmado, faturado ou entregue", () => {
  const source = readFileSync(join(__dirname, "sales-order-approvals.controller.ts"), "utf8");
  const retry = source.slice(source.indexOf('@Post("public/:token/pix")'), source.indexOf("private async pixStillDue"));
  // Pedido que já saiu do rascunho só devolve o Pix existente quando ele é válido ou nada é devido.
  assert.match(retry, /current\?\.status === "PAID"/);
  assert.match(retry, /!\(await this\.pixStillDue\(approval\.salesOrderId\)\)/);
  assert.match(retry, /this\.payments\.ensurePix\(/);
  assert.match(retry, /Este pedido foi cancelado/);
  const due = source.slice(source.indexOf("private async pixStillDue"));
  assert.match(due, /row\.paymentType !== "CASH"/);
  assert.match(due, /NOT IN \('PAID','CANCELLED'\)/);
});

test("banco aceita o Pix próprio nas tentativas de pagamento do pedido e da loja", () => {
  const sql = readFileSync(join(__dirname, "../../../packages/database/prisma/migrations/20261217130000_allow_pix_cnpj_provider/migration.sql"), "utf8");
  for (const table of ["SalesOrderPaymentAttempt", "StorefrontPaymentAttempt"])
    assert.match(sql, new RegExp(`"${table}"\\s+ADD CONSTRAINT "${table}_provider_check" CHECK \\(provider IN \\('MERCADO_PAGO','${PIX_DIRECT_PROVIDER}'\\)\\)`));
});
