import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { noticeIdempotencyKey, parseItauNotices, webhookTokenMatches } from "./itau-payment-notice";

test("lê aviso de boleto pago (formato cobrança, com valores em centavos)", () => {
  const [n] = parseItauNotices({ data: [{ nosso_numero: "109/00000042-7", valor_pago: "00000000009500", data_pagamento: "2026-12-03" }] });
  assert.equal(n!.channel, "BOLETO");
  assert.equal(n!.ourNumber, "00000042".slice(-8));
  assert.equal(n!.amount, 95);
  assert.equal(n!.paidAt.toISOString().slice(0, 10), "2026-12-03");
});

test("lê aviso de Pix no padrão do Banco Central", () => {
  const list = parseItauNotices({ pix: [{ endToEndId: "E123", txid: "BISPO42", valor: "95.00", horario: "2026-12-03T10:00:00-03:00" }] });
  assert.equal(list.length, 1);
  assert.equal(list[0]!.channel, "PIX");
  assert.equal(list[0]!.amount, 95);
  assert.equal(noticeIdempotencyKey("producao", list[0]!), "itau:producao:PIX:E123");
});

test("ignora o que não reconhece e valores inválidos", () => {
  assert.deepEqual(parseItauNotices({ qualquer: 1 }), []);
  assert.deepEqual(parseItauNotices({ nosso_numero: "1", valor_pago: "0" }), []);
  assert.deepEqual(parseItauNotices(null), []);
});

test("código secreto do aviso: exige configuração longa e igual", () => {
  const secret = "x".repeat(32);
  assert.equal(webhookTokenMatches(secret, secret), true);
  assert.equal(webhookTokenMatches("y".repeat(32), secret), false);
  assert.equal(webhookTokenMatches("curto", "curto"), false);
  assert.equal(webhookTokenMatches(undefined, secret), false);
});

test("aviso do Itaú: rota pública protegida por código, nada baixado no modo teste", () => {
  const source = readFileSync(join(__dirname, "itau-payment-notice.controller.ts"), "utf8");
  assert.match(source, /@Public\(\)/);
  assert.match(source, /webhookTokenMatches\(token, process\.env\.ITAU_WEBHOOK_TOKEN\)/);
  const teste = source.indexOf('if (mode === "teste")');
  assert.ok(teste > 0 && teste < source.indexOf("this.finance.receive"), "modo teste precisa sair antes de qualquer baixa");
  assert.match(source, /noticeIdempotencyKey\(mode, notice\)/);
});
