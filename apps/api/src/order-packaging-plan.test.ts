import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildPackagingPlan, type PackagingItemRow, type PackagingOpRow } from "./order-packaging-plan";

const item: PackagingItemRow = {
  salesOrderItemId: "i1", productVariantId: "v-wl", productName: "White Label Frutado", sku: "WL-250", quantity: 100, packageWeightG: 250,
  coffeeProductId: "frutado", coffeeName: "Frutado", lineName: "Épicos", reservedUnits: 0, finishedAvailable: 0,
};
const op = (over: Partial<PackagingOpRow>): PackagingOpRow => ({
  id: "op", code: "OP-1", status: "COMPLETED", coffeeProductId: "frutado", plannedKg: 30, greenInputKg: 30, reservedGreenKg: 30, roastedKg: 25.2, packedKg: 0, wipKg: 0, ...over,
});

test("sem torra do mesmo café: pede torra com sugestão de café verde", () => {
  const [plan] = buildPackagingPlan([item], [op({ id: "x", coffeeProductId: "singular", wipKg: 40 })]);
  assert.equal(plan!.state, "NEEDS_ROAST");
  assert.equal(plan!.requiredKg, 25);
  assert.equal(plan!.suggestedGreenKg, 29); // 25 kg torrado ÷ (1 − 13% de quebra) = 28,7 → 29 kg de verde
  assert.equal(plan!.coffeeName, "Frutado");
});

test("torra pronta e ainda não embalada atende o pedido", () => {
  const [plan] = buildPackagingPlan([item], [op({ status: "ROASTED", roastedKg: 25.2 })]);
  assert.equal(plan!.state, "READY");
  assert.deepEqual(plan!.readyOp, { id: "op", code: "OP-1", kind: "ROASTED", availableKg: 25.2 });
});

test("torra já usada em outros pedidos não aparece como pronta", () => {
  const used = buildPackagingPlan([item], [op({ status: "ROASTED", roastedKg: 42.5, wipConsumedKg: 42.5 })])[0]!;
  assert.equal(used.state, "NEEDS_ROAST");
  assert.equal(used.readyOp, null);
  assert.equal(used.roastingOp, null);
  const partly = buildPackagingPlan([item], [op({ status: "ROASTED", roastedKg: 42.5, wipConsumedKg: 10, wipKg: 32.5 })])[0]!;
  assert.equal(partly.readyOp, null);
});

test("saldo torrado de OP concluída atende; saldo pequeno não", () => {
  assert.equal(buildPackagingPlan([item], [op({ wipKg: 26 })])[0]!.readyOp?.kind, "WIP");
  const short = buildPackagingPlan([item], [op({ wipKg: 5.25 })])[0]!;
  assert.equal(short.state, "NEEDS_ROAST");
  assert.equal(short.bestAvailableKg, 5.25);
});

test("torra planejada aparece como em andamento", () => {
  const [plan] = buildPackagingPlan([item], [op({ status: "RESERVED", greenInputKg: 0, roastedKg: 0 })]);
  assert.equal(plan!.state, "ROASTING");
  assert.equal(plan!.roastingOp?.code, "OP-1");
});

test("já reservado ou em estoque não pede torra", () => {
  assert.equal(buildPackagingPlan([{ ...item, reservedUnits: 100 }], [])[0]!.state, "PACKED");
  assert.equal(buildPackagingPlan([{ ...item, finishedAvailable: 120 }], [])[0]!.state, "FROM_STOCK");
});

test("rota usa o mesmo café-base e não grava nada", () => {
  const source = readFileSync(join(__dirname, "production.controller.ts"), "utf8");
  const start = source.indexOf('@Get("sales-orders/:id/packaging-plan")');
  assert.ok(start > 0);
  const ends = ["@Get(", "@Post("].map((marker) => source.indexOf(marker, start + 10)).filter((index) => index > 0);
  const body = source.slice(start, Math.min(...ends));
  assert.match(body, /baseCoffeeProductId/);
  assert.doesNotMatch(body, /UPDATE|INSERT|\$executeRaw/);
});

test("saldo da linha Épicos atende Frutado mesmo sem OP do perfil exato", () => {
  const [plan] = buildPackagingPlan([{ ...item, lineCode: "EPICOS", lineAvailableKg: 30 }], [op({ coffeeProductId: "outro-epico", wipKg: 30 })]);
  assert.equal(plan!.state, "LINE_STOCK");
  assert.equal(plan!.requiredKg, 25);
  assert.equal(plan!.suggestedGreenKg, 0);
  assert.equal(plan!.readyOp, null);
});

test("saldo reservado para o próprio item conta, saldo reservado a terceiros não", () => {
  const own = { ...item, lineCode: "EPICOS", lineAvailableKg: 0, lineReservedForItemKg: 25 };
  assert.equal(buildPackagingPlan([own], [])[0]!.state, "LINE_STOCK");
  assert.equal(buildPackagingPlan([{ ...own, lineReservedForItemKg: 0 }], [op({ wipKg: 40 })])[0]!.state, "NEEDS_ROAST");
});

test("dois itens da mesma linha não reutilizam o mesmo saldo livre", () => {
  const first = { ...item, lineCode: "EPICOS", lineAvailableKg: 30 };
  const second = { ...first, salesOrderItemId: "i2" };
  const plan = buildPackagingPlan([first, second], []);
  assert.equal(plan[0]!.state, "LINE_STOCK");
  assert.equal(plan[1]!.state, "NEEDS_ROAST");
  assert.equal(plan[1]!.lineAvailableKg, 5);
});

test("saldo insuficiente da linha continua pedindo reposição", () => {
  const [plan] = buildPackagingPlan([{ ...item, lineCode: "EPICOS", lineAvailableKg: 10 }], []);
  assert.equal(plan!.state, "NEEDS_ROAST");
  assert.equal(plan!.bestAvailableKg, 10);
});

test("troca de linha só neste item: usa o saldo da linha escolhida e ignora torras do café original", () => {
  const swapped = { ...item, lineCode: "GOURMET", lineName: "Gourmet", originalLineName: "Clássicos", substitutedByName: "Diretoria", lineAvailableKg: 0, lineReservedForItemKg: 25 };
  const [plan] = buildPackagingPlan([swapped], [op({ status: "ROASTED", roastedKg: 30 })]);
  assert.equal(plan!.state, "LINE_STOCK");
  assert.equal(plan!.lineName, "Gourmet");
  assert.equal(plan!.originalLineName, "Clássicos");
  assert.equal(plan!.readyOp, null);
});

test("troca de linha: só a diretoria, nunca depois de embalar, e a reserva automática respeita a linha escolhida", () => {
  const controller = readFileSync(join(__dirname, "production.controller.ts"), "utf8");
  const endpoint = controller.slice(controller.indexOf('@Post("sales-orders/:id/items/:itemId/roasted-line")'));
  assert.match(endpoint, /\["ADMIN", "EXECUTIVE"\]\.includes\(String\(actor\.role\)\)/);
  assert.match(endpoint, /"consumedKg">0/);
  assert.match(endpoint, /\["CONFIRMED", "IN_PRODUCTION"\]/);
  assert.match(endpoint, /"sourceProductLineId"=\$3/);
  const service = readFileSync(join(__dirname, "sales-orders.service.ts"), "utf8");
  assert.match(service, /COALESCE\(\$3::text,target_product\."productLineId"\)/);
  assert.match(service, /reservation\.sourceProductLineId \?\? null/);
});
