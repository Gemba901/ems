import test from 'node:test';
import assert from 'node:assert/strict';
import { mapHeaders, findMappingConflicts } from '../app/ems/onboarding/column-map';

test('common sheet wordings map without manual picking', () => {
  assert.deepEqual(
    mapHeaders(['Head of Department (Name)', 'Work Shift', 'Work Mobile (WA)', 'Personal Mobile (WA)', 'Company Email (Demo)',
      'Whatsapp number with country code', 'Mobile number with country code', 'Email ID (COMPANY/Personal EMAIL)']),
    ['hodName', 'shift', 'whatsappNumber', 'mobileNumber', 'workEmail', 'whatsappNumber', 'mobileNumber', 'workEmail'],
  );
});

test('employee-number reference columns stay extra columns, not names or titles', () => {
  assert.deepEqual(mapHeaders(['Head of Department (Employee No.)', 'Reporting To (Employee No.)', 'Job Level']), [null, null, null]);
});

test('a personal email does not take the Email field when a work or company email column exists', () => {
  assert.deepEqual(mapHeaders(['Company Email', 'Personal Email']), ['workEmail', null]);
  assert.deepEqual(mapHeaders(['Personal Email', 'Work Email']), [null, 'workEmail']);
  assert.equal(findMappingConflicts(mapHeaders(['Company Email', 'Personal Email'])).length, 0);
});

test('with no work email column, a personal email still fills Email', () => {
  assert.deepEqual(mapHeaders(['Name', 'Personal Email']), ['fullName', 'workEmail']);
});
