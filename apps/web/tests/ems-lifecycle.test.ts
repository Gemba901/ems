import test from 'node:test';
import assert from 'node:assert/strict';
import { LIFECYCLE_MODULES, lifecycleModule, moduleAvailability, moduleOwners, onboardingNumbers } from '../components/ems/lifecycle-modules';
import { emsNavigation, lifecycleLabel } from '../components/ems/ems-navigation';

test('the life cycle follows the workbook: Onboarding, then Modules 1 to 14', () => {
  assert.deepEqual(LIFECYCLE_MODULES.map(m => m.number), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.equal(new Set(LIFECYCLE_MODULES.map(m => m.slug)).size, LIFECYCLE_MODULES.length);
  for (const stage of LIFECYCLE_MODULES) {
    assert.ok(stage.purpose && stage.sections.length, stage.slug);
    for (const section of stage.sections) assert.ok(section.owners.length, `${stage.slug} ${section.code}`);
    if (stage.number) assert.ok(stage.sections.every(s => s.code.startsWith(`${stage.number}.`)), stage.slug);
  }
  assert.deepEqual(moduleOwners(lifecycleModule('recruitment-joining')!), ['HOD', 'HR', 'Manager']);
});

test('only Onboarding Details, Modules 2 and 3 and Attendance & Leave open; the rest are "Coming" and never link', () => {
  const open = LIFECYCLE_MODULES.filter(stage => moduleAvailability(stage, () => true, true).status === 'available').map(s => s.slug);
  assert.deepEqual(open, ['onboarding', 'personal-contact-address', 'family-emergency-guarantor', 'attendance-leave']);
  assert.equal(moduleAvailability(lifecycleModule('family-emergency-guarantor')!, () => false, false).href, '/ems/lifecycle/family-emergency-guarantor');
  // Everyone opens Module 2: HR sees everyone's scores there, staff their own details.
  assert.equal(moduleAvailability(lifecycleModule('personal-contact-address')!, () => false, false).href, '/ems/lifecycle/personal-contact-address');
  for (const stage of LIFECYCLE_MODULES) if (!open.includes(stage.slug))
    assert.deepEqual(moduleAvailability(stage, () => true, true), { status: 'coming', href: undefined });
});

test('Attendance & leave needs Leave or Team Workspace; Onboarding opens for everyone', () => {
  const l9 = lifecycleModule('attendance-leave')!;
  assert.equal(moduleAvailability(l9, k => k === 'LEAVE', false).href, '/ems/lifecycle/attendance-leave');
  assert.equal(moduleAvailability(l9, k => k === 'WORK', false).status, 'available');
  assert.equal(moduleAvailability(l9, () => false, true).status, 'coming');
  const onboarding = lifecycleModule('onboarding')!;
  // HR sees the onboarding picture there; staff see where their own record came from.
  assert.equal(moduleAvailability(onboarding, () => true, true).href, '/ems/lifecycle/onboarding');
  assert.equal(moduleAvailability(onboarding, () => false, false).href, '/ems/lifecycle/onboarding');
});

test('Onboarding card numbers count only open imports', () => {
  assert.deepEqual(onboardingNumbers([
    { status: 'READY', statusCounts: { NEEDS_FIXING: 2, READY: 10, REGISTERED: 0 } },
    { status: 'PARTIALLY_REGISTERED', statusCounts: { NEEDS_FIXING: 1, READY: 3, REGISTERED: 40 } },
    { status: 'REGISTERED', statusCounts: { NEEDS_FIXING: 0, READY: 0, REGISTERED: 50 } },
    { status: 'CANCELLED', statusCounts: { NEEDS_FIXING: 9, READY: 9 } },
    { status: 'DRAFT' },
  ]), { openImports: 3, needsFixing: 3, ready: 13 });
});

const keys = (role: string, modules: string[] = []) =>
  emsNavigation(role, key => modules.includes(key)).groups.map(g => [g.name, g.items.map(i => i.key)]);

test('HR, Admin and Super Admin get the full EMS menu', () => {
  for (const role of ['HR', 'ADMIN', 'SUPER_ADMIN']) {
    assert.deepEqual(keys(role, ['LEAVE', 'CALENDAR']), [
      ['Employee management', ['dashboard', 'people', 'organisation', 'lifecycle']],
      ['My', ['profile', 'leave', 'calendar']],
    ]);
    assert.equal(emsNavigation(role, () => false).homeHref, '/ems');
  }
});

test('everyone else gets the organisation chart, then My records with their own items', () => {
  for (const role of ['EMPLOYEE', 'HOD', 'MANAGEMENT']) {
    const nav = emsNavigation(role, key => key === 'CALENDAR');
    assert.deepEqual(nav.groups.map(g => g.items.map(i => i.href)), [['/ems/organisation/chart'], ['/ems/my-profile', '/ems/lifecycle', '/calendar']]);
    assert.equal(nav.homeHref, '/ems/my-profile');
  }
});

test('My leave and Calendar only appear for switched-on modules; no role, no menu', () => {
  assert.deepEqual(keys('HR')[1], ['My', ['profile']]);
  assert.deepEqual(emsNavigation(null, () => true).groups, []);
});

test('the life-cycle hub is "Employee life cycle" to HR and Admin, "My records" to everyone else', () => {
  for (const role of ['HR', 'ADMIN', 'SUPER_ADMIN']) assert.equal(lifecycleLabel(role), 'Employee life cycle');
  for (const role of ['EMPLOYEE', 'HOD', 'MANAGEMENT']) assert.equal(lifecycleLabel(role), 'My records');
});
