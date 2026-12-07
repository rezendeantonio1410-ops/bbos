import assert from "node:assert/strict";
import test from "node:test";
import { formatPlanningNumber, parsePlanningNumber } from "./planning-number";

test("planning fields retain cents and margin decimals after focus/blur", () => {
  for (const value of [53.8, 152.67, 7251.69, 0, -2.5, 1000000.25]) {
    assert.equal(parsePlanningNumber(formatPlanningNumber(value)), value);
  }
  assert.equal(parsePlanningNumber("53.8"), 53.8);
  assert.equal(parsePlanningNumber("7.251,69"), 7251.69);
  assert.equal(parsePlanningNumber(" 1 234,56 "), 1234.56);
});

test("invalid or incomplete input cannot overwrite a planning premise", () => {
  for (const text of ["", " ", "1,2,3", "NaN", "Infinity", "1.2.3", "abc", "-"]) {
    assert.equal(parsePlanningNumber(text), null);
  }
});
