import test from 'node:test';
import assert from 'node:assert/strict';
import { LIFECYCLE_MODULES } from '../components/ems/lifecycle-modules';
import { MODULE_FLOWS, canSeeFlows } from '../components/ems/lifecycle-flows';

test('every life-cycle module has a data flow, with no repeats and only known statuses', () => {
  assert.deepEqual(Object.keys(MODULE_FLOWS).sort(), LIFECYCLE_MODULES.map((stage) => stage.slug).sort());
  for (const [slug, flow] of Object.entries(MODULE_FLOWS)) {
    assert.ok(flow.from.length && flow.to.length, slug);
    for (const list of [flow.from, flow.to]) {
      assert.equal(new Set(list.map((link) => link.label)).size, list.length, slug);
      for (const link of list) assert.ok(['live', 'recommended', 'planned'].includes(link.status), `${slug}: ${link.label}`);
    }
  }
});

test('people managers see data flows; regular staff do not', () => {
  for (const role of ['SUPER_ADMIN', 'ADMIN', 'HR', 'MANAGEMENT', 'HOD']) assert.equal(canSeeFlows(role), true, role);
  for (const role of ['EMPLOYEE', null, undefined]) assert.equal(canSeeFlows(role), false, String(role));
});
