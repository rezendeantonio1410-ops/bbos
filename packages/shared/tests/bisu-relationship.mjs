import { test } from "node:test";
import assert from "node:assert/strict";
import { BISU_STAGES, mergeBisuInterests, bisuNeedsIntentQuestion, bisuEspressoRecommendation } from "../dist/bisu-relationship.js";

test("single relationship funnel", () => {
  assert.deepEqual(BISU_STAGES, ["attract", "connect", "understand", "delight", "win", "convert", "retain"]);
});
test("multiple interests and declared evidence survive inference", () => {
  assert.deepEqual(mergeBisuInterests([{interest:"home",evidence:"declared"}], [{interest:"home",evidence:"inferred"},{interest:"white_label",evidence:"declared"}]), [{interest:"home",evidence:"declared"},{interest:"white_label",evidence:"declared"}]);
});
test("clarify only when intent is not confirmed", () => {
  assert.equal(bisuNeedsIntentQuestion([]), true);
  assert.equal(bisuNeedsIntentQuestion([{interest:"home",evidence:"inferred"}]), true);
  assert.equal(bisuNeedsIntentQuestion([{interest:"white_label",evidence:"declared"}]), false);
});
test("espresso progression", () => {
  assert.equal(bisuEspressoRecommendation(), "Caramelo");
  assert.deepEqual(["entry","fruit","complex","challenge"].map(bisuEspressoRecommendation), ["Caramelo","Tangerina","Singular","Raros"]);
});
