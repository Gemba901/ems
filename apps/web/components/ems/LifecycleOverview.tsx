"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/patterns/SectionCard";
import { DataTable } from "@/components/patterns/DataTable";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useAuthStore } from "@/store/auth.store";
import { EmsLifecycleService, type LifecycleOverview } from "@/services/ems-lifecycle.service";
import { LIFECYCLE_MODULES } from "./lifecycle-modules";
import { completionTone } from "./lifecycle-record";

/** Completion for the company (HR, Admin) or a HOD's department; shared by the life cycle and Onboarding pages. */
export function useLifecycleOverview(enabled = true) {
  const accessToken = useAuthStore((state) => state.accessToken);
  return useQuery({
    queryKey: ["ems-lifecycle-overview"],
    queryFn: () => EmsLifecycleService.overview(accessToken!),
    enabled: enabled && !!accessToken,
    staleTime: 60_000,
  });
}

type Completion = LifecycleOverview["completion"];
const moduleTitle = (slug: string) => LIFECYCLE_MODULES.find((stage) => stage.slug === slug)?.shortTitle ?? slug;

/** Record completeness across the company or a department: required details, modules, departments, and who needs attention. */
export function CompletenessOverview({ completion, scope, linkPeople }: { completion: Completion; scope: LifecycleOverview["scope"]; linkPeople: boolean }) {
  const missingRequired = completion.people - completion.requiredComplete;
  return (
    <SectionCard
      title={scope === "company" ? "Record completeness" : "Record completeness in your department"}
      description={`${completion.people} current staff · every detail counts the same; required onboarding details are shown apart.`}
    >
      <div className="space-y-section">
      <div className="grid gap-section lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-caption text-muted-foreground">Average record</dt>
              <dd className="text-section-title tabular-nums">{completion.average}%</dd>
            </div>
            <div>
              <dt className="text-caption text-muted-foreground">Missing required details</dt>
              <dd className="text-section-title tabular-nums">{missingRequired}<span className="text-body text-muted-foreground"> of {completion.people} people</span></dd>
            </div>
          </dl>
          {completion.requiredMissingByDetail.length > 0 && (
            <p className="text-caption text-muted-foreground">
              Most often missing: {completion.requiredMissingByDetail.slice(0, 4).map((row) => `${row.label} (${row.people})`).join(", ")}
            </p>
          )}
          <ul className="space-y-3" aria-label="Average completion by life-cycle module">
            {completion.modules.map((row) => (
              <li key={row.slug} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-caption">
                  <span className="min-w-0 truncate">{moduleTitle(row.slug)}</span>
                  <span className="tabular-nums text-muted-foreground">{row.average}%</span>
                </div>
                <Progress value={row.average} aria-label={`${moduleTitle(row.slug)}: ${row.average}% on average`} />
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <div>
            <h3 className="text-body font-medium">Needs attention first</h3>
            <ul className="mt-2 divide-y divide-border">
              {completion.lowest.map((person) => (
                <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    {linkPeople
                      ? <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/ems/employees/${person.id}`}>{person.name}</Link>
                      : <span className="font-medium">{person.name}</span>}
                    <span className="block text-caption text-muted-foreground">
                      {[person.department, person.requiredMissing.length ? `missing ${person.requiredMissing.join(", ")}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Badge variant={completionTone(person.overall)}>{person.overall}%</Badge>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      {scope === "company" && (
        <DataTable
          caption="By department, lowest first"
          rows={completion.departments}
          getRowId={(row) => row.departmentId ?? "none"}
          pageSize={8}
          columns={[
            { id: "name", header: "Department", cell: (row) => row.name, sortValue: (row) => row.name },
            { id: "people", header: "People", cell: (row) => row.people, sortValue: (row) => row.people },
            { id: "average", header: "Average record", cell: (row) => <Badge variant={completionTone(row.average)}>{row.average}%</Badge>, sortValue: (row) => row.average },
            { id: "required", header: "Missing required details", cell: (row) => row.requiredMissing, sortValue: (row) => row.requiredMissing },
          ]}
        />
      )}
      </div>
    </SectionCard>
  );
}
