import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attendanceScopeFor, attendanceToday, balanceRows, localDate, mergeRequests, onLeaveToday, ownRequests, requestYears, shortStaffed,
  upcomingLeave, viewScopeFor, waitingForApproval,
} from '../components/ems/leave-attendance-summary';

const req = (id: string, employeeId: string, status: string, startDate: string, endDate: string, createdAt = '2026-11-01') =>
  ({ id, employeeId, status, startDate: `${startDate}T00:00:00.000Z`, endDate: `${endDate}T00:00:00.000Z`, type: 'ANNUAL', days: 1, createdAt });
const TODAY = '2026-11-30';

test('whose view: HR and Admin see the company, HODs their team, everyone else themselves', () => {
  assert.deepEqual(['SUPER_ADMIN', 'ADMIN', 'HR', 'HOD', 'MANAGEMENT', 'EMPLOYEE', undefined].map(viewScopeFor),
    ['company', 'company', 'company', 'team', 'own', 'own', 'own']);
});

test('around New Year: leave from last year still running and leave booked for next year both count', () => {
  assert.deepEqual(requestYears(2027), [2026, 2027, 2028]);
  // Leave lists by start year: A started 28 Dec, B starts 4 Jan; C comes back in two lists and counts once.
  const lastYear = [req('A', 'e1', 'APPROVED', '2026-12-28', '2027-01-03'), req('C', 'e3', 'PENDING', '2027-01-10', '2027-01-11')];
  const thisYear = [req('B', 'e2', 'APPROVED', '2027-01-04', '2027-01-05'), req('C', 'e3', 'PENDING', '2027-01-10', '2027-01-11')];
  const all = mergeRequests([lastYear, thisYear, undefined]);
  assert.deepEqual(all.map((r) => r.id), ['A', 'C', 'B']);
  assert.deepEqual(onLeaveToday(all, '2027-01-02').map((r) => r.id), ['A']);
  assert.deepEqual(upcomingLeave(mergeRequests([[], [], [req('D', 'e1', 'APPROVED', '2027-01-02', '2027-01-02')]]), '2026-12-30')
    .map((r) => r.id), ['D']);
});

test("a personal view keeps only the person's own leave, even when Leave shows a manager their reports", () => {
  const seen = [req('mine', 'me', 'APPROVED', '2026-12-01', '2026-12-02'), req('report', 'e2', 'PENDING', '2026-12-05', '2026-12-05'),
    req('peer', 'e3', 'APPROVED', '2026-12-07', '2026-12-08')];
  assert.deepEqual(ownRequests(seen, 'me').map((r) => r.id), ['mine']);
  // Until we know who they are, show nothing rather than everyone.
  assert.deepEqual(ownRequests(seen, undefined), []);
});

test('attendance uses the broadest scope Team Workspace allows, never more than the view', () => {
  assert.equal(attendanceScopeFor(['personal', 'department', 'organisation'], 'company'), 'organisation');
  assert.equal(attendanceScopeFor(['personal', 'department'], 'company'), 'department');
  assert.equal(attendanceScopeFor(['personal', 'department', 'organisation'], 'team'), 'department');
  assert.equal(attendanceScopeFor(['personal', 'department', 'organisation'], 'own'), 'personal');
  assert.equal(attendanceScopeFor(undefined, 'own'), undefined);
});

test('on leave today: approved leave covering today, once per person, soonest back first', () => {
  const rows = onLeaveToday([
    req('a', 'p1', 'APPROVED', '2026-11-28', '2026-12-02'),
    req('b', 'p1', 'APPROVED', '2026-11-30', '2026-12-05'),
    req('c', 'p2', 'APPROVED', '2026-11-30', '2026-11-30'),
    req('d', 'p3', 'PENDING', '2026-11-29', '2026-12-01'),
    req('e', 'p4', 'APPROVED', '2026-12-01', '2026-12-03'),
    req('f', 'p5', 'APPROVED', '2026-11-20', '2026-11-29'),
  ], TODAY);
  assert.deepEqual(rows.map(r => r.id), ['c', 'b']);
});

test('waiting for approval: pending only, longest wait first; coming leave for yourself, soonest first', () => {
  const all = [req('a', 'me', 'PENDING', '2026-12-10', '2026-12-11', '2026-11-20'), req('b', 'me', 'PENDING', '2026-12-01', '2026-12-01', '2026-11-25'),
    req('c', 'me', 'APPROVED', '2026-11-29', '2026-12-01'), req('d', 'me', 'APPROVED', '2026-11-01', '2026-11-02'), req('e', 'me', 'REJECTED', '2026-12-20', '2026-12-21')];
  assert.deepEqual(waitingForApproval(all).map(r => r.id), ['a', 'b']);
  assert.deepEqual(upcomingLeave(all, TODAY).map(r => r.id), ['c', 'b', 'a']);
});

test('balance: this year only, carried-over days counted, never below zero', () => {
  assert.deepEqual(balanceRows([
    { year: 2026, type: 'ANNUAL', allocated: 21, used: 5, accumulated: 4 },
    { year: 2026, type: 'SICK', allocated: 7, used: 9 },
    { year: 2025, type: 'ANNUAL', allocated: 21, used: 0 },
  ], 2026), [{ type: 'ANNUAL', available: 25, used: 5, left: 20 }, { type: 'SICK', available: 7, used: 9, left: 0 }]);
});

test('short-staffed: below a set minimum only', () => {
  const alert = (id: string, remaining: number, min: number) => ({ departmentId: id, departmentName: id, total: 10, onLeaveToday: 10 - remaining, remaining, minLeaveHeadcount: min });
  assert.deepEqual(shortStaffed([alert('a', 3, 5), alert('b', 5, 5), alert('c', 0, 0)]).map(a => a.departmentId), ['a']);
});

test('attendance today: counted against active staff not on leave, since "expected" only fills in as people clock in', () => {
  assert.equal(attendanceToday(undefined, 10), null);
  assert.equal(attendanceToday({ presentDays: 1, lateDays: 0, leaveDays: 0 }, undefined), null);
  assert.deepEqual(attendanceToday({ presentDays: 35, lateDays: 4, leaveDays: 3 }, 40),
    { expected: 37, present: 35, late: 4, onLeave: 3, notInYet: 2 });
  assert.equal(attendanceToday({ presentDays: 0, lateDays: 0, leaveDays: 0 }, 0)!.expected, 0);
  assert.equal(localDate(new Date(2026, 0, 5)), '2026-01-05');
});

test('date ranges: one date for single-day leave', async () => {
  const { dateRange } = await import('../components/ems/leave-attendance-summary');
  assert.equal(dateRange('2026-12-14T00:00:00.000Z', '2026-12-14T00:00:00.000Z'), '14 Dec');
  assert.equal(dateRange('2026-12-07', '2026-12-11'), '7 Dec–11 Dec');
});
