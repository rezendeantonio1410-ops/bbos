import assert from "node:assert/strict";
import { test } from "node:test";
import { signaCommand } from "./signa-command";

const stages = [
  ["Aguardando aceite", ["DRAFT"]], ["Pedido aceito", ["CONFIRMED"]], ["Em produção", ["IN_PRODUCTION"]], ["Embalado", ["PICKING"]],
  ["Pronto para faturamento", ["READY_TO_SHIP"]], ["Faturado", ["INVOICED"]], ["Enviado / retirado", ["SHIPPED"]], ["Concluído", ["DELIVERED"]], ["Cancelado", ["CANCELLED"]],
].map(([label, s]) => ({ label: label as string, match: (x: string) => (s as string[]).includes(x) }));
const now = new Date("2026-12-02T15:00:00Z");
const o = (id: string, status: string, orderedAt: string, extra: object = {}) => ({ id, code: id, status, totalAmount: 1000, volumeKg: 10, orderedAt, customerName: "Distribuidor", ...extra });

test("compara o mês com o MESMO período do mês anterior", () => {
  const c = signaCommand([o("a", "DELIVERED", "2026-12-01T12:00:00Z"), o("b", "DELIVERED", "2026-11-02T12:00:00Z"), o("c", "DELIVERED", "2026-11-20T12:00:00Z")], stages, now);
  assert.equal(c.month.value, 1000);
  assert.equal(c.prevSame.value, 1000);
  assert.equal(c.deltaValue, 0);
});

test("pagamentos vencidos, a vencer em 7 dias e frase da BISU", () => {
  const c = signaCommand([
    o("a", "INVOICED", "2026-11-01T12:00:00Z", { receivableStatus: "OPEN", openAmount: 500, dueDate: "2026-11-30", invoiceStatus: "AUTHORIZED" }),
    o("b", "SHIPPED", "2026-11-25T12:00:00Z", { receivableStatus: "OPEN", openAmount: 300, dueDate: "2026-12-05" }),
    o("x", "CANCELLED", "2026-12-01T12:00:00Z"),
  ], stages, now);
  assert.equal(c.pay.overdueCount, 1);
  assert.equal(c.pay.soon.length, 1);
  assert.equal(c.readyToShip.length, 1);
  assert.equal(c.waiting?.label, "Faturado");
  assert.match(c.bisu, /^1 boleto vencido/);
  assert.equal(c.journey.length, 8);
});
