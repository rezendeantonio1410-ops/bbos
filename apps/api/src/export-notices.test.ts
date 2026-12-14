import assert from "node:assert/strict";
import test from "node:test";
import { exportStageEvent, exportWhatsText, parseExportStage } from "./export-notices";

const ctx = {
  customerName: "Cliente Exemplo",
  orderCode: "B-2026-000001",
  modeLabel: "Aéreo",
  origin: "londrina",
  destination: "são josé dos campos",
  trackingCode: "AWB 123",
  trackingUrl: "https://exemplo.test/pedido/acompanhar/1?token=abc",
};

test("only the four export stages are accepted", () => {
  assert.equal(parseExportStage("export_shipped"), "EXPORT_SHIPPED");
  assert.throws(() => parseExportStage("SHIPPED"), /Etapa do envio inválida/);
});

test("shipped event names route, mode and tracking with proper capitals", () => {
  const event = exportStageEvent("EXPORT_SHIPPED", ctx);
  assert.equal(event.title, "Pedido embarcado");
  assert.match(event.detail, /saiu de Londrina por transporte aéreo com destino a São José dos Campos\. Rastreio: AWB 123\./);
});

test("WhatsApp text greets by first name and carries the tracking link", () => {
  const text = exportWhatsText("EXPORT_CUSTOMS", ctx);
  assert.match(text, /^Olá, Cliente! Aqui é da Bispo Coffees\./);
  assert.match(text, /alfândega/);
  assert.match(text, /Acompanhe o pedido B-2026-000001: https:\/\/exemplo\.test/);
  assert.match(exportWhatsText("EXPORT_DELIVERED", { ...ctx, trackingUrl: null }), /\(pedido B-2026-000001\)$/);
});
