"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { DashboardPageTemplate } from "@/components/templates/DashboardPageTemplate";
import { BackToMyProfile } from "@/components/ems/BackToMyProfile";
import { SectionCard } from "@/components/patterns/SectionCard";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LEAVE_TYPE_LABELS } from "@/services/leave.service";
import { useLeaveAttendance } from "@/components/ems/useLeaveAttendance";
import { MyTeam } from "@/components/ems/MyTeam";
import { useEmsHome, useLifecycleCrumb } from "@/components/ems/EmsBreadcrumbs";
import { rememberReturn } from "@/hooks/useReturnLink";
import { dateRange, personName, shortDate, type ViewScope } from "@/components/ems/leave-attendance-summary";

const LIST_LIMIT = 8;
const leaveLabel = (type: string) => LEAVE_TYPE_LABELS[type] ?? type.replace(/_/g, " ").toLowerCase();

const DESCRIPTIONS: Record<ViewScope, string> = {
  company: "Today across the company, from the Leave and Team Workspace modules.",
  team: "Today in your department, from the Leave and Team Workspace modules.",
  own: "Your leave and attendance, from the Leave and Team Workspace modules.",
};

/** Leave and Team Workspace show "← Back to EMS" in their menu when you go there from this page. */
const leavesEms = (href: string) => /^\/(leave|work)(\/|$|\?)/.test(href);

function LinkButton({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return (
    <Button variant={primary ? "default" : "outline"} nativeButton={false} render={<Link href={href} />}
      onClick={() => { if (leavesEms(href)) rememberReturn("/ems/lifecycle/attendance-leave", "Back to EMS"); }}>
      {children}
    </Button>
  );
}

/**
 * Module 9, Attendance & leave: a live view of the Leave and Team Workspace modules. All actions
 * (applying, approving, correcting attendance) happen in those modules; every list here links into them.
 */
export default function AttendanceLeavePage() {
  const data = useLeaveAttendance();
  const emsHome = useEmsHome();
  const lifecycleCrumb = useLifecycleCrumb();
  const { view, hasLeave, hasWork, attendance } = data;
  const own = view === "own";
  const dash = data.loading ? "…" : "—";

  const actions = own ? <>
    {hasLeave && <LinkButton href="/leave/apply" primary>Apply for leave</LinkButton>}
    {hasLeave && <LinkButton href="/leave">My leave</LinkButton>}
    {hasWork && <LinkButton href="/work/attendance">My attendance</LinkButton>}
  </> : <>
    {hasLeave && <LinkButton href="/leave/manage" primary>{view === "team" ? "Review leave" : "Manage leave"}</LinkButton>}
    {hasLeave && <LinkButton href="/leave/calendar">Leave calendar</LinkButton>}
    {hasWork && <LinkButton href={view === "team" ? "/work/team" : "/work/analytics"}>{view === "team" ? "My team" : "Attendance analytics"}</LinkButton>}
  </>;

  const attendanceStats = hasWork ? (own ? [
    { id: "today", label: "Today", value: !attendance ? dash : attendance.onLeave ? "On leave" : attendance.present ? "In" : "Not in yet",
      description: attendance?.late ? "Clocked in late" : undefined },
  ] : [
    { id: "present", label: "Clocked in today", value: attendance ? `${attendance.present} of ${attendance.expected}` : dash,
      description: attendance ? `Active staff not on leave · ${attendance.late} late` : undefined },
  ]) : [];

  const leaveStats = hasLeave ? (own ? [
    { id: "left", label: "Leave days left", value: data.balances.length ? data.balances.reduce((t, r) => t + r.left, 0) : dash, description: `In ${data.year}` },
    { id: "next", label: "Next leave", value: data.upcoming[0] ? shortDate(data.upcoming[0].startDate) : "None booked",
      description: data.upcoming[0] ? `${leaveLabel(data.upcoming[0].type)} · ${data.upcoming[0].status === "PENDING" ? "waiting for approval" : "approved"}` : undefined },
  ] : [
    { id: "on-leave", label: "On leave today", value: data.loading ? dash : data.onLeave.length },
    { id: "waiting", label: "Waiting for approval", value: data.loading ? dash : data.waiting.length },
    { id: "short", label: "Short-staffed departments", value: data.loading ? dash : data.shortStaffed.length,
      description: "Fewer at work than the department's set minimum" },
  ]) : [];

  return (
    <ProtectedRoute>
      <DashboardPageTemplate
        header={{
          title: "Attendance & Leave",
          description: DESCRIPTIONS[view],
          breadcrumbs: [{ label: "EMS", href: emsHome }, lifecycleCrumb, { label: "Attendance & Leave" }],
          actions: <><BackToMyProfile />{hasLeave || hasWork ? actions : null}</>,
        }}
        stats={[...leaveStats, ...attendanceStats]}
        charts={[]}
      >
        {!hasLeave && !hasWork && !data.loading && (
          <EmptyState title="Not in use yet" description="Your company doesn't use the Leave or Team Workspace modules, so there's nothing to show here." />
        )}
        {data.leaveError && <p role="alert" className="text-body text-danger">Leave couldn&apos;t be loaded. {(data.leaveError as Error).message}</p>}
        {data.attendanceError && <p role="alert" className="text-body text-danger">Attendance couldn&apos;t be loaded. {(data.attendanceError as Error).message}</p>}

        {hasLeave && !own && (
          <div className="grid min-w-0 gap-section lg:grid-cols-2">
            <SectionCard title="On leave today" actions={<LinkButton href="/leave/calendar">Calendar</LinkButton>}>
              {data.onLeave.length ? (
                <ul className="divide-y divide-border">
                  {data.onLeave.slice(0, LIST_LIMIT).map((request) => (
                    <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="font-medium">{personName(request)}</span>
                        <span className="block text-caption text-muted-foreground">
                          {[request.employee?.jobTitle, request.employee?.department?.name].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="text-caption text-muted-foreground">{leaveLabel(request.type)} · until {shortDate(request.endDate)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-body text-muted-foreground">Nobody is on leave today.</p>}
              {data.onLeave.length > LIST_LIMIT && <p className="text-caption text-muted-foreground">and {data.onLeave.length - LIST_LIMIT} more in the calendar</p>}
            </SectionCard>

            <SectionCard title="Waiting for approval" actions={<LinkButton href="/leave/manage">Review</LinkButton>}>
              {data.waiting.length ? (
                <ul className="divide-y divide-border">
                  {data.waiting.slice(0, LIST_LIMIT).map((request) => (
                    <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="font-medium">{personName(request)}</span>
                      <span className="text-caption text-muted-foreground">
                        {leaveLabel(request.type)} · {dateRange(request.startDate, request.endDate)} · {request.days} {request.days === 1 ? "day" : "days"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-body text-muted-foreground">No requests are waiting.</p>}
              {data.waiting.length > LIST_LIMIT && <p className="text-caption text-muted-foreground">and {data.waiting.length - LIST_LIMIT} more in Leave</p>}
            </SectionCard>

            {data.shortStaffed.length > 0 && (
              <SectionCard title="Short-staffed today" description="Fewer people at work than each department's set minimum.">
                <ul className="divide-y divide-border">
                  {data.shortStaffed.map((alert) => (
                    <li key={alert.departmentId} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="font-medium">{alert.departmentName}</span>
                      <Badge variant="warning">{alert.remaining} at work · minimum {alert.minLeaveHeadcount}</Badge>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            )}
          </div>
        )}

        {hasLeave && own && (
          <div className="grid min-w-0 gap-section lg:grid-cols-2">
            <SectionCard title="My leave balance" description={`${data.year}, including days carried over.`}>
              {data.balances.length ? (
                <ul className="divide-y divide-border">
                  {data.balances.map((row) => (
                    <li key={row.type} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="font-medium">{leaveLabel(row.type)}</span>
                      <span className="text-caption text-muted-foreground"><span className="text-body font-semibold text-foreground">{row.left}</span> left of {row.available}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-body text-muted-foreground">No leave has been allocated to you for {data.year} yet. HR sets this in Leave.</p>}
            </SectionCard>
            <SectionCard title="My coming leave" actions={<LinkButton href="/leave">All my requests</LinkButton>}>
              {data.upcoming.length ? (
                <ul className="divide-y divide-border">
                  {data.upcoming.slice(0, LIST_LIMIT).map((request) => (
                    <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="font-medium">{leaveLabel(request.type)}</span>
                        <span className="block text-caption text-muted-foreground">{dateRange(request.startDate, request.endDate)} · {request.days} {request.days === 1 ? "day" : "days"}</span>
                      </span>
                      <Badge variant={request.status === "PENDING" ? "warning" : "success"}>{request.status === "PENDING" ? "Waiting" : "Approved"}</Badge>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-body text-muted-foreground">You have no leave booked.</p>}
            </SectionCard>
          </div>
        )}
        {/* Who's in today joins this list once Team Workspace can share it with staff. */}
        {own && <MyTeam />}
      </DashboardPageTemplate>
    </ProtectedRoute>
  );
}
