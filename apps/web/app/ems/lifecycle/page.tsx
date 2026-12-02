"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { PageHeader } from "@/components/patterns/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuthStore } from "@/store/auth.store";
import { useOrgModules } from "@/hooks/useOrgModules";
import { EmsService } from "@/services/ems.service";
import { canViewDepartments } from "@/components/ems/organisation-navigation";
import { LifecycleNumbers } from "@/components/ems/LifecycleNumbers";
import { CompletenessOverview, useLifecycleOverview } from "@/components/ems/LifecycleOverview";
import { LoadingState } from "@/components/patterns/LoadingState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { EmsLifecycleService } from "@/services/ems-lifecycle.service";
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
    // Everyone sees their whole life cycle, including what's coming; HR-only modules (imports) stay with HR.
    .filter((card) => manager || !card.stage.managersOnly);

  const cardList = (
    <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map(({ stage, status, href }) => (
        <li key={stage.slug} className="min-w-0">
          {status === "available" && href ? (
            <Link
              href={href}
              className="flex h-full flex-col gap-3 rounded-xl border border-foreground/20 bg-card p-card text-card-foreground shadow-xs transition-colors hover:border-primary/60 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <CardTop stage={stage} available />
              {stage.slug === "onboarding" ? (manager ? <OnboardingFigures /> : <MyOnboardingFigures />)
                : stage.slug === "attendance-leave" ? <LeaveAttendanceFigures /> : null}
            </Link>
          ) : (
            <div aria-disabled="true" className="flex h-full flex-col gap-2 rounded-xl border border-dashed border-foreground/30 p-card text-muted-foreground">
              <CardTop stage={stage} available={false} />
              <p className="line-clamp-2 text-caption">{stage.purpose}</p>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
  const analytics = manager || role === "HOD";

  return (
    <ProtectedRoute>
      <div className="space-y-section">
        <PageHeader
          title="Employee life cycle"
          description={manager
            ? "Every stage of an employee's record, from joining to leaving. Modules in use show today's figures."
            : "Your records across the employee life cycle."}
        />
        {analytics ? (
          // HR, Admin and HODs: the modules and the record completeness figures on separate tabs.
          <Tabs defaultValue="modules" className="gap-section">
            <TabsList variant="line" aria-label="Employee life cycle views">
              <TabsTrigger value="modules" className="flex-none px-3">Modules</TabsTrigger>
              <TabsTrigger value="completeness" className="flex-none px-3">Record completeness</TabsTrigger>
            </TabsList>
            <TabsContent value="modules">{cardList}</TabsContent>
            <TabsContent value="completeness"><Completeness linkPeople={manager} /></TabsContent>
          </Tabs>
        ) : (
          <>
            {cardList}
            <p className="text-caption text-muted-foreground">More of your records will appear here as EMS grows.</p>
          </>
        )}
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
  const overview = useLifecycleOverview();
  const n = imports.data ? onboardingNumbers(imports.data) : null;
  return (
    <LifecycleNumbers items={[
      { label: "Open imports", value: n?.openImports ?? DASH },
      { label: "Need fixing", value: n?.needsFixing ?? DASH },
      { label: `Registered in ${new Date().toLocaleDateString("en-GB", { month: "short" })}`, value: overview.data?.onboarding?.registeredThisMonth ?? DASH },
    ]} />
  );
}

/** Staff: when their record was set up and what's still missing. */
function MyOnboardingFigures() {
  const token = useAuthStore((state) => state.accessToken);
  const mine = useQuery({ queryKey: ["ems-lifecycle-me"], queryFn: () => EmsLifecycleService.mine(token!), enabled: !!token });
  const missing = mine.data?.origin.filter((detail) => detail.origin === "MISSING").length;
  return (
    <LifecycleNumbers items={[
      { label: "Set up", value: mine.data ? shortDate(mine.data.setup.setUpOn) : DASH },
      { label: "Details missing", value: missing ?? DASH },
      { label: "Record complete", value: mine.data ? `${mine.data.completion.overall}%` : DASH },
    ]} />
  );
}

/** HR and HODs: record completeness for the company or their department. */
function Completeness({ linkPeople }: { linkPeople: boolean }) {
  const overview = useLifecycleOverview();
  if (overview.isLoading) return <LoadingState label="Loading record completeness…" />;
  if (overview.error) return <ErrorState title="Record completeness couldn't be loaded" description={(overview.error as Error).message} onRetry={() => void overview.refetch()} />;
  return overview.data ? <CompletenessOverview completion={overview.data.completion} scope={overview.data.scope} linkPeople={linkPeople} /> : null;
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
