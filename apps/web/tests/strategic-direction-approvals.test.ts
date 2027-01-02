import test from "node:test";
import assert from "node:assert/strict";
import { approvalProgress, joinNames } from "../components/leadership-excellence/strategic-direction/approvals";

test("every approver carries an equal share", () => {
  const three = [{ approved: true }, { approved: false }, { approved: false }];
  assert.deepEqual(approvalProgress(three), {
    approved: 1,
    total: 3,
    percent: 33,
    share: 33.3,
  });
  assert.deepEqual(approvalProgress([{ approved: true }, { approved: true }]), {
    approved: 2,
    total: 2,
    percent: 100,
    share: 50,
  });
  assert.deepEqual(approvalProgress([]), {
    approved: 0,
    total: 0,
    percent: 0,
    share: 0,
  });
});

test("remaining approvers read as a sentence", () => {
  assert.equal(joinNames(["Amina"]), "Amina");
  assert.equal(joinNames(["Amina", "Ben"]), "Amina and Ben");
  assert.equal(joinNames(["Amina", "Ben", "Chen"]), "Amina, Ben and Chen");
});
