import assert from "node:assert/strict";
import test from "node:test";
import { MelhorEnvioShipmentService } from "./melhor-envio-shipment.service";

function service(shipment: any) {
  const calls: any[] = [];
  const s = new MelhorEnvioShipmentService(
    {} as never,
    {} as never,
    {} as never,
  );
  Object.defineProperty(s, "database", {
    value: {
      $queryRawUnsafe: async (...args: any[]) => {
        calls.push(args);
        return shipment ? [shipment] : [];
      },
      $executeRawUnsafe: async (...args: any[]) => {
        calls.push(args);
        return 1;
      },
    },
  });
  return { s, calls };
}
test("consulta remessa por empresa e pedido, sem emitir etiqueta ou notificação", async () => {
  const { s, calls } = service({ id: "shipment", externalId: "remote" });
  const requested: string[] = [];
  Object.defineProperty(s, "request", {
    value: async (_company: string, path: string) => {
      requested.push(path);
      return path === "/me/shipment/tracking"
        ? { remote: { status: "received", posted_at: null } }
        : { received_at: "2026-11-30 19:53:00" };
    },
  });
  await s.refreshTransportDetails("company", "order");
  assert.deepEqual(calls[0].slice(1), ["company", "order"]);
  assert.deepEqual(requested.sort(), [
    "/me/orders/remote",
    "/me/shipment/tracking",
  ]);
  const snapshot = JSON.parse(calls[1][3]);
  assert.equal(snapshot.tracking_snapshot.status, "received");
  assert.ok(snapshot.trackingDetailsCheckedAt);
  assert.ok(!calls[1][0].includes("status="));
});
test("erro do provedor não apaga os dados anteriores", async () => {
  const { s, calls } = service({ id: "shipment", externalId: "remote" });
  Object.defineProperty(s, "request", {
    value: async () => {
      throw new Error("offline");
    },
  });
  await assert.rejects(
    s.refreshTransportDetails("company", "order"),
    /offline/,
  );
  assert.equal(calls.length, 1);
});
test("atualizações repetidas respeitam a janela de consulta de 30 segundos", async () => {
  const { s, calls } = service({
    externalId: "remote",
    metadata: { trackingDetailsCheckedAt: new Date().toISOString() },
  });
  Object.defineProperty(s, "request", {
    value: () => {
      throw new Error("não deve consultar");
    },
  });
  await s.refreshTransportDetails("company", "order");
  assert.equal(calls.length, 1);
});
