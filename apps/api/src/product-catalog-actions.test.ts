import assert from "node:assert/strict";
import test from "node:test";
import { ProductsRepository } from "./products.repository";

test("rename and discontinue preserve product identity and change no SKU, price or historical record", async () => {
  const repository = new ProductsRepository();
  const writes: any[] = [];
  Object.defineProperty(repository, "database", { value: { product: {
    findFirst: async (args: any) => { assert.deepEqual(args.where, { id: "p1", productLine: { companyId: "company-a" } }); return { id: "p1" }; },
    update: async (args: any) => { writes.push(args); return { id: "p1", ...args.data }; },
  } } });
  await repository.updateCatalogStatus("p1", { name: " Novo nome " }, "company-a");
  await repository.updateCatalogStatus("p1", { active: false }, "company-a");
  await repository.updateCatalogStatus("p1", { active: true }, "company-a");
  assert.deepEqual(writes.map(w => w.data), [{ name: "Novo nome" }, { active: false }, { active: true }]);
  assert.ok(writes.every(w => w.where.id === "p1"));
});

test("a product from another company cannot be changed", async () => {
  const repository = new ProductsRepository();
  Object.defineProperty(repository, "database", { value: { product: { findFirst: async () => null } } });
  await assert.rejects(repository.updateCatalogStatus("other", { active: false }, "company-a"), /não encontrado/);
});
