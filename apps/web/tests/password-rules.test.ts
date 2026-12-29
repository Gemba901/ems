import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluatePassword } from "../lib/auth/password-rules";

test("length is required even when every character check passes", () => {
  const result = evaluatePassword("Ab1!xyz"); // 7 characters
  assert.equal(result.longEnough, false);
  assert.equal(result.acceptable, false);
});

test("8+ characters with three of the four checks is acceptable", () => {
  assert.equal(evaluatePassword("Abcdefgh1").acceptable, true); // upper, lower, number
  assert.equal(evaluatePassword("abcdefg1!").acceptable, true); // lower, number, symbol
  assert.equal(evaluatePassword("ABCDEFG1!").acceptable, true); // upper, number, symbol
});

test("two checks are not enough", () => {
  assert.equal(evaluatePassword("Abcdefghij").acceptable, false); // upper, lower
  assert.equal(evaluatePassword("abcdefgh1").acceptable, false); // lower, number
  assert.equal(evaluatePassword("12345678!").acceptable, false); // number, symbol
});

test("checks come back in display order", () => {
  assert.deepEqual(
    evaluatePassword("").checks.map((check) => check.id),
    ["upper", "lower", "number", "symbol"],
  );
});
