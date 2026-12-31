/**
 * Module 9 (Attendance & leave) in EMS is a live view of the Leave and Team Workspace modules, never a copy.
 * These helpers turn their responses into what the page shows. Plain functions, so they can be tested.
 * Who sees what stays with those modules' own APIs: HR gets everyone, HODs their department, staff themselves.
 */

/** Whose view this is: the company (Admin, HR, Super Admin), a HOD's team, or the person themselves. */
export type ViewScope = "company" | "team" | "own";

export function viewScopeFor(role: string | null | undefined): ViewScope {
  if (role === "SUPER_ADMIN" || role === "ADMIN" || role === "HR") return "company";
  if (role === "HOD") return "team";
  return "own";
}

/** The broadest attendance analytics this person may see, in Team Workspace's own terms. */
export function attendanceScopeFor(allowed: readonly string[] | undefined, view: ViewScope) {
  const wanted = view === "company" ? ["organisation", "department", "personal"]
    : view === "team" ? ["department", "personal"] : ["personal"];
  return wanted.find((scope) => allowed?.includes(scope)) as "organisation" | "department" | "personal" | undefined;
}

/** Today as YYYY-MM-DD in the viewer's own clock. */
export const localDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const day = (iso: string) => iso.slice(0, 10);

/**
 * The years to ask Leave for. Leave lists requests by the year they start, so leave from 28 Dec to 3 Jan sits in
 * last year's list and leave booked for 2 Jan in next year's; both matter around New Year.
 */
export const requestYears = (year: number) => [year - 1, year, year + 1];

/** One list from the yearly lists, each request once. */
export function mergeRequests<T extends { id: string }>(lists: readonly (readonly T[] | undefined)[]): T[] {
  const byId = new Map<string, T>();
  for (const list of lists) for (const request of list ?? []) if (!byId.has(request.id)) byId.set(request.id, request);
  return [...byId.values()];
}

/**
 * A personal view shows only the person's own leave, whatever else Leave lets their role see
 * (Management also sees their direct reports and other managers). Nothing until we know who they are.
 */
export function ownRequests<T extends { employeeId: string }>(requests: readonly T[], employeeId: string | undefined): T[] {
  return employeeId ? requests.filter((request) => request.employeeId === employeeId) : [];
}

export interface LeaveRequestLike {
  id: string;
  employeeId: string;
  type: string;
  status: string;
  startDate: string;
  endDate: string;
  days: number;
  createdAt?: string;
  employee?: { firstName: string; lastName: string; jobTitle?: string | null; department?: { name: string } | null };
}

/** Approved leave covering today, one row per person (the latest-ending request wins). */
export function onLeaveToday<T extends LeaveRequestLike>(requests: readonly T[], today: string): T[] {
  const byPerson = new Map<string, T>();
  for (const request of requests) {
    if (request.status !== "APPROVED" || day(request.startDate) > today || day(request.endDate) < today) continue;
    const seen = byPerson.get(request.employeeId);
    if (!seen || day(request.endDate) > day(seen.endDate)) byPerson.set(request.employeeId, request);
  }
  return [...byPerson.values()].sort((a, b) => day(a.endDate).localeCompare(day(b.endDate)));
}

/** Requests waiting for a decision, oldest first (the longest wait is the most urgent). */
export function waitingForApproval<T extends LeaveRequestLike>(requests: readonly T[]): T[] {
  return requests.filter((request) => request.status === "PENDING")
    .sort((a, b) => (a.createdAt ?? a.startDate).localeCompare(b.createdAt ?? b.startDate));
}

/** Your own coming leave: approved or waiting, not yet finished, soonest first. */
export function upcomingLeave<T extends LeaveRequestLike>(requests: readonly T[], today: string): T[] {
  return requests.filter((request) => ["APPROVED", "PENDING"].includes(request.status) && day(request.endDate) >= today)
    .sort((a, b) => day(a.startDate).localeCompare(day(b.startDate)));
}

export interface LeaveBalanceLike { year: number; type: string; allocated: number; used: number; accumulated?: number }

/** Days left per leave type this year (carried-over days included), largest first. */
export function balanceRows(balances: readonly LeaveBalanceLike[], year: number) {
  return balances.filter((balance) => balance.year === year)
    .map((balance) => {
      const available = balance.allocated + (balance.accumulated ?? 0);
      return { type: balance.type, available, used: balance.used, left: Math.max(0, available - balance.used) };
    })
    .sort((a, b) => b.left - a.left || a.type.localeCompare(b.type));
}

export interface CoverageLike { departmentId: string; departmentName: string; total: number; onLeaveToday: number; remaining: number; minLeaveHeadcount: number }

/** Departments with fewer people at work today than their set minimum. */
export const shortStaffed = <T extends CoverageLike>(alerts: readonly T[]) =>
  alerts.filter((alert) => alert.minLeaveHeadcount > 0 && alert.remaining < alert.minLeaveHeadcount);

export interface AttendanceTotalsLike { presentDays: number; lateDays: number; leaveDays: number }

/**
 * Today's attendance. Team Workspace only counts someone as "expected" today once they clock in (anyone not in yet
 * only becomes "absent" tomorrow), so today's denominator comes from its headcount instead: active and probation
 * staff in scope, minus those on approved leave. Holidays and days off aren't known here, so this reads
 * "clocked in X of N" rather than claiming the rest are absent.
 */
export function attendanceToday(totals: AttendanceTotalsLike | undefined, headcount: number | undefined) {
  if (!totals || headcount === undefined) return null;
  const expected = Math.max(0, headcount - totals.leaveDays);
  return { expected, present: totals.presentDays, late: totals.lateDays, onLeave: totals.leaveDays,
    notInYet: Math.max(0, expected - totals.presentDays) };
}

export const personName = (request: Pick<LeaveRequestLike, "employee">) =>
  request.employee ? `${request.employee.firstName} ${request.employee.lastName}`.trim() : "Unknown person";

/** "12 Dec" style, for short lists. */
export const shortDate = (iso: string) =>
  new Date(`${day(iso)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** "7–11 Dec style" dates for a leave request: one date when it starts and ends the same day. */
export const dateRange = (start: string, end: string) =>
  day(start) === day(end) ? shortDate(start) : `${shortDate(start)}–${shortDate(end)}`;
