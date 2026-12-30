import test from 'node:test';
import assert from 'node:assert/strict';
import {
  completionTone, missingSummary, moduleRows, myRecordSentence, originGroups, ownerLabel, setupSentence, uncountedModules,
} from '../components/ems/lifecycle-record';
import { LIFECYCLE_MODULES } from '../components/ems/lifecycle-modules';

test('staff are told who fills a missing detail in their own words', () => {
  // Until self-service is live, staff are told HR adds what the workbook gives to them…
  assert.equal(ownerLabel(['EMPLOYEE'], 'self'), 'HR');
  assert.equal(ownerLabel(['EMPLOYEE', 'HR'], 'self'), 'HR');
  // …and once it is, "You" / "You or HR".
  assert.equal(ownerLabel(['EMPLOYEE'], 'self', true), 'You');
  assert.equal(ownerLabel(['EMPLOYEE', 'HR'], 'self', true), 'You or HR');
  assert.equal(ownerLabel(['EMPLOYEE', 'HR'], 'hr'), 'Employee / HR');
  assert.equal(ownerLabel(['HR', 'HOD'], 'self'), 'HR');
  assert.equal(ownerLabel(['MANAGER'], 'self'), 'Your manager');
  assert.equal(ownerLabel(['HR', 'MANAGER'], 'hr'), 'HR / Manager');
});

test('onboarding details group most actionable first, leaving empty groups out', () => {
  const groups = originGroups([
    { field: 'jobTitle', label: 'Job designation', section: '1.2', origin: 'FROM_SETUP', owners: ['HR'], value: 'Supervisor' },
    { field: 'shift', label: 'Shift', section: '1.2', origin: 'MISSING', owners: ['HR'], value: null },
    { field: 'level', label: 'Level', section: '1.2', origin: 'ADDED', owners: ['HR'], value: 'L5' },
  ]);
  assert.deepEqual(groups.map((g) => g.origin), ['MISSING', 'ADDED', 'FROM_SETUP']);
});

test('module rows take life-cycle titles; modules holding nothing in BEES are listed as not counted', () => {
  const completion = { modules: [
    { slug: 'onboarding', number: 0, filled: 19, total: 20, percent: 95, gaps: [], inBees: 20, workbookFieldCount: 25 },
    { slug: 'identity-statutory-licences', number: 5, filled: 0, total: 1, percent: 0, gaps: [], inBees: 1, workbookFieldCount: 32 },
  ] };
  assert.deepEqual(moduleRows(completion).map((row) => row.shortTitle), ['Onboarding Details', 'Identity & Compliance']);
  const uncounted = uncountedModules(completion).map((stage) => stage.slug);
  assert.ok(uncounted.includes('attendance-leave'));
  assert.ok(!uncounted.includes('onboarding'));
  assert.equal(uncounted.length, LIFECYCLE_MODULES.length - 2);
});

test('tones follow the existing completion bands', () => {
  assert.deepEqual([100, 92, 80, 40].map(completionTone), ['success', 'info', 'warning', 'danger']);
});

test('staff only ever see the date their record was set up', () => {
  assert.match(setupSentence({ setUpOn: '2026-11-12T08:00:00Z', fromImport: true }), /^Your record was set up by HR on 12 Nov 2026\.$/);
  assert.match(setupSentence({ setUpOn: '2026-11-12T08:00:00Z', fromImport: false }), /added to BEES on 12 Nov 2026/);
});

test('My profile: short "missing" lines and a headline that doesn\'t read as a contradiction', () => {
  const gaps = ['Personal email', 'Work mobile', 'Current address', 'Home address', 'Country of birth'].map((label) => ({ label }));
  assert.equal(missingSummary(gaps), '5 details missing · Personal email, Work mobile, Current address +2 more');
  assert.equal(missingSummary(gaps.slice(0, 1)), '1 detail missing · Personal email');
  assert.equal(missingSummary([]), null);
  // Before: "Your record is 37% complete … 1 required detail is missing". After:
  const one = myRecordSentence({ overall: 37, requiredMissing: [{ field: 'whatsapp', label: 'WhatsApp number', owners: ['HR'] }] } as never);
  assert.deepEqual(one, { head: '37% of your record is filled in.', required: 'One detail needed from the start is missing: WhatsApp number (HR).' });
  assert.equal(myRecordSentence({ overall: 100, requiredMissing: [] } as never).required, null);
});
