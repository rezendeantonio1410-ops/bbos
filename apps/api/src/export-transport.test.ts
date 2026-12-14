import assert from "node:assert/strict";
import test from "node:test";
import { resolveExportTransport } from "./export-transport";

test("air shipment accepts CIP and keeps the route", () => {
  assert.deepEqual(
    resolveExportTransport({ mode: "air", route: " Aéreo · Origem A → Destino B ", incoterm: "cip" }),
    { mode: "AIR", route: "Aéreo · Origem A → Destino B" },
  );
});

test("air shipment rejects sea-only terms and suggests the right one", () => {
  assert.throws(() => resolveExportTransport({ mode: "AIR", incoterm: "CIF" }), /use CIP/);
  assert.throws(() => resolveExportTransport({ mode: "ROAD", incoterm: "FOB" }), /use FCA/);
});

test("sea shipment accepts CIF and FOB", () => {
  assert.equal(resolveExportTransport({ mode: "SEA", incoterm: "CIF" }).mode, "SEA");
  assert.equal(resolveExportTransport({ mode: "SEA", incoterm: "FOB" }).mode, "SEA");
});

test("older clients without a mode keep working", () => {
  assert.deepEqual(resolveExportTransport({ incoterm: "FOB" }), { mode: null, route: null });
});

test("rejects unknown incoterm or mode", () => {
  assert.throws(() => resolveExportTransport({ mode: "AIR", incoterm: "XYZ" }), /Incoterm inválido/);
  assert.throws(() => resolveExportTransport({ mode: "TRAIN", incoterm: "FCA" }), /Transporte/);
});
