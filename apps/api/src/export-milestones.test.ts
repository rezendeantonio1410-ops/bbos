import { test } from "node:test";
import assert from "node:assert/strict";
import { shipmentMilestones } from "./export-milestones";

const base = { origin: "londrina", destination: "orlando", destCountry: "US" };
const ev = (at: string, description: string, location: string | null = null) => ({ at, description, location });

test("cada movimento principal do envio vira um aviso", () => {
  const events = [
    ev("2026-01-05T22:00:00Z", "Shipment information sent to FedEx"),
    ev("2026-01-06T17:28:00Z", "Picked up", "LONDRINA, PR, BR"),
    ev("2026-01-06T20:52:00Z", "Left FedEx origin facility", "LONDRINA, PR, BR"),
    ev("2026-01-07T09:00:00Z", "Arrived at FedEx location", "CAMPINAS, SP, BR"),
    ev("2026-01-07T15:00:00Z", "International shipment release - Export", "CAMPINAS, SP, BR"),
    ev("2026-01-08T06:00:00Z", "Arrived at FedEx hub", "MEMPHIS, TN, US"),
    ev("2026-01-08T09:00:00Z", "International shipment release - Import", "MEMPHIS, TN, US"),
    ev("2026-01-09T08:00:00Z", "On FedEx vehicle for delivery", "ORLANDO, FL, US"),
  ];
  const m = shipmentMilestones({ ...base, events, step: "IN_TRANSIT" });
  assert.deepEqual(m.map((x) => x.key), ["PICKED_UP", "GATEWAY", "RELEASED_BR", "ARRIVED", "RELEASED", "OUT_FOR_DELIVERY"]);
  assert.equal(m[0]!.title, "Coletado em Londrina");
  assert.equal(m[1]!.title, "Chegou em Campinas");
  assert.equal(m[3]!.title, "Chegou aos Estados Unidos");
  assert.equal(m[4]!.title, "Liberado na alfândega dos Estados Unidos");
  assert.equal(m[5]!.title, "Saiu para entrega");
  const done = shipmentMilestones({ ...base, events: [...events, ev("2026-01-09T14:00:00Z", "Delivered", "ORLANDO, FL, US")], step: "DELIVERED" });
  assert.equal(done[done.length - 1]!.key, "DELIVERED");
});

test("só a coleta enquanto a carga está em Londrina", () => {
  const m = shipmentMilestones({ ...base, step: "IN_TRANSIT", events: [
    ev("2026-01-05T22:00:00Z", "Shipment information sent to FedEx"),
    ev("2026-01-06T17:28:00Z", "Picked up", "LONDRINA, PR, BR"),
    ev("2026-01-06T20:52:00Z", "Left FedEx origin facility", "LONDRINA, PR, BR"),
  ] });
  assert.deepEqual(m.map((x) => x.key), ["PICKED_UP"]);
});

test("escala fora do Brasil antes do destino avisa a saída do país", () => {
  const m = shipmentMilestones({ ...base, step: "IN_TRANSIT", events: [
    ev("2026-01-06T17:28:00Z", "Picked up", "LONDRINA, PR, BR"),
    ev("2026-01-07T10:00:00Z", "In transit", "PANAMA, PA"),
  ] });
  assert.deepEqual(m.map((x) => x.key), ["PICKED_UP", "LEFT_BRAZIL"]);
});
