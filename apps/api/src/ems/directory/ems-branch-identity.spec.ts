import {
  directoryBranchKey,
  directoryBranchLabels,
  directoryHodScopes,
} from './ems-branch-identity';
import { normaliseKey } from '../onboarding-text';
import type {
  EmsDepartmentHod,
  EmsDirectoryPerson,
} from './ems-directory.contract';

const person = (branch: string, departmentId = 'd') =>
  ({
    branch,
    branchKey: directoryBranchKey(branch),
    departmentId,
  }) as EmsDirectoryPerson;
const hod = (branchLabel: string, departmentId = 'd'): EmsDepartmentHod => ({
  departmentId,
  branchLabel,
  branchKey: normaliseKey(branchLabel),
  state: 'ASSIGNED',
  person: {
    id: 'lead',
    name: 'Lead',
    jobTitle: 'HOD',
    employeeCode: null,
    avatarUrl: null,
  },
});

it('preserves qualifier content, Unicode and the existing ampersand/and distinction', () => {
  expect(directoryBranchKey('Factory (East)')).not.toBe(
    directoryBranchKey('Factory (West)'),
  );
  expect(directoryBranchKey('Head Office')).not.toBe(
    directoryBranchKey('Head-office (Line 1)'),
  );
  expect(directoryBranchKey('Pipes & Profiles')).not.toBe(
    directoryBranchKey('Pipes and Profiles'),
  );
  expect(directoryBranchKey('工場東')).not.toBe(directoryBranchKey('工場西'));
  expect(directoryBranchKey(' Dépôt-Est ')).toBe(
    directoryBranchKey('DÉPÔT EST'),
  );
  expect(directoryBranchKey(null)).toBe('');
  // HOD storage/onboarding remains unchanged. No silent migration of saved keys.
  expect(normaliseKey('Factory (East)')).toBe('factory');
});

it('uses stable labels regardless of people ordering', () => {
  const people = [
    person('Head Office'),
    person('head-office'),
    person('HEAD OFFICE'),
  ];
  expect([...directoryBranchLabels(people)]).toEqual([
    ...directoryBranchLabels([...people].reverse()),
  ]);
  expect(directoryBranchLabels(people).size).toBe(1);
});

it('adapts an unambiguous legacy HOD scope and never rewrites its saved key', () => {
  const saved = hod('Factory (East)');
  const rows = directoryHodScopes(
    [saved],
    [person('Factory (East)'), person('factory-east')],
  );
  expect(rows).toEqual([
    { ...saved, branchKey: 'factoryeast', branchLabel: 'Factory (East)' },
  ]);
  expect(saved.branchKey).toBe('factory');
});

it('does not copy a legacy HOD to both qualified branches or invent a generic Factory branch', () => {
  const rows = directoryHodScopes(
    [hod('Factory (East)')],
    [person('Factory (East)'), person('Factory (West)')],
  );
  expect(rows.map((r) => r.branchKey).sort()).toEqual([
    'factoryeast',
    'factorywest',
  ]);
  expect(
    rows.every((r) => r.state === 'NEEDS_ATTENTION' && r.person === null),
  ).toBe(true);
});

it('keeps an empty saved scope and resolves ambiguity within the department, not unrelated departments', () => {
  expect(
    directoryHodScopes([hod('Other Plant')], [person('Factory (West)')])[0],
  ).toEqual(hod('Other Plant'));
  expect(
    directoryHodScopes(
      [hod('Factory (East)')],
      [person('Factory (East)'), person('Factory (West)', 'other')],
    )[0].state,
  ).toBe('ASSIGNED');
});

it('fails closed on mismatched labels and colliding legacy scopes', () => {
  const mismatch = { ...hod('Factory (East)'), branchKey: 'different' };
  expect(directoryHodScopes([mismatch], [])[0]).toMatchObject({
    state: 'NEEDS_ATTENTION',
    person: null,
  });
  const rows = directoryHodScopes(
    [hod('Factory (East)'), hod('Factory-East')],
    [person('Factory (East)')],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ state: 'NEEDS_ATTENTION', person: null });
});

it('keeps missing-label HOD scope keys consistent with their rendered fallback labels', () => {
  const rows = directoryHodScopes(
    [{ ...hod('Other Plant'), branchLabel: '' }],
    [],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].state).toBe('NEEDS_ATTENTION');
  expect(rows[0].branchLabel).toBe('otherplant');
  expect(directoryBranchKey(rows[0].branchLabel)).toBe(rows[0].branchKey);
});

it('keeps adapted keys and display labels consistent across malformed legacy labels', () => {
  for (const branchLabel of [
    '',
    '  ',
    '???',
    'Other Plant',
    'Factory (East)',
    '工場東',
  ]) {
    for (const branchKey of ['', 'otherplant', 'factory', 'BAD-Key', '???']) {
      const rows = directoryHodScopes([{ ...hod(branchLabel), branchKey }], []);
      for (const row of rows)
        expect(directoryBranchKey(row.branchLabel)).toBe(row.branchKey);
    }
  }
});
