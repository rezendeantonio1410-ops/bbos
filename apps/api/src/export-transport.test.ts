import assert from "node:assert/strict";
import test from "node:test";
import { parseTrackingCode, resolveExportShipment } from "./export-transport";

test("air shipment keeps origin, destination and tracking separate", () => {
  assert.deepEqual(
    resolveExportShipment({ mode: "air", origin: " Cidade A ", destination: "Cidade  B", trackingCode: "ab 123-45", incoterm: "cip" }),
    { mode: "AIR", modeLabel: "Aéreo", origin: "Cidade A", destination: "Cidade B", trackingCode: "AB 123-45" },
  );
});

test("air shipment rejects sea-only terms and suggests the right one", () => {
  const base = { origin: "A", destination: "B" };
  assert.throws(() => resolveExportShipment({ ...base, mode: "AIR", incoterm: "CIF" }), /use CIP/);
  assert.throws(() => resolveExportShipment({ ...base, mode: "ROAD", incoterm: "FOB" }), /use FCA/);
});

test("sea shipment accepts CIF and FOB", () => {
  const base = { origin: "A", destination: "B", mode: "SEA" };
  assert.equal(resolveExportShipment({ ...base, incoterm: "CIF" })?.mode, "SEA");
  assert.equal(resolveExportShipment({ ...base, incoterm: "FOB" })?.trackingCode, null);
});

test("requires origin and destination once a mode is chosen", () => {
  assert.throws(() => resolveExportShipment({ mode: "AIR", destination: "B", incoterm: "CIP" }), /origem/);
  assert.throws(() => resolveExportShipment({ mode: "AIR", origin: "A", incoterm: "CIP" }), /destino/);
});

test("older clients without a mode keep working", () => {
  assert.equal(resolveExportShipment({ incoterm: "FOB" }), null);
});

test("rejects unknown incoterm, mode or tracking code", () => {
  assert.throws(() => resolveExportShipment({ mode: "AIR", incoterm: "XYZ" }), /Incoterm inválido/);
  assert.throws(() => resolveExportShipment({ mode: "TRAIN", incoterm: "FCA" }), /Transporte/);
  assert.throws(() => parseTrackingCode("<script>"), /rastreio inválido/);
  assert.equal(parseTrackingCode("  "), null);
});
