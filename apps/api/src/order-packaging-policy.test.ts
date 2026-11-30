import assert from "node:assert/strict";
import test from "node:test";
import { customerSuppliesPackaging, isSignaPackagingOrder, suppliedPackagingMaterials } from "./order-packaging-policy";
import type { Prisma } from "@bbos/database";

test("Signa direta e Signa com destinatário fiscal diferente recebem a mesma regra", () => {
  assert.equal(isSignaPackagingOrder("Signa Coffee"), true);
  assert.equal(isSignaPackagingOrder("Rodrigo", { name: "Signa Coffee", portalAccessLevel: "DISTRIBUTOR" }), true);
  assert.equal(isSignaPackagingOrder("Outro cliente"), false);
  assert.equal(isSignaPackagingOrder("Outra empresa", { name: "Signa Coffee", portalAccessLevel: "VIEWER" }), false);
});

test("embalagem Signa conserva quantidade e SKU, zera aquisição e mantém materiais da Bispo", () => {
  const materials = [
    { materialType: "PACKAGE", materialName: "Pacote 250g", quantity: 100, sku: "EPI-WLF-250", unitCost: 2.8 },
    { materialType: "LABEL", materialName: "Etiqueta Bispo", quantity: 100, sku: "ROTULO", unitCost: .1 },
  ];
  const result = suppliedPackagingMaterials(materials, true);
  assert.equal(result[0]!.unitCost, 0);
  assert.equal(result[0]!.quantity, 100);
  assert.equal(result[0]!.sku, "EPI-WLF-250");
  assert.match(result[0]!.materialName, /fornecida pela Signa/);
  assert.equal(result[1]!.unitCost, .1);
  assert.equal(result.reduce((s, i) => s + i.quantity * i.unitCost, 0), 10);
  assert.equal(materials[0]!.unitCost, 2.8);
  assert.deepEqual(suppliedPackagingMaterials(materials, false), materials);
});

test("regra é resolvida no servidor por item e empresa, sem confiar no formulário", async () => {
  let params: unknown[] = [];
  const tx = { $queryRawUnsafe: async (...args: unknown[]) => { params = args; return [{ supplied: true }]; } } as unknown as Prisma.TransactionClient;
  assert.equal(await customerSuppliesPackaging(tx, "empresa", "item"), true);
  assert.deepEqual(params.slice(1), ["item", "empresa"]);
  assert.match(String(params[0]), /i\."companyId"=\$2/);
  params = [];
  assert.equal(await customerSuppliesPackaging(tx, "empresa"), false);
  assert.deepEqual(params, []);
});
