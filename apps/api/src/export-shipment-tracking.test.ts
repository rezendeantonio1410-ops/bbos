import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { guessCarrier, shipmentStage, trackNumber, trackingFromReading } from "./export-shipment-tracking";

test("código do envio vira número da transportadora e a FedEx é reconhecida", () => {
  assert.equal(trackNumber("1234 5678 9012"), "123456789012");
  assert.equal(guessCarrier("1234 5678 9012"), "FEDEX");
  assert.equal(guessCarrier("1Z999AA10123456784"), "UPS");
  assert.equal(guessCarrier("AA123456789BR"), "CORREIOS");
  assert.equal(guessCarrier("1234567890"), "DHL");
  assert.equal(guessCarrier("ABC-1"), null);
});

test("etapa do envio: o mais adiantado entre a equipe e a transportadora", () => {
  assert.equal(shipmentStage({ orderStatus: "INVOICED", notices: [], carrierStep: null }), null);
  assert.equal(shipmentStage({ orderStatus: "SHIPPED", notices: [], carrierStep: null }), "SHIPPED");
  assert.equal(shipmentStage({ orderStatus: "SHIPPED", notices: ["EXPORT_SHIPPED"], carrierStep: "IN_TRANSIT" }), "IN_TRANSIT");
  assert.equal(shipmentStage({ orderStatus: "SHIPPED", notices: ["EXPORT_CUSTOMS"], carrierStep: "IN_TRANSIT" }), "IN_TRANSIT");
  assert.equal(shipmentStage({ orderStatus: "SHIPPED", notices: ["EXPORT_IN_TRANSIT"], carrierStep: "SHIPPED" }), "IN_TRANSIT");
  // Pedido marcado como entregue no BBOS, mas a transportadora ainda leva a carga: segue a transportadora.
  assert.equal(shipmentStage({ orderStatus: "DELIVERED", notices: [], carrierStep: "IN_TRANSIT" }), "IN_TRANSIT");
  assert.equal(shipmentStage({ orderStatus: "DELIVERED", notices: ["EXPORT_DELIVERED"], carrierStep: "CUSTOMS" }), "CUSTOMS");
  assert.equal(shipmentStage({ orderStatus: "DELIVERED", notices: [], carrierStep: null }), "DELIVERED");
  assert.equal(shipmentStage({ orderStatus: "SHIPPED", notices: [], carrierStep: "DELIVERED" }), "DELIVERED");
});

test("resposta da transportadora guarda os pontos do caminho", () => {
  const now = new Date("2026-01-10T12:00:00Z");
  const reading = {
    step: "IN_TRANSIT" as const,
    statusText: "Em trânsito",
    problem: null,
    deliveredAt: null,
    events: [
      { at: new Date("2026-01-08T10:00:00Z"), description: "Picked up", location: "CIDADE A", stage: null },
      { at: new Date("2026-01-09T10:00:00Z"), description: "Departed FedEx hub", location: "CIDADE B", stage: null },
    ],
  };
  const stored = trackingFromReading(reading, null, "FEDEX", now);
  assert.equal(stored.step, "IN_TRANSIT");
  assert.equal(stored.carrier, "FEDEX");
  assert.equal(stored.events.length, 2);
  assert.equal(stored.registeredAt, now.toISOString());
  const again = trackingFromReading({ ...reading, step: null }, stored, "FEDEX", now);
  assert.equal(again.step, "IN_TRANSIT");
});

test("mapa lê os envios de exportação e consulta o rastreio sozinho", () => {
  const controller = readFileSync(join(__dirname, "exports.controller.ts"), "utf8");
  assert.match(controller, /@Get\("shipments"\)/);
  assert.match(controller, /syncOrders\(\{ companyId: actor\.companyId \}\)/);
  const orders = readFileSync(join(__dirname, "sales-orders.controller.ts"), "utf8");
  assert.match(orders, /#- '\{exportShipment,tracking\}'/);
  const service = readFileSync(join(__dirname, "sample-tracking.service.ts"), "utf8");
  assert.match(service, /async syncOrders/);
});
