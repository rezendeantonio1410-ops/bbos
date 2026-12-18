import assert from "node:assert/strict";
import test from "node:test";
import { checkpointLabel, destinationZone, distanceKm, focusRotation, localClock, nightCenter, subsolarPoint } from "./export-globe";

test("sun sits over the tropics at the solstice and night is on the opposite side", () => {
  const noonUtc = new Date("2026-12-21T12:00:00Z");
  const [lon, lat] = subsolarPoint(noonUtc);
  assert.ok(Math.abs(lat + 23.4) < 1, `lat ${lat}`);
  assert.ok(Math.abs(lon) < 5, `lon ${lon}`);
  const [nLon, nLat] = nightCenter(noonUtc);
  assert.ok(Math.abs(nLat - 23.4) < 1);
  assert.ok(Math.abs(Math.abs(nLon) - 180) < 5);
});

test("destination clocks use the city's time zone", () => {
  assert.equal(destinationZone("US", "Orlando"), "America/New_York");
  const clock = localClock("America/Sao_Paulo", new Date("2026-12-18T15:30:00Z"));
  assert.equal(clock.time, "12:30");
});

test("carrier checkpoints read in Portuguese and distances are sensible", () => {
  assert.equal(checkpointLabel("Picked up"), "Coletado");
  const km = distanceKm([-51.16, -23.31], [-81.38, 28.54]);
  assert.ok(km > 6500 && km < 7000, `km ${km}`);
  const [rLon] = focusRotation([-51.16, -23.31], [-81.38, 28.54]);
  assert.ok(rLon > 50 && rLon < 80);
});
