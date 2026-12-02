import assert from "node:assert/strict";
import { test } from "node:test";
import { parseQuantityCorrection, planQuantityCorrection } from "./sales-order-quantity-correction";

const items = [
  { id: "a", quantity: 5, unitPrice: 53, discount: 0, totalAmount: 265, pickedQuantity: 5 },
  { id: "b", quantity: 14, unitPrice: 42, discount: 0, totalAmount: 588, pickedQuantity: 14 },
];

test("reduz as quantidades para bater com a nota e calcula a diferença", () => {
  const plan = planQuantityCorrection(items, parseQuantityCorrection({ reason: "Lançamento errado; NF-e saiu com 1 de cada.", items: [{ itemId: "a", quantity: 1 }, { itemId: "b", quantity: 1 }] }));
  assert.equal(plan.amountDelta, 758);
  assert.equal(plan.grossDelta, 758);
  assert.deepEqual(plan.items.map((i) => [i.after, i.totalAmount, i.delta, i.pickedQuantity]), [[1, 53, 4, 1], [1, 42, 13, 1]]);
});

test("desconto do item acompanha a nova quantidade", () => {
  const plan = planQuantityCorrection([{ id: "a", quantity: 4, unitPrice: 50, discount: 20, totalAmount: 180, pickedQuantity: 0 }], { reason: "x".repeat(10), items: [{ itemId: "a", quantity: 2 }] });
  assert.equal(plan.items[0]!.discount, 10);
  assert.equal(plan.items[0]!.totalAmount, 90);
  assert.equal(plan.amountDelta, 90);
});

test("não aumenta quantidade, não aceita item de outro pedido nem correção vazia", () => {
  assert.throws(() => planQuantityCorrection(items, { reason: "x".repeat(10), items: [{ itemId: "a", quantity: 6 }] }), /só reduz/);
  assert.throws(() => planQuantityCorrection(items, { reason: "x".repeat(10), items: [{ itemId: "z", quantity: 1 }] }), /não pertence/);
  assert.throws(() => planQuantityCorrection(items, { reason: "x".repeat(10), items: [{ itemId: "a", quantity: 5 }] }), /iguais/);
});

test("exige motivo e quantidades inteiras positivas", () => {
  assert.throws(() => parseQuantityCorrection({ reason: "curto", items: [{ itemId: "a", quantity: 1 }] }), /motivo/);
  assert.throws(() => parseQuantityCorrection({ reason: "x".repeat(10), items: [{ itemId: "a", quantity: 0 }] }), /pelo menos 1/);
  assert.throws(() => parseQuantityCorrection({ reason: "x".repeat(10), items: [{ itemId: "a", quantity: 1 }, { itemId: "a", quantity: 1 }] }), /repetido/);
});
