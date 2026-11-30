import assert from "node:assert/strict";
import test from "node:test";
import { nextSignaStage } from "./signa-operational-flow";
import { SalesOrdersService } from "./sales-orders.service";
import { RoleAccessGuard } from "./role-access.guard";

const actor = { id: "bispo-user", name: "Operador Bispo" };
function fixture(overrides: Record<string, unknown> = {}, reserved = 100) {
  const order: any = {
    id: "order", companyId: "company", status: "IN_PRODUCTION", signaOperationalStage: "ACCEPTED",
    expectedDeliveryDate: new Date("2026-12-05T00:00:00Z"),
    customer: { name: "Signa Coffee", taxId: "52998224725", postalCode: "86027750", address: "Rua Exemplo", addressNumber: "100", district: "Centro", city: "Londrina", state: "PR" },
    createdByStorefrontPartner: { name: "Signa Coffee", portalAccessLevel: "DISTRIBUTOR" },
    items: [{ id: "item", quantity: 100, productVariant: { product: { productLine: { code: "EPICOS" } } }, reservations: [{ quantity: 100, status: "ACTIVE" }], greenCoffeeSalesReservations: [] }],
    ...overrides,
  };
  const writes: any[] = [];
  let rolledBack = false;
  const tx: any = {
    $queryRaw: async () => [{ id: order.id }],
    $queryRawUnsafe: async () => [],
    $executeRawUnsafe: async (...args: any[]) => { writes.push(args); return 1; },
    salesOrder: { findFirst: async () => order, update: async ({ data }: any) => { writes.push(data); return { ...order, ...data }; } },
    inventoryReservation: { findMany: async () => [{ salesOrderItemId: "item", quantity: reserved }], count: async () => 1 },
    greenCoffeeSalesReservation: { findMany: async () => [] },
    warehouse: { findFirst: async () => ({ id: "warehouse" }) },
  };
  const service: any = Object.create(SalesOrdersService.prototype);
  service.customerLifecycle = { record: async () => null };
  service.database = { $transaction: async (run: any) => { try { return await run(tx); } catch (e) { rolledBack = true; throw e; } } };
  service.allocateRoastedWipForOrder = async () => {};
  service.allocateGreenCoffeeForOrder = async () => {};
  return { service, tx, order, writes, rolledBack: () => rolledBack };
}

test("etapas não podem pular aceite, produção ou embalagem", () => {
  assert.equal(nextSignaStage("IN_PRODUCTION", "ACCEPTED", "START_PRODUCTION"), "PRODUCING");
  assert.equal(nextSignaStage("IN_PRODUCTION", "PRODUCING", "CONFIRM_PACKED"), "PACKED");
  assert.equal(nextSignaStage("PICKING", "PACKED", "RELEASE_INVOICE"), "READY_INVOICE");
  assert.throws(() => nextSignaStage("DRAFT", null, "START_PRODUCTION"));
  assert.throws(() => nextSignaStage("IN_PRODUCTION", "ACCEPTED", "CONFIRM_PACKED"));
  assert.throws(() => nextSignaStage("IN_PRODUCTION", "PRODUCING", "RELEASE_INVOICE"));
  assert.equal(nextSignaStage("PICKING", null, "START_PRODUCTION"), "PRODUCING");
});

test("aceite exige previsão e persiste etapa sem declarar produção ou embalagem concluídas", async () => {
  const missing = fixture({ status: "DRAFT", expectedDeliveryDate: null, signaOperationalStage: null });
  await assert.rejects(missing.service.confirm("company", "order", actor), /previsão/);
  assert.equal(missing.writes.length, 0);
  const valid = fixture({ status: "DRAFT", signaOperationalStage: null });
  const result = await valid.service.confirm("company", "order", actor);
  assert.equal(result.automaticPackaging.advanced, false);
  assert.ok(valid.writes.some(w => w.signaOperationalStage === "ACCEPTED"));
  assert.ok(!valid.writes.some(w => w.signaOperationalStage === "PRODUCING" || w.status === "READY_TO_SHIP"));
});

test("iniciar produção registra etapa, responsável e previsão na mesma transação", async () => {
  const f = fixture();
  const result = await f.service.advanceSignaOperation("company", "order", "START_PRODUCTION", actor);
  assert.equal(result.signaOperationalStage, "PRODUCING");
  assert.ok(f.writes.some(w => w.signaOperationalStage === "PRODUCING"));
  const event = f.writes.find(w => Array.isArray(w) && String(w[0]).includes('"SalesOrderCustomerEvent"'));
  assert.ok(event);
  assert.match(event[6], /Operador Bispo.*05\/12\/2026/);
  assert.equal(JSON.parse(event[7]).actorId, actor.id);
});

test("liberação fiscal exige estoque reservado completo e cadastro fiscal", async () => {
  const insufficient = fixture({ status: "PICKING", signaOperationalStage: "PACKED" }, 99);
  await assert.rejects(insufficient.service.advanceSignaOperation("company", "order", "RELEASE_INVOICE", actor), /quantidades/);
  assert.equal(insufficient.writes.length, 0);
  const invalid = fixture({ status: "PICKING", signaOperationalStage: "PACKED", customer: { name: "Signa Coffee" } });
  await assert.rejects(invalid.service.advanceSignaOperation("company", "order", "RELEASE_INVOICE", actor), /cadastro fiscal/);
  const valid = fixture({ status: "PICKING", signaOperationalStage: "PACKED" });
  assert.equal((await valid.service.advanceSignaOperation("company", "order", "RELEASE_INVOICE", actor)).status, "READY_TO_SHIP");
});

test("rotina automática não confirma embalagem física da Signa", async () => {
  const f = fixture({ signaOperationalStage: "PRODUCING" });
  const result = await f.service.automaticallyPackageReadyOrder("company", "order");
  assert.equal(result.advanced, false);
  assert.equal(result.reason, "WAITING_MANUAL_PACKAGING_CONFIRMATION");
  assert.equal(f.writes.length, 0);
});

test("amostras preservam o fluxo operacional próprio", async () => {
  const f = fixture({ orderType: "SAMPLE", signaOperationalStage: null });
  const result = await f.service.automaticallyPackageReadyOrder("company", "order");
  assert.equal(result.advanced, true);
  assert.ok(f.writes.some(w => w.status === "READY_TO_SHIP"));
  assert.ok(!f.writes.some(w => w.signaOperationalStage));
});

test("falta de torrado na confirmação manual aborta a transação", async () => {
  const f = fixture({ signaOperationalStage: "PRODUCING" });
  f.tx.$queryRawUnsafe = async () => [{ id: "bulk", salesOrderItemId: "item", requestedKg: 25, reservedKg: .25, packageQuantity: 100, status: "PARTIAL" }];
  await assert.rejects(f.service.advanceSignaOperation("company", "order", "CONFIRM_PACKED", actor), /café torrado reservado/);
  assert.equal(f.rolledBack(), true);
  assert.equal(f.writes.length, 0);
});

test("confirmar embalado mantém liberação de NF-e como próxima ação separada", async () => {
  const f = fixture({ signaOperationalStage: "PRODUCING" });
  const result = await f.service.advanceSignaOperation("company", "order", "CONFIRM_PACKED", actor);
  assert.equal(result.signaOperationalStage, "PACKED");
  assert.ok(f.writes.some(w => w.status === "PICKING" && w.signaOperationalStage === "PACKED"));
  assert.ok(!f.writes.some(w => w.status === "READY_TO_SHIP"));
});

test("repetir confirmação de embalagem não repete movimentações", async () => {
  const f = fixture({ status: "PICKING", signaOperationalStage: "PACKED" });
  assert.equal((await f.service.advanceSignaOperation("company", "order", "CONFIRM_PACKED", actor)).signaOperationalStage, "PACKED");
  assert.equal(f.writes.length, 0);
});

test("fluxo operacional não pode ser aplicado a pedido de outra conta", async () => {
  const f = fixture({ customer: { name: "Outra empresa" }, createdByStorefrontPartner: null });
  await assert.rejects(f.service.advanceSignaOperation("company", "order", "START_PRODUCTION", actor), /exclusivo/);
  assert.equal(f.writes.length, 0);
});

test("parceiro e vendedor não podem operar etapas da produção", () => {
  const guard = new RoleAccessGuard({ getAllAndOverride: () => false } as never);
  class SalesOrdersController {}
  function signaOperation() {}
  const context = (role: string) => ({ getClass: () => SalesOrdersController, getHandler: () => signaOperation, switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }) }) as never;
  for (const role of ["ADMIN", "EXECUTIVE", "INDUSTRIAL"]) assert.equal(guard.canActivate(context(role)), true);
  for (const role of ["PARTNER", "SALES", "FINANCE"]) assert.throws(() => guard.canActivate(context(role)));
});
