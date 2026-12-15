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
import { canViewDepartments } from "./organisation-navigation";
import { LifecycleNumbers } from "./LifecycleNumbers";
import { FlowLegend, LifecycleFlow } from "./LifecycleFlow";
import { canSeeFlows } from "./lifecycle-flows";
import { useEmsHome } from "./EmsBreadcrumbs";
import { CompletenessOverview, useLifecycleOverview } from "./LifecycleOverview";
import { LoadingState } from "@/components/patterns/LoadingState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { CompletionDonut } from "./CompletionDonut";
import { useMyLifecycle } from "./LifecycleRecord";
import { useLeaveAttendance } from "./useLeaveAttendance";
import { shortDate } from "./leave-attendance-summary";
import {
  LIFECYCLE_MODULES,
  moduleAvailability,
  moduleLabel,
  onboardingNumbers,
  type LifecycleModule,
} from "./lifecycle-modules";

const DASH = "—";

export type LifecycleTab = "modules" | "completeness";
const TAB_ADDRESS: Record<LifecycleTab, string> = { modules: "/ems/lifecycle", completeness: "/ems/lifecycle/completeness" };

/**
 * Employee life cycle: the modules in use, with live numbers; the rest of the workbook's modules as "Coming".
 * HR, Admin and HODs also get Record completeness, which has its own address (/ems/lifecycle/completeness) so the
 * Dashboard can link straight to it.
 */
export function LifecycleHub({ initialTab = "modules" }: { initialTab?: LifecycleTab }) {
  const role = useAuthStore((state) => state.user?.roleLevel);
  const manager = canViewDepartments(role);
  const emsHome = useEmsHome();
  const { hasModule } = useOrgModules();
  const cards = LIFECYCLE_MODULES.map((stage) => ({ stage, ...moduleAvailability(stage, hasModule, manager) }))
    // Everyone sees their whole life cycle, including what's coming; HR-only modules (imports) stay with HR.
    .filter((card) => manager || !card.stage.managersOnly);

  // Data flows are about how BEES works, not about anyone, so everyone who manages people sees them.
  const flows = canSeeFlows(role);
  const analytics = manager || role === "HOD";
  const completion = useModuleCompletion(analytics);
  const cardList = (
    // items-start: opening one card's data flow doesn't stretch the other cards in its row.
    <ol className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map(({ stage, status, href }) => (
        <li key={stage.slug} className="min-w-0">
          {status === "available" && href ? (
            // The card's main area opens the module; the data-flow arrow sits below it, outside the link.
            <div className="flex flex-col rounded-xl border border-foreground/20 bg-card text-card-foreground shadow-xs transition-colors has-[a:hover]:border-primary/60">
              <Link
                href={href}
                className="flex flex-1 flex-col gap-3 rounded-xl p-card transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <CardTop stage={stage} available completion={completion.get(stage.slug)} />
                {stage.slug === "onboarding" ? (manager ? <OnboardingFigures /> : <MyOnboardingFigures />)
                  : stage.slug === "attendance-leave" ? <LeaveAttendanceFigures /> : null}
              </Link>
              {flows && <div className="px-card pb-3"><LifecycleFlow slug={stage.slug} title={stage.shortTitle} /></div>}
            </div>
          ) : (
            <div className="flex flex-col gap-2 rounded-xl border border-dashed border-foreground/30 p-card">
              <div className="flex flex-1 flex-col gap-2 text-muted-foreground">
                <CardTop stage={stage} available={false} completion={completion.get(stage.slug)} />
                <p className="line-clamp-2 text-caption">{stage.purpose}</p>
              </div>
              {flows && <LifecycleFlow slug={stage.slug} title={stage.shortTitle} />}
            </div>
          )}
        </li>
      ))}
    </ol>
  );

  return (
    <ProtectedRoute>
      <div className="space-y-section">
        <PageHeader
          breadcrumbs={[{ label: "EMS", href: emsHome }, { label: manager ? "Employee life cycle" : "My records" }]}
          title={manager ? "Employee life cycle" : "My records"}
          description={manager
            ? "Every stage of an employee's record, from joining to leaving. Modules in use show today's figures."
            : "Your details in each part of your employment, from joining to leaving."}
        />
        {analytics ? (
          // HR, Admin and HODs: the modules and the record completeness figures on separate tabs.
          <Tabs
            defaultValue={initialTab}
            // Keep the address in step with the tab, so refreshing or sharing the page opens the same tab.
            onValueChange={(value) => window.history.replaceState(null, "", TAB_ADDRESS[value as LifecycleTab])}
            className="gap-section"
          >
            <TabsList variant="line" aria-label="Employee life cycle views">
              <TabsTrigger value="modules" className="flex-none px-3">Modules</TabsTrigger>
              <TabsTrigger value="completeness" className="flex-none px-3">Record completeness</TabsTrigger>
            </TabsList>
            <TabsContent value="modules" className="space-y-4">
              {flows && <FlowLegend />}
              {completion.size > 0 && <p className="text-caption text-muted-foreground">Rings: average record completeness in each module.</p>}
              {cardList}
            </TabsContent>
            <TabsContent value="completeness"><Completeness linkPeople={manager} /></TabsContent>
          </Tabs>
        ) : (
          <>
            {completion.size > 0 && <p className="text-caption text-muted-foreground">Rings: how complete your record is in each module.</p>}
            {cardList}
            <p className="text-caption text-muted-foreground">More of your records will appear here as EMS grows.</p>
          </>
        )}
      </div>
    </ProtectedRoute>
  );
}

/**
 * Completion per module for the cards' rings: the company's or department's average for HR and HODs, the person's
 * own record for everyone else. Modules BEES holds no details for yet have no ring.
 */
function useModuleCompletion(analytics: boolean) {
  const overview = useLifecycleOverview(analytics);
  // The person's own record, only fetched when the cards need it (HR's cards show averages instead).
  const mine = useMyLifecycle(!analytics);
  const label = analytics ? "Average record" : "Your record";
  const rows = analytics
    ? overview.data?.completion.modules.map((row) => [row.slug, row.average] as const)
    : mine.data?.completion.modules.map((row) => [row.slug, row.percent] as const);
  return new Map((rows ?? []).map(([slug, percent]) => [slug, { percent, label }]));
}

function CardTop({ stage, available, completion }: {
  stage: LifecycleModule; available: boolean; completion?: { percent: number; label: string };
}) {
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center justify-between gap-2">
        <span className="text-caption font-semibold text-muted-foreground">{stage.number === 0 ? "Start here" : moduleLabel(stage)}</span>
        <Badge variant={available ? "success" : "neutral"}>{available ? "In use" : "Coming"}</Badge>
      </span>
      <span className="flex items-center justify-between gap-3">
        <span className={available ? "font-semibold" : "font-medium"}>{stage.shortTitle}</span>
        {completion && (
          <span className="flex shrink-0 items-center gap-2 text-caption text-muted-foreground" title={`${completion.label}: ${completion.percent}% complete`}>
            <CompletionDonut percent={completion.percent} label={`${stage.shortTitle}, ${completion.label.toLowerCase()}`} />
          </span>
        )}
      </span>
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
  const mine = useMyLifecycle();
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
