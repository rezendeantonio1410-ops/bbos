import assert from "node:assert/strict";
import test from "node:test";
import { buildDestinations, cityCoords, destinationNote, normalizeName } from "./export-map";

test("cities are found in Portuguese, Italian or English, with or without accents", () => {
  assert.deepEqual(cityCoords("Florença"), [11.25, 43.77]);
  assert.deepEqual(cityCoords("Firenze"), [11.25, 43.77]);
  assert.deepEqual(cityCoords("Shenzhen"), [114.06, 22.54]);
  assert.deepEqual(cityCoords("Nova Iorque"), [-74.01, 40.71]);
  assert.equal(cityCoords("Cidade que não existe"), null);
  assert.equal(cityCoords(null), null);
  assert.equal(normalizeName("HainanLaoyouqian International Trade Co., Ltd."), normalizeName("Hainan Laoyouqian International Trade Co., Ltd."));
});

test("destinations of 26/11: Shenzhen with a sample and an order, Florence with a sample", () => {
  const buyers = [
    { id: "h", name: "Hainan Laoyouqian International Trade Co., Ltd.", country: "CN", city: "Shenzhen" },
    { id: "d", name: "D612 Coffee Roasters", country: "IT", city: "Florença" },
    { id: "x", name: "Sem movimento", country: "JP", city: "Tokyo" },
  ];
  const destinations = buildDestinations({
    buyers,
    samples: [{ buyerId: "h", status: "SENT" }, { buyerId: "d", status: "SENT" }],
    contracts: [{ buyerId: "d", status: "CANCELLED" }],
    orders: [{ customer: { name: "HainanLaoyouqian International Trade Co., Ltd." }, status: "INVOICED" }, { customer: { name: "Cliente do Brasil" }, status: "INVOICED" }],
  });
  assert.equal(destinations.length, 2);
  const shenzhen = destinations.find((d) => d.country === "CN")!;
  assert.equal(shenzhen.samplesOnTheWay, 1);
  assert.equal(shenzhen.deals, 1);
  assert.equal(destinationNote(shenzhen), "1 amostra a caminho · 1 negócio");
  const florence = destinations.find((d) => d.country === "IT")!;
  assert.equal(florence.deals, 0);
  assert.deepEqual(florence.coords, [11.25, 43.77]);
});

test("a city outside the table keeps no coordinates (the map uses the country center)", () => {
  const [only] = buildDestinations({
    buyers: [{ id: "a", name: "Café Andino", country: "CL", city: "Valparaíso" }],
    samples: [{ buyerId: "a", status: "DELIVERED" }],
    contracts: [],
    orders: [],
  });
  assert.equal(only!.coords, null);
  assert.equal(destinationNote(only!), "1 entregue");
});

test("envio de exportação com rastreio aparece no destino e avança a rota a cada ponto", async () => {
  const { routeProgress, shipmentNote } = await import("./export-map");
  const buyers = [{ id: "b1", name: "Comprador Teste", country: "US", city: "Orlando" }];
  const shipment = {
    orderId: "o1", code: "B-2026-000001", customerName: "Comprador Teste", buyerId: "b1", trackingCode: "1234 5678 9012",
    carrier: "FEDEX", trackingUrl: null, stage: "IN_TRANSIT" as const, shippedAt: null, events: [] as Array<{ at: string; description: string; location: string | null }>,
  };
  const [orlando] = buildDestinations({ buyers, samples: [], contracts: [{ buyerId: "b1", status: "SIGNED" }], orders: [], shipments: [shipment] });
  assert.equal(orlando!.shipments.length, 1);
  assert.equal(destinationNote(orlando!), "1 negócio · em trânsito (FedEx)");
  assert.equal(shipmentNote({ ...shipment, stage: null, carrier: null }), "aguardando embarque");
  const before = routeProgress(shipment);
  const after = routeProgress({ ...shipment, events: [{ at: "2026-01-01T10:00:00Z", description: "Departed", location: null }] });
  assert.ok(after > before);
  assert.ok(routeProgress({ ...shipment, events: Array.from({ length: 50 }, () => ({ at: "", description: "x", location: null })) }) < routeProgress({ ...shipment, stage: "CUSTOMS" }));
  assert.equal(routeProgress({ ...shipment, stage: "DELIVERED" }), 1);
  const delivered = buildDestinations({ buyers, samples: [], contracts: [], orders: [], shipments: [{ ...shipment, stage: "DELIVERED" }] });
  assert.equal(destinationNote(delivered[0]!), "envio entregue");
});

test("a carga fica onde a transportadora a viu por último", async () => {
  const { shipmentPosition, placeLabel, ORIGIN } = await import("./export-map");
  const dest = { country: "US", coords: [-81.38, 28.54] as [number, number] };
  const events = [
    { at: "2026-01-05T22:16:00Z", description: "Shipment information sent", location: null },
    { at: "2026-01-06T17:28:00Z", description: "Picked up", location: "LONDRINA, PR, BR" },
  ];
  const inLondrina = shipmentPosition({ stage: "IN_TRANSIT", events }, dest);
  assert.deepEqual(inLondrina.coords, ORIGIN.coords);
  assert.equal(inLondrina.place, "Londrina, PR");
  const inMemphis = shipmentPosition({ stage: "IN_TRANSIT", events: [...events, { at: "2026-01-07T08:00:00Z", description: "At local facility", location: "MEMPHIS, TN, US" }] }, dest);
  assert.deepEqual(inMemphis.coords, [-90.05, 35.15]);
  assert.equal(shipmentPosition({ stage: "DELIVERED", events }, dest).coords, dest.coords);
  assert.equal(shipmentPosition({ stage: "IN_TRANSIT", events: [events[0]!] }, dest).estimated, true);
  assert.equal(placeLabel("SAO PAULO, SP, BR"), "Sao Paulo, SP");
});
