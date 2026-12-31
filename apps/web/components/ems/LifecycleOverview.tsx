"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { SectionCard } from "@/components/patterns/SectionCard";
import { DataTable } from "@/components/patterns/DataTable";
import { StatCard } from "@/components/patterns/StatCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useAuthStore } from "@/store/auth.store";
import { EmsLifecycleService, type CompletenessPerson, type LifecycleOverview } from "@/services/ems-lifecycle.service";
import { LIFECYCLE_MODULES } from "./lifecycle-modules";
import { completionTone } from "./lifecycle-record";
import { RECORD_BANDS, REQUIRED_OPTIONS, departmentKey, inDepartment, matchesPerson, mostOftenMissing } from "./completeness-people";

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
const PEOPLE_ID = "completeness-people";

function PersonName({ person, link }: { person: CompletenessPerson; link: boolean }) {
  return link
    ? <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/ems/employees/${person.id}`}>{person.name}</Link>
    : <span className="font-medium">{person.name}</span>;
}

/**
 * Record completeness for the company (HR, Admin) or a HOD's department: three headline figures, completion by
 * module, who needs attention first, departments (company only) and a searchable table of everyone.
 */
export function CompletenessOverview({ completion, scope, linkPeople }: { completion: Completion; scope: LifecycleOverview["scope"]; linkPeople: boolean }) {
  const [department, setDepartment] = useState<string | null>(null);
  const missingRequired = completion.people - completion.requiredComplete;
  const top = mostOftenMissing(completion.requiredMissingByDetail);
  const attention = completion.everyone.filter((person) => person.requiredMissing.length || person.overall < 100).slice(0, 5);
  const chosen = department === null ? null : completion.departments.find((row) => departmentKey(row.departmentId) === department);
  const people = inDepartment(completion.everyone, department);

  function showPeople(key: string | null) {
    setDepartment(key);
    document.getElementById(PEOPLE_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="space-y-section">
      <p className="text-caption text-muted-foreground">
        {completion.people} current staff{scope === "department" ? " in your department" : ""} · every detail counts the same;
        required onboarding details are counted apart.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Average record" value={`${completion.average}%`} description="Across the modules BEES holds today" />
        <StatCard
          label="Missing required details"
          value={missingRequired}
          description={`of ${completion.people} ${completion.people === 1 ? "person" : "people"}`}
        />
        <StatCard
          label="Most often missing"
          value={top ? <span className="block truncate" title={top.label}>{top.label}</span> : "Nothing"}
          description={top
            ? `${top.people} ${top.people === 1 ? "person" : "people"}${top.next.length ? ` · then ${top.next.join(", ")}` : ""}`
            : "Every record has its required details"}
        />
      </div>

      <div className="grid items-start gap-section lg:grid-cols-2">
        <SectionCard title="By life-cycle module" description="Average completion of each module's details.">
          <ul className="space-y-3" aria-label="Average completion by life-cycle module">
            {completion.modules.map((row) => (
              <li key={row.slug} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-caption">
                  <span className="min-w-0 truncate">{moduleTitle(row.slug)}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{row.average}%</span>
                </div>
                <Progress value={row.average} aria-label={`${moduleTitle(row.slug)}: ${row.average}% on average`} />
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard
          title="Needs attention first"
          description="Missing the most required details, then the lowest records."
          actions={<Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => showPeople(null)}>See everyone</Button>}
        >
          {attention.length ? (
            <ul className="divide-y divide-border">
              {attention.map((person) => (
                <li key={person.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="min-w-0 flex-1">
                    <PersonName person={person} link={linkPeople} />
                    <span className="block text-caption text-muted-foreground">
                      {[person.department, person.requiredMissing.length ? `missing ${person.requiredMissing.join(", ")}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Badge className="shrink-0" variant={completionTone(person.overall)}>{person.overall}%</Badge>
                </li>
              ))}
            </ul>
          ) : <p className="text-body text-muted-foreground">Every record is complete.</p>}
        </SectionCard>
      </div>

      {scope === "company" && (
        <SectionCard title="By department" description="Lowest average first. Choose a department to see its people below.">
          <DataTable
            caption="Record completeness by department"
            rows={completion.departments}
            getRowId={(row) => departmentKey(row.departmentId)}
            pageSize={8}
            columns={[
              { id: "name", header: "Department", sortValue: (row) => row.name,
                cell: (row) => (
                  <Button type="button" variant="link" size="sm" className="h-auto px-0 font-medium"
                    aria-label={`Show the people in ${row.name}`} onClick={() => showPeople(departmentKey(row.departmentId))}>
                    {row.name}
                  </Button>
                ) },
              { id: "people", header: "People", cell: (row) => row.people, sortValue: (row) => row.people },
              { id: "average", header: "Average record", cell: (row) => <Badge variant={completionTone(row.average)}>{row.average}%</Badge>, sortValue: (row) => row.average },
              { id: "required", header: "Missing required", cell: (row) => row.requiredMissing, sortValue: (row) => row.requiredMissing },
            ]}
          />
        </SectionCard>
      )}

      <div id={PEOPLE_ID} className="scroll-mt-16">
        <SectionCard
          title={chosen ? `People in ${chosen.name}` : "People"}
          description="Missing the most required details first. Sort by any column."
          actions={chosen ? (
            <Badge variant="outline" className="gap-1">
              Department: {chosen.name}
              <Button type="button" variant="ghost" size="icon-xs" aria-label="Show every department" onClick={() => setDepartment(null)}>
                <X aria-hidden="true" />
              </Button>
            </Badge>
          ) : undefined}
        >
          <DataTable
            caption={chosen ? `Record completeness: people in ${chosen.name}` : "Record completeness: everyone"}
            rows={people}
            getRowId={(row) => row.id}
            pageSize={25}
            searchText={(row) => [row.name, row.jobTitle, row.department].filter(Boolean).join(" ")}
            filters={[
              { id: "required", label: "Required details", options: [...REQUIRED_OPTIONS] },
              { id: "band", label: "Record", options: RECORD_BANDS.map(({ value, label }) => ({ value, label })) },
            ]}
            matchesFilters={(row, values) => matchesPerson(row, values.filters)}
            emptyTitle="Nobody matches"
            columns={[
              { id: "name", header: "Name", sortValue: (row) => row.name,
                cell: (row) => (
                  <span className="block min-w-0">
                    <PersonName person={row} link={linkPeople} />
                    {row.jobTitle && <span className="block text-caption text-muted-foreground">{row.jobTitle}</span>}
                  </span>
                ) },
              ...(scope === "company" ? [{ id: "department", header: "Department", sortValue: (row: CompletenessPerson) => row.department ?? "",
                cell: (row: CompletenessPerson) => row.department ?? <span className="text-muted-foreground">None</span> }] : []),
              { id: "overall", header: "Record", sortValue: (row) => row.overall,
                cell: (row) => <Badge variant={completionTone(row.overall)}>{row.overall}%</Badge> },
              { id: "required", header: "Required missing", sortValue: (row) => row.requiredMissing.length,
                cell: (row) => row.requiredMissing.length
                  ? <span className="text-caption"><span className="font-medium text-danger">{row.requiredMissing.length}</span> · {row.requiredMissing.join(", ")}</span>
                  : <span className="text-caption text-muted-foreground">None</span> },
            ]}
          />
        </SectionCard>
      </div>
    </div>
  );
}
