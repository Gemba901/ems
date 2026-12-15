"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/patterns/SectionCard";
import { LoadingState } from "@/components/patterns/LoadingState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useAuthStore } from "@/store/auth.store";
import { useOrgModules } from "@/hooks/useOrgModules";
import { EmsLifecycleService, type LifecycleCompletion, type OriginDetail } from "@/services/ems-lifecycle.service";
import {
  completionTone, longDate, missingSummary, moduleRows, myRecordSentence, originGroups, originHeading, ownerLabel, SELF_SERVICE_LIVE,
  setupSentence, uncountedModules,
  type RecordViewer,
} from "./lifecycle-record";
import { LIFECYCLE_MODULES, employeeModuleHref, lifecycleModule, moduleAvailability } from "./lifecycle-modules";
import { profileReturn, withReturn } from "./record-module";
import { CompletionDonut } from "./CompletionDonut";

/** Required onboarding details still missing: shown apart from the score so they stand out at any percentage. */
function RequiredDetails({ completion, viewer }: { completion: LifecycleCompletion; viewer: RecordViewer }) {
  if (!completion.requiredMissing.length)
    return <p className="text-body text-muted-foreground"><Badge variant="success">Required details complete</Badge></p>;
  return (
    <div role="status" className="rounded-lg border border-danger/30 bg-danger-subtle p-3">
      <p className="text-body font-medium text-danger">
        {completion.requiredMissing.length === 1 ? "1 required detail missing" : `${completion.requiredMissing.length} required details missing`}
      </p>
      <ul className="mt-1 text-caption text-danger">
        {completion.requiredMissing.map((gap) => (
          <li key={gap.field}>{gap.label} · {ownerLabel(gap.owners, viewer)}</li>
        ))}
      </ul>
    </div>
  );
}

/** Completion per life-cycle module, with each module's missing details and who fills them. */
export function CompletionByModule({ completion, viewer, moduleHref, live }: {
  completion: LifecycleCompletion; viewer: RecordViewer;
  /** Where a module's details open (HR: that person's module page), when it has a page. */
  moduleHref?: (slug: string) => string | undefined;
  /** For the person's own view: whether a module is in BEES yet (no "Missing" list for modules that aren't). */
  live?: (slug: string) => boolean;
}) {
  const uncounted = uncountedModules(completion);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-body">
          <span className="text-section-title tabular-nums">{completion.overall}%</span>{" "}
          <span className="text-muted-foreground">complete · {completion.filled} of {completion.total} details</span>
        </p>
      </div>
      <RequiredDetails completion={completion} viewer={viewer} />
      <ul className="divide-y divide-border">
        {moduleRows(completion).map((row) => (
          <li key={row.slug} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 font-medium">{row.number === 0 ? "Onboarding Details" : viewer === "hr" ? `Module ${row.number} · ${row.shortTitle}` : row.shortTitle}</span>
              <span className="flex items-center gap-2">
                {moduleHref?.(row.slug) && (
                  <Link className="text-caption text-primary underline-offset-4 hover:underline" href={moduleHref(row.slug)!}>
                    {viewer === "hr" ? "View and edit" : "Open"}<span className="sr-only"> {row.shortTitle}</span>
                  </Link>
                )}
                <Badge variant={completionTone(row.percent)}>{row.percent}%</Badge>
              </span>
            </div>
            <Progress value={row.percent} aria-label={`${row.shortTitle}: ${row.percent}% complete`} />
            {row.gaps.length > 0 && (live && !live(row.slug)
              ? <p className="text-caption text-muted-foreground">Not in BEES yet: these details get their own page when this module goes live.</p>
              : (
                <p className="text-caption text-muted-foreground">
                  Missing: {row.gaps.map((gap) => `${gap.label} (${ownerLabel(gap.owners, viewer)})`).join(", ")}
                </p>
              ))}
            {viewer === "hr" && row.inBees < row.workbookFieldCount && (
              <p className="text-caption text-muted-foreground">BEES holds {row.inBees} of this module&apos;s {row.workbookFieldCount} details so far.</p>
            )}
          </li>
        ))}
      </ul>
      {uncounted.length > 0 && (
        <p className="text-caption text-muted-foreground">
          Not counted until BEES holds their details: {uncounted.map((stage) => stage.shortTitle).join(", ")}.
        </p>
      )}
    </div>
  );
}

/** Onboarding details by where they came from. */
export function RecordOriginList({ origin, viewer }: { origin: readonly OriginDetail[]; viewer: RecordViewer }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {originGroups(origin).map((group) => (
        <div key={group.origin} className="min-w-0">
          <h3 className="flex items-center gap-2 text-body font-medium">
            {originHeading(group.origin, viewer)}
            <Badge variant={group.origin === "MISSING" ? "danger" : group.origin === "CHANGED" ? "info" : "neutral"}>{group.details.length}</Badge>
          </h3>
          <dl className="mt-1 space-y-1">
            {group.details.map((detail) => (
              <div key={detail.field} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 text-caption">
                <dt className="text-muted-foreground">{detail.label}</dt>
                <dd className="min-w-0 break-words">
                  {group.origin === "MISSING"
                    ? <span className="text-muted-foreground">{ownerLabel(detail.owners, viewer)} to add</span>
                    : <>{detail.value}{detail.wasValue && <span className="text-muted-foreground"> (was {detail.wasValue})</span>}</>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

/** The signed-in person's own life-cycle record (shared by My profile's tabs and the life cycle's cards). */
export function useMyLifecycle(enabled = true) {
  const accessToken = useAuthStore((state) => state.accessToken);
  return useQuery({
    queryKey: ["ems-lifecycle-me"],
    queryFn: () => EmsLifecycleService.mine(accessToken!),
    enabled: enabled && !!accessToken,
  });
}

function MyRecordState({ query }: { query: ReturnType<typeof useMyLifecycle> }) {
  if (query.isLoading) return <LoadingState label="Loading your record…" />;
  if (query.error) return <ErrorState title="Your record couldn't be loaded" description={(query.error as Error).message} onRetry={() => void query.refetch()} />;
  return null;
}

/**
 * The life cycle's Onboarding page for staff: their onboarding details and where each came from, not a repeat of
 * the profile.
 */
export function MyOnboardingDetails() {
  const query = useMyLifecycle();
  if (!query.data) return <MyRecordState query={query} />;
  const { setup, completion, origin } = query.data;
  return (
    <SectionCard
      title="My onboarding details"
      description={`${setupSentence(setup)} Details marked HR are updated by HR: ask them to fix anything wrong.`}
      actions={<Link className="text-body text-primary underline-offset-4 hover:underline" href="/ems/my-profile">My whole record</Link>}
    >
      <div className="space-y-4">
        <RequiredDetails completion={completion} viewer="self" />
        <RecordOriginList origin={origin} viewer="self" />
      </div>
    </SectionCard>
  );
}

/** My profile → Records: one card per life-cycle module with how complete the person's record is in it. */
export function MyModules() {
  const query = useMyLifecycle();
  const { hasModule } = useOrgModules();
  if (!query.data) return <MyRecordState query={query} />;
  const { completion } = query.data;
  const rows = new Map(moduleRows(completion).map((row) => [row.slug, row]));
  const sentence = myRecordSentence(completion);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-card">
        <CompletionDonut percent={completion.overall} label="Your record" size="md" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{sentence.head}</p>
          <p className="text-caption text-muted-foreground">
            {completion.filled} of {completion.total} details across the parts of your record BEES holds today.
            {sentence.required && <span className="text-danger"> {sentence.required}</span>}
          </p>
        </div>
      </div>
      <ol className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {LIFECYCLE_MODULES.filter((stage) => !stage.managersOnly).map((stage) => {
          const row = rows.get(stage.slug);
          const { href } = moduleAvailability(stage, hasModule, false);
          return (
            <li key={stage.slug} className={`flex min-w-0 flex-col gap-3 rounded-xl p-card ${row || href
              ? "border border-foreground/20 bg-card" : "border border-dashed border-foreground/30 text-muted-foreground"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {/* Staff see the module's name only; "Module 2" is the team's numbering. */}
                  {stage.number === 0 && <p className="text-caption font-semibold text-muted-foreground">Start here</p>}
                  <p className={row || href ? "font-semibold" : "font-medium"}>{stage.shortTitle}</p>
                </div>
                {row && href ? <CompletionDonut percent={row.percent} label={stage.shortTitle} />
                  // In use but holding nothing of the person's record (e.g. Attendance & leave): nothing to complete.
                  : href ? <Badge variant="success">In use</Badge> : <Badge variant="neutral">Not in BEES yet</Badge>}
              </div>
              {row && href ? (
                row.gaps.length
                  ? <p className="text-caption text-foreground"><span className="font-semibold">{missingSummary(row.gaps)}.</span> {SELF_SERVICE_LIVE ? "" : "HR adds these."}</p>
                  : <p className="text-caption text-muted-foreground">Everything BEES holds here is filled in.</p>
              ) : (
                // Not in BEES yet: what it's for, and how much of it other parts of BEES already hold.
                <>
                  <p className="line-clamp-2 text-caption">{stage.purpose}</p>
                  {row && row.percent > 0 && <p className="text-caption text-muted-foreground">{row.percent}% of it is already on your record from other parts of BEES.</p>}
                </>
              )}
              {href && <Link className="text-body text-primary underline-offset-4 hover:underline" href={`${href}?from=my-profile`}>Open {stage.shortTitle}</Link>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** My profile → Analytics: record completeness and where onboarding details came from (performance joins later). */
export function MyAnalytics() {
  const query = useMyLifecycle();
  const { hasModule } = useOrgModules();
  if (!query.data) return <MyRecordState query={query} />;
  const { setup, completion, origin } = query.data;
  return (
    <div className="space-y-section">
      <SectionCard title="Record completeness" description={setupSentence(setup)}>
        <CompletionByModule completion={completion} viewer="self"
          live={(slug) => { const stage = lifecycleModule(slug); return !!stage && !!moduleAvailability(stage, hasModule, false).href; }} />
      </SectionCard>
      <SectionCard
        title="My onboarding details"
        description="Where each of your onboarding details came from. Details marked HR are updated by HR: ask them to fix anything wrong."
      >
        <RecordOriginList origin={origin} viewer="self" />
      </SectionCard>
    </div>
  );
}

/** My profile's side panel: the same completion as the Modules and Analytics tabs, so there's one number. */
export function MyCompletenessPanel() {
  const query = useMyLifecycle();
  const completion = query.data?.completion;
  const required = completion?.requiredMissing.length ?? 0;
  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-5 py-3"><h2 className="text-sm font-semibold">Record completeness</h2></header>
      <div className="flex items-center gap-4 p-5">
        {completion ? <CompletionDonut percent={completion.overall} label="Your record" size="md" /> : <span className="text-caption text-muted-foreground">{query.isLoading ? "Loading…" : "—"}</span>}
        {completion && (
          <p className="min-w-0 text-caption text-muted-foreground">
            {required ? <span className="font-medium text-danger">{required} required {required === 1 ? "detail" : "details"} missing. </span> : null}
            {completion.overall < 100 || required
              ? <>The <span className="font-medium text-foreground">Modules</span> and <span className="font-medium text-foreground">Analytics</span> tabs show what&apos;s missing and who fills it.</>
              : "Everything BEES holds about you is filled in."}
          </p>
        )}
      </div>
    </section>
  );
}

/** HR's view of someone's life cycle, with who imported and who registered them. */
export function EmployeeLifecycle({ employeeId }: { employeeId: string }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const query = useQuery({
    queryKey: ["ems-lifecycle-employee", employeeId],
    queryFn: () => EmsLifecycleService.employee(employeeId, accessToken!),
    enabled: !!accessToken && !!employeeId,
  });
  if (query.isLoading) return <LoadingState label="Loading life cycle…" />;
  if (query.error) return <ErrorState title="The life cycle couldn't be loaded" description={(query.error as Error).message} onRetry={() => void query.refetch()} />;
  if (!query.data) return null;
  const { setup, completion, origin } = query.data;
  const source = setup.import;
  return (
    <div className="space-y-section">
      <SectionCard
        title="Record set-up"
        actions={source ? (
          <Link className="text-body text-primary underline-offset-4 hover:underline" href={`/ems/onboarding/${source.batchId}`}>Open import</Link>
        ) : undefined}
      >
        {source ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-caption text-muted-foreground">Import</dt>
              <dd>{source.label || source.sourceFileName || "Untitled import"}{source.rowNumber ? ` · row ${source.rowNumber}` : ""}</dd></div>
            <div><dt className="text-caption text-muted-foreground">Imported</dt>
              <dd>{longDate(source.importedAt)}{source.importedBy ? ` by ${source.importedBy.name}` : ""}</dd></div>
            <div><dt className="text-caption text-muted-foreground">Registered</dt>
              <dd>{longDate(source.registeredAt)}{source.registeredBy ? ` by ${source.registeredBy.name}` : " (who registered wasn't recorded then)"}</dd></div>
          </dl>
        ) : (
          <p className="text-body text-muted-foreground">Added to BEES on {longDate(setup.setUpOn)}, not from an import.</p>
        )}
      </SectionCard>
      <div id="life-cycle" className="scroll-mt-24">
        <SectionCard title="Record completeness by life-cycle module">
          <CompletionByModule completion={completion} viewer="hr" moduleHref={(slug) => {
            const href = employeeModuleHref(employeeId, slug);
            return href && withReturn(href, profileReturn(employeeId, "life-cycle"));
          }} />
        </SectionCard>
      </div>
      <SectionCard title="Onboarding details since the import">
        <RecordOriginList origin={origin} viewer="hr" />
      </SectionCard>
    </div>
  );
}
