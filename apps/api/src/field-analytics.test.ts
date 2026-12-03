import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFieldAnalytics, thinTrack } from "./field-analytics";
import { daySummary, type GpsPoint, type Place } from "./field-day";

const t0 = Date.parse("2026-11-10T12:00:00Z");
const at = (min: number) => new Date(t0 + min * 60_000);
const stay = (p: { lat: number; lng: number }, from: number, to: number): GpsPoint[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ at: at(from + i), lat: p.lat, lng: p.lng, accuracy: 10, speed: null }));
const A = { lat: -23.31, lng: -51.16 };
const B = { lat: -23.32, lng: -51.17 };
const places: Place[] = [
  { id: "c1", name: "Cliente Um", lat: A.lat, lng: A.lng, kind: "CUSTOMER" },
  { id: "p1", name: "Prospect Um", lat: B.lat, lng: B.lng, kind: "PROSPECT" },
];

test("afina o trajeto mantendo começo e fim", () => {
  const path = Array.from({ length: 1000 }, (_, i) => [i, i] as [number, number]);
  const thin = thinTrack(path, 50);
  assert.equal(thin.length, 50);
  assert.deepEqual(thin[0], [0, 0]);
  assert.deepEqual(thin[49], [999, 999]);
  assert.equal(thinTrack(path.slice(0, 10), 50).length, 10);
});

test("painel do campo: dias, paradas, mapa e cobertura por cidade", () => {
  const points = [...stay(A, 0, 20), ...stay(B, 30, 45)];
  const summary = daySummary({ startedAt: at(0), endedAt: at(60), pausedMinutes: 0, points, places, orders: [{ customerId: "c1", amount: 500 }] });
  const now = new Date("2026-11-20T12:00:00Z");
  const data = buildFieldAnalytics({
    span: 7,
    seller: { userId: "u1", name: "Vendedor" },
    team: [{ userId: "u1", name: "Vendedor" }],
    days: [{ startedAt: at(0), summary }],
    customers: [
      { id: "c1", name: "Cliente Um", lat: A.lat, lng: A.lng, city: "Londrina", segment: null, lastOrderAt: new Date("2026-11-10T12:00:00Z") },
      { id: "c2", name: "Cliente Dois", lat: -23.4, lng: -51.9, city: "londrina ", segment: null, lastOrderAt: new Date("2026-09-01T12:00:00Z") },
    ],
    prospects: [{ id: "p1", name: "Prospect Um", lat: B.lat, lng: B.lng, city: "Cambé", segment: "POSTO" }],
    now,
  });
  assert.equal(data.days.length, 1);
  assert.equal(data.days[0]!.date, "2026-11-10");
  assert.equal(data.days[0]!.visits, 2);
  assert.equal(data.days[0]!.withOrder, 1);
  assert.equal(data.days[0]!.revenue, 500);
  assert.equal(data.stops.filter((s) => s.hadOrder).length, 1);
  assert.equal(data.tracks.length, 1);
  const c1 = data.places.find((p) => p.id === "c1")!;
  assert.equal(c1.visited, true);
  assert.equal(c1.daysSinceOrder, 10);
  assert.equal(data.places.find((p) => p.id === "c2")!.visited, false);
  const londrina = data.cities.find((c) => c.city === "Londrina")!;
  assert.deepEqual({ customers: londrina.customers, visited: londrina.customersVisited, overdue: londrina.overdueCustomers, revenue: londrina.revenue }, { customers: 2, visited: 1, overdue: 1, revenue: 500 });
  const cambe = data.cities.find((c) => c.city === "Cambé")!;
  assert.deepEqual([cambe.prospects, cambe.prospectsVisited], [1, 1]);
  assert.equal(data.cities[0]!.city, "Londrina", "cidade que mais vendeu vem primeiro");
});
