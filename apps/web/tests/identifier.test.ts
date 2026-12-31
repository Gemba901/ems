import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPhoneIdentifier, resolveIdentifier } from "../lib/auth/identifier";

test("Kenyan numbers resolve the same with or without 0, spaces or +254", () => {
  for (const raw of ["0712 345 678", "712345678", "+254712345678", "254712345678", "(0712) 345-678"]) {
    const result = resolveIdentifier("phone", raw, "254");
    assert.equal(result.value, "254712345678", raw);
    assert.equal(result.type, "phoneOrEmail");
    assert.equal(result.error, null, raw);
  }
});

test("a local number that starts with the country code keeps its digits", () => {
  // India is +91. A 10-digit local number starting with 91 is not a country code.
  assert.equal(buildPhoneIdentifier("9123456789", "91"), "919123456789");
  assert.equal(buildPhoneIdentifier("+919123456789", "91"), "919123456789");
  assert.equal(buildPhoneIdentifier("919123456789", "91"), "919123456789");
});

test("short, empty or non-numeric phone numbers are rejected", () => {
  assert.match(resolveIdentifier("phone", "0712 345", "254").error ?? "", /full phone number/);
  assert.match(resolveIdentifier("phone", "  ", "254").error ?? "", /Enter your phone number/);
  assert.match(resolveIdentifier("phone", "0712abc678", "254").error ?? "", /only contain digits/);
});

test("emails are trimmed and checked", () => {
  assert.deepEqual(resolveIdentifier("email", "  jane@company.com ", "254"), {
    value: "jane@company.com",
    type: "phoneOrEmail",
    error: null,
  });
  assert.notEqual(resolveIdentifier("email", "jane@company", "254").error, null);
  assert.notEqual(resolveIdentifier("email", "", "254").error, null);
});

test("employee codes are trimmed and sent as employeeCode", () => {
  assert.deepEqual(resolveIdentifier("code", " EMP-0042 ", "254"), {
    value: "EMP-0042",
    type: "employeeCode",
    error: null,
  });
  assert.notEqual(resolveIdentifier("code", "   ", "254").error, null);
});
