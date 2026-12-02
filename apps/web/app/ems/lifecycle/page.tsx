"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { PageHeader } from "@/components/patterns/PageHeader";
import { Badge } from "@/components/ui/badge";
import { useAuthStore } from "@/store/auth.store";
import { useOrgModules } from "@/hooks/useOrgModules";
import { EmsService } from "@/services/ems.service";
import { canViewDepartments } from "@/components/ems/organisation-navigation";
import { LifecycleNumbers } from "@/components/ems/LifecycleNumbers";
import { useLeaveAttendance } from "@/components/ems/useLeaveAttendance";
import { shortDate } from "@/components/ems/leave-attendance-summary";
import {
  LIFECYCLE_MODULES,
  moduleAvailability,
  moduleLabel,
  onboardingNumbers,
  type LifecycleModule,
} from "@/components/ems/lifecycle-modules";

const DASH = "—";

/** Employee life cycle: the modules in use, with live numbers; the rest of the workbook's modules as "Coming". */
export default function EmployeeLifecyclePage() {
  const role = useAuthStore((state) => state.user?.roleLevel);
  const manager = canViewDepartments(role);
  const { hasModule } = useOrgModules();
  const cards = LIFECYCLE_MODULES.map((stage) => ({ stage, ...moduleAvailability(stage, hasModule, manager) }))
    // Staff see only what they can open; HR also sees what's planned.
    .filter((card) => manager || card.status === "available");

  return (
    <ProtectedRoute>
      <div className="space-y-section">
        <PageHeader
          title="Employee life cycle"
          description={manager
            ? "Every stage of an employee's record, from joining to leaving. Modules in use show today's figures."
            : "Your records across the employee life cycle."}
        />
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map(({ stage, status, href }) => (
            <li key={stage.slug} className="min-w-0">
              {status === "available" && href ? (
                <Link
                  href={href}
                  className="flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-card text-card-foreground transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <CardTop stage={stage} available />
                  {stage.slug === "onboarding" ? <OnboardingFigures /> : stage.slug === "attendance-leave" ? <LeaveAttendanceFigures /> : null}
                </Link>
              ) : (
                <div aria-disabled="true" className="flex h-full flex-col gap-2 rounded-xl border border-dashed border-border p-card text-muted-foreground">
                  <CardTop stage={stage} available={false} />
                  <p className="line-clamp-2 text-caption">{stage.purpose}</p>
                </div>
              )}
            </li>
          ))}
        </ol>
        {!manager && <p className="text-caption text-muted-foreground">More of your records will appear here as EMS grows.</p>}
      </div>
    </ProtectedRoute>
  );
}

function CardTop({ stage, available }: { stage: LifecycleModule; available: boolean }) {
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center justify-between gap-2">
        <span className="text-caption font-semibold text-muted-foreground">{stage.number === 0 ? "Start here" : moduleLabel(stage)}</span>
        <Badge variant={available ? "success" : "neutral"}>{available ? "In use" : "Coming"}</Badge>
      </span>
      <span className={available ? "font-semibold" : "font-medium"}>{stage.shortTitle}</span>
    </span>
  );
}

function OnboardingFigures() {
  const token = useAuthStore((state) => state.accessToken);
  const imports = useQuery({
    queryKey: ["ems-onboarding-batches"],
    queryFn: () => EmsService.listOnboardingBatches(token!),
    enabled: !!token,
  });
  const n = imports.data ? onboardingNumbers(imports.data) : null;
  return (
    <LifecycleNumbers items={[
      { label: "Open imports", value: n?.openImports ?? DASH },
      { label: "Need fixing", value: n?.needsFixing ?? DASH },
      { label: "Ready to register", value: n?.ready ?? DASH },
    ]} />
  );
}

function LeaveAttendanceFigures() {
  const data = useLeaveAttendance();
  const attendance = data.attendance;
  if (data.view === "own") {
    const left = data.balances.reduce((total, row) => total + row.left, 0);
    const next = data.upcoming[0];
    return (
      <LifecycleNumbers items={[
        ...(data.hasLeave ? [
          { label: "Leave days left", value: data.balances.length ? left : DASH },
          { label: "Next leave", value: next ? shortDate(next.startDate) : "None" },
        ] : []),
        ...(data.hasWork ? [{ label: "Today", value: !attendance ? DASH : attendance.onLeave ? "On leave" : attendance.present ? "In" : "Not in" }] : []),
      ]} />
    );
  }
  return (
    <LifecycleNumbers items={[
      ...(data.hasLeave ? [
        { label: "On leave today", value: data.loading ? DASH : data.onLeave.length },
        { label: "Waiting approval", value: data.loading ? DASH : data.waiting.length },
      ] : []),
      ...(data.hasWork ? [{ label: "Clocked in today", value: attendance ? `${attendance.present}/${attendance.expected}` : DASH }] : []),
    ]} />
  );
}
