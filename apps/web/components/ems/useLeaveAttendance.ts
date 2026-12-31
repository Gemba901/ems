"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth.store";
import { useOrgModules } from "@/hooks/useOrgModules";
import { EmployeeService } from "@/services/employee.service";
import { LeaveService } from "@/services/leave.service";
import { WorkService } from "@/services/work.service";
import {
  attendanceScopeFor,
  attendanceToday,
  balanceRows,
  localDate,
  mergeRequests,
  onLeaveToday,
  ownRequests,
  requestYears,
  shortStaffed,
  upcomingLeave,
  viewScopeFor,
  waitingForApproval,
} from "./leave-attendance-summary";

/**
 * Live Attendance & leave data for the signed-in person, read from the Leave and Team Workspace modules.
 * Each module's own API decides what this person may see; nothing is fetched for a module the company doesn't use.
 */
export function useLeaveAttendance() {
  const token = useAuthStore((state) => state.accessToken);
  const role = useAuthStore((state) => state.user?.roleLevel);
  const { hasModule, isLoading: modulesLoading } = useOrgModules();
  const view = viewScopeFor(role);
  const today = localDate();
  const year = Number(today.slice(0, 4));
  const hasLeave = hasModule("LEAVE"), hasWork = hasModule("WORK");

  // Last year, this year and next: leave that crosses New Year is listed under the year it starts.
  const requests = useQuery({
    queryKey: ["ems-l9", "leave-requests", requestYears(year)],
    queryFn: async () =>
      mergeRequests(await Promise.all(requestYears(year).map((y) => LeaveService.listRequests(token!, { year: y })))),
    enabled: !!token && hasLeave,
  });
  // Who the person is, so a personal view keeps only their own leave.
  const me = useQuery({
    queryKey: ["employee-me"],
    queryFn: () => EmployeeService.getMe(token!),
    enabled: !!token && hasLeave && view === "own",
  });
  const balance = useQuery({
    queryKey: ["ems-l9", "leave-balance"],
    queryFn: () => LeaveService.getMyBalance(token!),
    enabled: !!token && hasLeave && view === "own",
  });
  const coverage = useQuery({
    queryKey: ["ems-l9", "leave-coverage"],
    queryFn: () => LeaveService.getCoverageAlerts(token!),
    enabled: !!token && hasLeave && view !== "own",
  });
  const context = useQuery({
    queryKey: ["ems-l9", "work-context"],
    queryFn: () => WorkService.context(token!),
    enabled: !!token && hasWork,
  });
  const scope = attendanceScopeFor(context.data?.analyticsScopes, view);
  const analytics = useQuery({
    queryKey: ["ems-l9", "attendance-today", scope, today],
    queryFn: () => WorkService.analytics({ scope: scope!, from: today, to: today }, token!),
    enabled: !!token && hasWork && !!scope,
  });

  const fetched = requests.data ?? [];
  const all = view === "own" ? ownRequests(fetched, me.data?.id) : fetched;
  return {
    view, today, year, hasLeave, hasWork,
    loading: modulesLoading || requests.isLoading || me.isLoading || balance.isLoading || coverage.isLoading || context.isLoading || analytics.isLoading,
    leaveError: requests.error ?? me.error ?? balance.error ?? coverage.error,
    attendanceError: context.error ?? analytics.error,
    onLeave: onLeaveToday(all, today),
    waiting: waitingForApproval(all),
    upcoming: view === "own" ? upcomingLeave(all, today) : [],
    balances: balanceRows(balance.data ?? [], year),
    shortStaffed: shortStaffed(coverage.data ?? []),
    attendance: attendanceToday(analytics.data?.attendance, analytics.data?.headcount),
    attendanceScope: scope,
  };
}
