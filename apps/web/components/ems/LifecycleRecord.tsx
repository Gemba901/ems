"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/patterns/SectionCard";
import { LoadingState } from "@/components/patterns/LoadingState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useAuthStore } from "@/store/auth.store";
import { EmsLifecycleService, type LifecycleCompletion, type OriginDetail } from "@/services/ems-lifecycle.service";
import {
  completionTone, longDate, moduleRows, originGroups, originHeading, ownerLabel, setupSentence, uncountedModules,
  type RecordViewer,
} from "./lifecycle-record";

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
export function CompletionByModule({ completion, viewer }: { completion: LifecycleCompletion; viewer: RecordViewer }) {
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
              <span className="min-w-0 font-medium">{row.number === 0 ? "Onboarding information" : `Module ${row.number} · ${row.shortTitle}`}</span>
              <Badge variant={completionTone(row.percent)}>{row.percent}%</Badge>
            </div>
            <Progress value={row.percent} aria-label={`${row.shortTitle}: ${row.percent}% complete`} />
            {row.gaps.length > 0 && (
              <p className="text-caption text-muted-foreground">
                Missing: {row.gaps.map((gap) => `${gap.label} (${ownerLabel(gap.owners, viewer)})`).join(", ")}
              </p>
            )}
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

/**
 * A person's own life cycle. "all" (My profile) shows completion by module and where onboarding details came from;
 * "onboarding" (the life cycle's Onboarding page) shows only the onboarding details, not a repeat of the profile.
 */
export function MyLifecycle({ part = "all" }: { part?: "all" | "onboarding" }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const query = useQuery({
    queryKey: ["ems-lifecycle-me"],
    queryFn: () => EmsLifecycleService.mine(accessToken!),
    enabled: !!accessToken,
  });
  if (query.isLoading) return <LoadingState label="Loading your record…" />;
  if (query.error) return <ErrorState title="Your record couldn't be loaded" description={(query.error as Error).message} onRetry={() => void query.refetch()} />;
  if (!query.data) return null;
  const { setup, completion, origin } = query.data;
  if (part === "onboarding")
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
  return (
    <div className="space-y-section">
      <SectionCard title="My record" description={setupSentence(setup)}>
        <CompletionByModule completion={completion} viewer="self" />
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
      <SectionCard title="Record completeness by life-cycle module">
        <CompletionByModule completion={completion} viewer="hr" />
      </SectionCard>
      <SectionCard title="Onboarding details since the import">
        <RecordOriginList origin={origin} viewer="hr" />
      </SectionCard>
    </div>
  );
}
