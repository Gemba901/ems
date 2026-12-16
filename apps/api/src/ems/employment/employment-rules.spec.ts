import { ForbiddenException } from '@nestjs/common';
import { Role } from 'src/common/enum/role.enum';
import { companyToday, contractStatus } from './contract-status';
import { backdatedReportingProblem } from './reporting-order';
import { holdsPosition, positionKey, displayJobTitle } from './position-key';
import {
  canManageJobDescriptionsFor,
  employmentPermissions,
  jobDescriptionScope,
  type EmploymentViewer,
} from './employment-access';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('companyToday', () => {
  it('uses the company time zone, so 1 am in Nairobi is already the next day', () => {
    const lateNight = new Date('2026-12-15T22:30:00.000Z'); // 01:30 on 16 Dec in Nairobi
    expect(companyToday('Africa/Nairobi', lateNight)).toEqual(d('2026-12-16'));
    expect(companyToday('UTC', lateNight)).toEqual(d('2026-12-15'));
  });

  it('falls back to Nairobi when the time zone is missing or unknown', () => {
    const lateNight = new Date('2026-12-15T22:30:00.000Z');
    expect(companyToday(null, lateNight)).toEqual(d('2026-12-16'));
    expect(companyToday('Not/AZone', lateNight)).toEqual(d('2026-12-16'));
  });

  it('counts contract days from the company day', () => {
    const lateNight = new Date('2026-12-15T22:30:00.000Z');
    expect(contractStatus(d('2026-12-16'), companyToday('Africa/Nairobi', lateNight)).daysRemaining).toBe(0);
  });
});

describe('contractStatus', () => {
  const today = new Date('2026-12-07T15:30:00.000Z');
  it('has no status without an end date', () => {
    expect(contractStatus(null, today)).toEqual({ renewalStatus: 'NO_END_DATE', daysRemaining: null });
  });
  it('is expiring soon at 60 days and on the last day', () => {
    expect(contractStatus(d('2027-02-05'), today)).toEqual({ renewalStatus: 'EXPIRING_SOON', daysRemaining: 60 });
    expect(contractStatus(d('2026-12-07'), today)).toEqual({ renewalStatus: 'EXPIRING_SOON', daysRemaining: 0 });
  });
  it('is active beyond 60 days and expired after the end date', () => {
    expect(contractStatus(d('2027-02-06'), today)).toEqual({ renewalStatus: 'ACTIVE', daysRemaining: 61 });
    expect(contractStatus(d('2026-12-06'), today)).toEqual({ renewalStatus: 'EXPIRED', daysRemaining: -1 });
  });
});

describe('positionKey', () => {
  it('ignores case and spacing', () => {
    expect(positionKey(' Sales  Manager ')).toBe(positionKey('salesmanager'));
    expect(positionKey(null)).toBe('');
    expect(displayJobTitle('  Sales   Manager ')).toBe('Sales Manager');
  });
  it('ignores punctuation, so imported variants share one position', () => {
    const key = positionKey('Sales Manager');
    for (const variant of ['Sales-Manager', 'Sales_Manager', 'sales/manager', 'Sales Manager.', '(Sales) Manager', 'Sales – Manager']) {
      expect(positionKey(variant)).toBe(key);
    }
    expect(positionKey('Technician 2')).not.toBe(positionKey('Technician 3'));
    expect(positionKey('Ingénieur')).toBe('ingénieur');
    expect(positionKey(' - ')).toBe('');
  });
  it('needs the same department and a title', () => {
    const position = { departmentId: 'd1', positionKey: 'salesmanager' };
    expect(holdsPosition({ departmentId: 'd1', jobTitle: 'Sales Manager' }, position)).toBe(true);
    expect(holdsPosition({ departmentId: 'd2', jobTitle: 'Sales Manager' }, position)).toBe(false);
    expect(holdsPosition({ departmentId: 'd1', jobTitle: null }, { departmentId: 'd1', positionKey: '' })).toBe(false);
  });
});

describe('employment access', () => {
  const viewer = (role: Role, extra: Partial<EmploymentViewer> = {}): EmploymentViewer => ({
    organizationId: 'org', userId: 'u', role, employeeId: 'me', departmentId: 'd1', ...extra,
  });
  const inDept = { id: 'other', departmentId: 'd1' };
  const elsewhere = { id: 'other', departmentId: 'd2' };

  it('gives HR (and admins) everything', () => {
    for (const role of [Role.HR, Role.ADMIN, Role.SUPER_ADMIN]) {
      expect(Object.values(employmentPermissions(viewer(role), elsewhere)).every(Boolean)).toBe(true);
    }
  });
  it('lets a HOD change manager, level, grade and JD in their department only, never contract, title or department', () => {
    const own = employmentPermissions(viewer(Role.HOD), inDept);
    expect(own).toMatchObject({ view: true, changeManager: true, editLevelGrade: true, manageJobDescription: true,
      editContract: false, editJobTitle: false, changeDepartment: false });
    expect(employmentPermissions(viewer(Role.HOD), elsewhere).view).toBe(false);
    expect(employmentPermissions(viewer(Role.HOD, { departmentId: null }), { id: 'x', departmentId: null }).view).toBe(false);
  });
  it('lets an employee view only their own record, without edits', () => {
    const self = employmentPermissions(viewer(Role.EMPLOYEE), { id: 'me', departmentId: 'd1' });
    expect(self.view).toBe(true);
    expect(Object.entries(self).filter(([k, v]) => k !== 'view' && v)).toEqual([]);
    expect(employmentPermissions(viewer(Role.EMPLOYEE), inDept).view).toBe(false);
    expect(employmentPermissions(viewer(Role.MANAGEMENT), inDept).view).toBe(false);
  });
  it('scopes the JD library', () => {
    expect(jobDescriptionScope(viewer(Role.HR))).toEqual({});
    expect(jobDescriptionScope(viewer(Role.HOD))).toEqual({ departmentId: 'd1' });
    expect(() => jobDescriptionScope(viewer(Role.EMPLOYEE))).toThrow(ForbiddenException);
    expect(canManageJobDescriptionsFor(viewer(Role.HOD), 'd2')).toBe(false);
  });
});

describe('back-dated reporting changes', () => {
  it('allows the first change, a same-day change and a later one', () => {
    expect(backdatedReportingProblem('2026-03-01', null)).toBeNull();
    expect(backdatedReportingProblem('2026-04-10', '2026-04-10')).toBeNull();
    expect(backdatedReportingProblem('2026-05-01', '2026-04-10')).toBeNull();
  });
  it('refuses a change dated before the latest one, naming that date', () => {
    expect(backdatedReportingProblem('2026-03-01', '2026-04-10')).toBe(
      'The latest reporting change took effect on 10 Apr 2026. Use that date or a later one, so the history stays in order.');
  });
});
