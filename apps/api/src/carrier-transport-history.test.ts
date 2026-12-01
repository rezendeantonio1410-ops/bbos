import assert from "node:assert/strict";
import test from "node:test";
import { carrierTransportHistory } from "./carrier-transport-history";
const shipment = {
  externalId: "shipment-1",
  carrierName: "Jadlog",
  metadata: { authorization_code: "640146896" },
};
test("usa o código Jadlog e o mesmo provedor das amostras, sem enviar o identificador ME", async () => {
  const calls: any[] = [];
  const result: any = await carrierTransportHistory(
    shipment,
    { tracking: null },
    async (path, items) => {
      calls.push({ path, items });
      return {
        accepted: items.map((item) => ({
          ...item,
          track_info: {
            tracking: {
              providers: [
                {
                  events: [
                    {
                      time_iso: "2026-12-01T09:39:00-03:00",
                      description: "Coletado",
                      location: "CO ARACAJU",
                    },
                  ],
                },
              ],
            },
          },
        })),
      };
    },
    true,
  );
  assert.equal(calls[0].items[0].number, "640146896");
  assert.equal(calls[0].items[0].carrier, 101052);
  assert.equal(result.carrierTracking.entry.number, "640146896");
});
test("falha do provedor preserva o histórico anterior", async () => {
  const result: any = await carrierTransportHistory(
    shipment,
    {},
    async () => {
      throw new Error("offline");
    },
    true,
  );
  assert.equal(result.carrierTracking, undefined);
  assert.ok(result.carrierTrackingMessage);
});
test("rejeita transportadora diferente, consulta desligada e código ME", async () => {
  let calls = 0;
  const request = async () => {
    calls++;
    return {};
  };
  await carrierTransportHistory(
    { ...shipment, carrierName: "Outra" },
    {},
    request,
    true,
  );
  await carrierTransportHistory(shipment, {}, request, false);
  await carrierTransportHistory(
    shipment,
    { tracking: "ME262GU0IK0BR" },
    request,
    true,
  );
  assert.equal(calls, 0);
});
test("não reutiliza histórico de outra remessa e respeita limite de consulta", async () => {
  let calls = 0;
  const result = await carrierTransportHistory(
    {
      ...shipment,
      metadata: {
        ...shipment.metadata,
        carrierTracking: {
          number: "640146896",
          externalId: "shipment-1",
          checkedAt: new Date().toISOString(),
        },
      },
    },
    {},
    async () => {
      calls++;
      return {};
    },
    true,
  );
  assert.deepEqual(result, {});
  assert.equal(calls, 0);
});
