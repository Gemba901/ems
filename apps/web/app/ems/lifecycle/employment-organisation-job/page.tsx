"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FolderOpen } from "lucide-react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { DashboardPageTemplate } from "@/components/templates/DashboardPageTemplate";
import { DataTable } from "@/components/patterns/DataTable";
import { LoadingState } from "@/components/patterns/LoadingState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuthStore } from "@/store/auth.store";
import { useEmsHome } from "@/components/ems/EmsBreadcrumbs";
import { EMPLOYMENT_QUERY_KEY, EmsEmploymentService } from "@/services/ems-employment.service";
import { EmploymentRecordCard } from "@/components/ems/employment/EmploymentRecordCard";
import { JobDescriptionLibrary } from "@/components/ems/employment/JobDescriptionLibrary";
import { personSearchRank } from "@/components/ems/employment/people-search";
import type { EmploymentPerson, JdStatus, RenewalStatus } from "@/components/ems/employment/employment-types";
import {
  JD_STATUS_LABELS, JD_STATUS_TONES, RENEWAL_LABELS, calendarDay, daysRemainingLabel, renewalLabel, renewalTone,
} from "@/components/ems/employment/renewal-status";

/** HR and admins see the whole company; a HOD their department. Everyone else gets their own record. */
const MANAGES = new Set(["SUPER_ADMIN", "ADMIN", "HR", "HOD"]);
/** Same as the API's ACTIVE_EMPLOYMENT_STATUSES. */
const ACTIVE = new Set(["ACTIVE", "PROBATION"]);

/** Module 4, Employment, organisation & job control. */
export default function EmploymentOrganisationJobPage() {
  const role = useAuthStore((s) => s.user?.roleLevel);
  return (
    <ProtectedRoute>
      {role && MANAGES.has(role)
        ? <Suspense fallback={<LoadingState label="Loading employment records…" />}><ManagerView hod={role === "HOD"} /></Suspense>
        : <OwnView />}
    </ProtectedRoute>
  );
}

function useBreadcrumbs() {
  const emsHome = useEmsHome();
  return [{ label: "EMS", href: emsHome }, { label: "Employee life cycle", href: "/ems/lifecycle" }, { label: "Employment & job" }];
}

function OwnView() {
  const breadcrumbs = useBreadcrumbs();
  return (
    <DashboardPageTemplate
      header={{ breadcrumbs, title: "Employment & job", description: "Your contract, who you report to, your role and your job description." }}
      stats={[]}
      charts={[]}
    >
      <EmploymentRecordCard />
    </DashboardPageTemplate>
  );
}

function ManagerView({ hod }: { hod: boolean }) {
  const token = useAuthStore((s) => s.accessToken);
  const breadcrumbs = useBreadcrumbs();
  // ?employee=<id> opens that person's record, e.g. from the Master Data profile.
  const linked = useSearchParams().get("employee");
  const [openId, setOpenId] = useState<string | null>(linked);
  const [showLeavers, setShowLeavers] = useState(false);
  const query = useQuery({
    queryKey: [EMPLOYMENT_QUERY_KEY, "people"],
    queryFn: () => EmsEmploymentService.people(token ?? ""),
    enabled: !!token,
  });
  const all = query.data ?? [];
  const people = showLeavers ? all : all.filter((p) => ACTIVE.has(p.employmentStatus));
  const current = all.filter((p) => ACTIVE.has(p.employmentStatus));
  const count = (fn: (p: EmploymentPerson) => boolean) => (query.data ? current.filter(fn).length : "…");
  const open = all.find((p) => p.employeeId === openId) ?? null;

  return (
    <DashboardPageTemplate
      header={{
        breadcrumbs,
        title: "Employment, organisation & job control",
        description: hod
          ? "Your department: reporting lines, level and grade, and job descriptions. HR keeps contracts and job titles."
          : "Contracts and renewals, departments and reporting lines with effective dates, roles and job descriptions.",
      }}
      stats={[
        { id: "expiring", label: "Contracts expiring soon", value: count((p) => p.renewalStatus === "EXPIRING_SOON"), description: "Ending within 60 days" },
        { id: "expired", label: "Contracts expired", value: count((p) => p.renewalStatus === "EXPIRED"), description: "Past the end date, still on staff" },
        { id: "no-contract", label: "No contract recorded", value: count((p) => p.renewalStatus === null) },
        { id: "jd", label: "JDs not yet accepted", value: count((p) => p.jobDescription === "NOT_ISSUED" || p.jobDescription === "PENDING"),
          description: "Not issued or awaiting acknowledgement" },
      ]}
      charts={[]}
      error={query.error?.message}
      onRetry={() => query.refetch()}
    >
      <Tabs defaultValue="people" className="gap-section">
        <TabsList variant="line" aria-label="Employment & job views">
          <TabsTrigger value="people" className="flex-none px-3">People</TabsTrigger>
          <TabsTrigger value="job-descriptions" className="flex-none px-3">Job descriptions</TabsTrigger>
        </TabsList>
        <TabsContent value="people" className="space-y-4">
          <div className="min-w-0 rounded-xl border border-border bg-card p-card">
            <DataTable
              caption={hod ? "People in your department" : "People"}
              rows={people}
              getRowId={(p) => p.employeeId}
              loading={query.isLoading}
              error={query.error?.message}
              onRetry={() => query.refetch()}
              emptyTitle="No people match"
              searchRank={(p, q) => personSearchRank(q, p)}
              searchLabel="Search by name or employee code"
              filters={[
                ...(hod ? [] : [{ id: "department", label: "Department", options: departmentOptions(all) }]),
                { id: "renewal", label: "Renewal", options: [
                  ...(Object.keys(RENEWAL_LABELS) as RenewalStatus[]).map((value) => ({ value, label: RENEWAL_LABELS[value] })),
                  { value: "NONE", label: "Not recorded" },
                ] },
                { id: "jd", label: "Job description", options: (Object.keys(JD_STATUS_LABELS) as JdStatus[]).map((value) => ({ value, label: JD_STATUS_LABELS[value] })) },
              ]}
              matchesFilters={(p, values) => {
                const { department, renewal, jd } = values.filters;
                if (department && p.department?.id !== department) return false;
                if (renewal && (p.renewalStatus ?? "NONE") !== renewal) return false;
                if (jd && p.jobDescription !== jd) return false;
                return true;
              }}
              columns={[
                { id: "name", header: "Name", sortValue: (p) => p.name, cell: (p) => (
                  <span className="flex flex-col">
                    <span className="font-medium">{p.name}</span>
                    {p.employeeCode && <span className="text-caption text-muted-foreground">{p.employeeCode}</span>}
                  </span>
                ) },
                { id: "position", header: "Position", sortValue: (p) => p.jobTitle, cell: (p) => (
                  <span className="flex flex-col">
                    <span>{p.jobTitle ?? "—"}</span>
                    {!hod && <span className="text-caption text-muted-foreground">{p.department?.name ?? "No department"}</span>}
                  </span>
                ) },
                { id: "level", header: "Level / grade", cell: (p) => [p.level, p.grade].filter(Boolean).join(" / ") || "—" },
                { id: "manager", header: "Reports to", sortValue: (p) => p.manager, cell: (p) => p.manager ?? "—" },
                { id: "contract", header: "Contract", sortValue: (p) => p.daysRemaining ?? Number.MAX_SAFE_INTEGER, cell: (p) => (
                  <span className="flex flex-col items-start gap-1">
                    <Badge variant={renewalTone(p.renewalStatus)}>{renewalLabel(p.renewalStatus)}</Badge>
                    {p.contractEndDate && (
                      <span className="text-caption text-muted-foreground">{calendarDay(p.contractEndDate)} · {daysRemainingLabel(p.daysRemaining)}</span>
                    )}
                  </span>
                ) },
                { id: "jd", header: "Job description", sortValue: (p) => p.jobDescription, cell: (p) => (
                  <Badge variant={JD_STATUS_TONES[p.jobDescription]}>
                    {JD_STATUS_LABELS[p.jobDescription]}{p.jobDescriptionVersion ? ` · v${p.jobDescriptionVersion}` : ""}
                  </Badge>
                ) },
              ]}
              rowActions={(p) => (
                <Button variant="outline" size="sm" onClick={() => setOpenId(p.employeeId)}><FolderOpen aria-hidden /> Open</Button>
              )}
            />
          </div>
          <Label className="flex items-center gap-2 text-caption font-normal text-muted-foreground">
            <Checkbox checked={showLeavers} onCheckedChange={(checked) => setShowLeavers(checked === true)} />
            Include people who are no longer active
          </Label>
        </TabsContent>
        <TabsContent value="job-descriptions">
          <div className="min-w-0 rounded-xl border border-border bg-card p-card">
            <JobDescriptionLibrary />
          </div>
        </TabsContent>
      </Tabs>

      <Sheet open={!!open} onOpenChange={(value) => { if (!value) setOpenId(null); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle>{open.name}</SheetTitle>
                <SheetDescription>{[open.jobTitle, open.department?.name, open.employeeCode].filter(Boolean).join(" · ")}</SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-6">
                <EmploymentRecordCard employeeId={open.employeeId} />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </DashboardPageTemplate>
  );
}

function departmentOptions(people: EmploymentPerson[]) {
  const map = new Map<string, string>();
  for (const p of people) if (p.department) map.set(p.department.id, p.department.name);
  return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }));
}
