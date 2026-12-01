import assert from "node:assert/strict";
import test from "node:test";
import { transportDetails } from "./transport-details";

test("mostra as datas reais do envio do site sem inventar coleta, local ou entrega", () => {
  const result = transportDetails(
    {
      externalId: "current",
      metadata: {
        tracking_snapshot: {
          status: "received",
          created_at: "2026-11-30 01:01:37",
          generated_at: "2026-11-30 01:01:40",
          posted_at: null,
          delivered_at: null,
        },
        trackingDetailsCheckedAt: "2026-12-01T18:00:00Z",
      },
    },
    [
      {
        eventType: "RECEIVED",
        title: "Recebido no ponto",
        detail: "Volume recebido",
        source: "CARRIER",
        occurredAt: "2026-11-30T19:53:00Z",
        metadata: { externalId: "current", location: "CO LONDRINA 01" },
      },
    ],
  );
  assert.equal(result.events.length, 3);
  assert.equal(result.events[0]!.location, "CO LONDRINA 01");
  assert.equal(result.events[2]!.occurredAt, "2026-11-30T01:01:37.000Z");
  assert.ok(!result.events.some((e) => e.eventType === "DELIVERED"));
  assert.equal(result.coverage, "LABEL_LIFECYCLE");
});
test("não mistura remessa anterior entregue com reexpedição", () => {
  const result = transportDetails(
    { externalId: "new", createdAt: "2026-12-01T15:00:00Z" },
    [
      {
        eventType: "DELIVERED",
        title: "Entregue",
        occurredAt: "2026-11-30T15:00:00Z",
        metadata: { externalId: "old" },
      },
    ],
  );
  assert.deepEqual(result.events, []);
});
test("descarta datas inválidas e não usa prazo em dias como data prevista", () => {
  const result = transportDetails({
    metadata: { delivery_max: 4, tracking_snapshot: { posted_at: "invalid" } },
  });
  assert.deepEqual(result.events, []);
  assert.equal(result.estimatedDeliveryAt, null);
});

test("preserva datas Date retornadas pelo PostgreSQL", () => {
  const result = transportDetails({ externalId: "current" }, [
    {
      eventType: "RECEIVED",
      title: "Recebido no ponto",
      occurredAt: new Date("2026-11-30T19:53:00Z"),
      metadata: { externalId: "current" },
    },
  ]);
  assert.equal(result.events[0]?.occurredAt, "2026-11-30T19:53:00.000Z");
});

test("inclui movimentações e locais do mesmo rastreio 17TRACK das amostras", () => {
  const result = transportDetails({externalId:"current",metadata:{carrierTracking:{externalId:"current",checkedAt:"2026-12-01T15:00:00Z",entry:{track_info:{latest_status:{status:"InTransit"},tracking:{providers:[{events:[{time_iso:"2026-12-01T09:39:00-03:00",description:"Seu pacote foi coletado",location:"CO ARACAJU"}]}]}}}}}});
  assert.equal(result.coverage,"CARRIER_EVENTS");
  assert.equal(result.events[0]?.location,"CO ARACAJU");
  assert.equal(result.events[0]?.source,"17TRACK");
  assert.equal(result.progressStatus,"IN_TRANSIT");
});
