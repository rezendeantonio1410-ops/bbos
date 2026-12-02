import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@bbos/database";
import { GreenCoffeePurchasesController } from "./green-coffee-purchases.controller";

function controller(create: (args: any) => Promise<any>, supplier: any = { id: "supplier", supplierType: "RURAL_PERSON" }) {
  const instance: any = Object.create(GreenCoffeePurchasesController.prototype);
  instance.sessionActor = async () => ({ companyId: "company" });
  instance.db = {
    supplier: { findFirst: async ({ where }: any) => {
      assert.deepEqual(where, { id: "supplier", companyId: "company" });
      return supplier;
    } },
    supplierOriginUnit: { create },
  };
  return instance as GreenCoffeePurchasesController;
}

test("duplicate farm returns actionable 409 without overwriting the existing farm", async () => {
  const duplicate = new Prisma.PrismaClientKnownRequestError("duplicate", { code: "P2002", clientVersion: "test", meta: { target: ["supplierId", "name"] } });
  let writes = 0;
  const api = controller(async () => { writes += 1; throw duplicate; });
  await assert.rejects(api.createOriginUnit("supplier", { name: "Sitio Ricardo", state: "PR" }, {}), (error: any) => error.getStatus() === 409 && /Já existe uma fazenda/.test(error.message));
  assert.equal(writes, 1);
});

test("new farm is persisted with trimmed name and correct supplier", async () => {
  const api = controller(async ({ data }) => {
    assert.equal(data.name, "Sitio Ricardo");
    assert.equal(data.supplierId, "supplier");
    assert.equal(data.originType, "FARM");
    return { id: "farm", ...data };
  });
  assert.equal((await api.createOriginUnit("supplier", { name: " Sitio Ricardo ", state: "PR" }, {})).id, "farm");
});

test("supplier from another company cannot receive a farm", async () => {
  const api = controller(async () => { assert.fail("must not write"); }, null);
  await assert.rejects(api.createOriginUnit("supplier", { name: "Sitio Ricardo", state: "PR" }, {}), (error: any) => error.getStatus() === 404);
});

test("non-duplicate database failures are not treated as an existing farm", async () => {
  const failure = new Error("database unavailable");
  const api = controller(async () => { throw failure; });
  await assert.rejects(api.createOriginUnit("supplier", { name: "Sitio Ricardo", state: "PR" }, {}), (error) => error === failure);
});
