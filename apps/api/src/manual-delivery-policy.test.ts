import assert from "node:assert/strict";
import { shipmentWasPosted } from "./manual-delivery-policy";

// Sem envio: nada foi postado.
assert.equal(shipmentWasPosted(null), false);
// Etiqueta comprada e pronta, sem postagem: pode entregar em mãos.
assert.equal(shipmentWasPosted({ status: "LABEL_READY" }), false);
assert.equal(shipmentWasPosted({ status: "PURCHASED", postedAt: null, carrierPostedAt: "" }), false);
// Ocorrência sem postagem (etiqueta anterior que nunca saiu): não conta como postado.
assert.equal(shipmentWasPosted({ status: "EXCEPTION" }), false);
// Já com a transportadora: bloqueia.
for (const status of ["POSTED", "SHIPPED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "in_transit"]) {
  assert.equal(shipmentWasPosted({ status }), true, status);
}
// Data de postagem no BBOS ou no Melhor Envio: bloqueia, qualquer que seja o status.
assert.equal(shipmentWasPosted({ status: "LABEL_READY", postedAt: new Date("2026-12-11T12:00:00Z") }), true);
assert.equal(shipmentWasPosted({ status: "EXCEPTION", carrierPostedAt: "2026-12-11 09:00:00" }), true);

console.log("manual-delivery-policy: ok");
