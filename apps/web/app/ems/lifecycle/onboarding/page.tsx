"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { DashboardPageTemplate } from "@/components/templates/DashboardPageTemplate";
import { PageHeader } from "@/components/patterns/PageHeader";
import { BackToMyProfile } from "@/components/ems/BackToMyProfile";
import { SectionCard } from "@/components/patterns/SectionCard";
import { DataTable } from "@/components/patterns/DataTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store/auth.store";
import { canViewDepartments } from "@/components/ems/organisation-navigation";
import { useLifecycleOverview } from "@/components/ems/LifecycleOverview";
import { MyOnboardingDetails } from "@/components/ems/LifecycleRecord";
import { longDate } from "@/components/ems/lifecycle-record";
import { useEmsHome, useLifecycleCrumb } from "@/components/ems/EmsBreadcrumbs";

/** EMS / Employee life cycle / Onboarding ("EMS" leads to the Dashboard for HR, My profile for everyone else). */
function useBreadcrumbs() {
  const home = useEmsHome();
  const lifecycle = useLifecycleCrumb();
  return [{ label: "EMS", href: home }, lifecycle, { label: "Onboarding Details" }];
}

function LinkButton({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return <Button variant={primary ? "default" : "outline"} nativeButton={false} render={<Link href={href} />}>{children}</Button>;
}

/** Onboarding: HR's picture of how records were set up; for everyone else, where their own record came from. */
export default function LifecycleOnboardingPage() {
  const role = useAuthStore((state) => state.user?.roleLevel);
  const manager = canViewDepartments(role);
  return <ProtectedRoute>{manager ? <HrOnboarding /> : <MyOnboarding />}</ProtectedRoute>;
}

function MyOnboarding() {
  const breadcrumbs = useBreadcrumbs();
  return (
    <div className="space-y-section">
      <PageHeader
        title="My onboarding details"
        description="The details BEES needs to register you: where each one came from, and what's still missing."
        breadcrumbs={breadcrumbs}
        actions={<BackToMyProfile />}
      />
      <MyOnboardingDetails />
    </div>
  );
}

function HrOnboarding() {
  const breadcrumbs = useBreadcrumbs();
  const overview = useLifecycleOverview();
  const onboarding = overview.data?.onboarding;
  const completion = overview.data?.completion;
  const dash = overview.isLoading ? "…" : "—";
  return (
    <DashboardPageTemplate
      header={{
        title: "Onboarding Details",
        description: "How current staff records were set up, and what still needs HR's attention.",
        breadcrumbs,
        actions: <>
          <LinkButton href="/ems/onboarding" primary>Open imports</LinkButton>
          <LinkButton href="/ems/onboarding/new">New import</LinkButton>
        </>,
      }}
      loading={overview.isLoading}
      error={overview.error ? (overview.error as Error).message : undefined}
      onRetry={() => void overview.refetch()}
      stats={[
        { id: "registered", label: "Registered this month", value: onboarding?.registeredThisMonth ?? dash },
        { id: "required", label: "Missing required details", value: completion ? completion.people - completion.requiredComplete : dash,
          description: completion ? `of ${completion.people} current staff` : undefined },
        { id: "login", label: "No BEES login yet", value: onboarding?.withoutLogin ?? dash, description: "Current staff who haven't joined" },
        { id: "changed", label: "Changed since import", value: onboarding?.changedSinceRegistration ?? dash,
          description: onboarding ? `${onboarding.notFromImport} added outside an import` : undefined },
      ]}
      charts={[]}
    >
      {onboarding && completion && (
        <div className="min-w-0 space-y-section">
          <SectionCard title="Recent imports" description="How much of onboarding's information each import supplied.">
            <DataTable
              caption="Recent imports"
              rows={onboarding.imports}
              getRowId={(row) => row.id}
              pageSize={8}
              emptyTitle="No imports yet"
              columns={[
                { id: "label", header: "Import", sortValue: (row) => row.label ?? row.sourceFileName ?? "",
                  cell: (row) => <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/ems/onboarding/${row.id}`}>{row.label || row.sourceFileName || "Untitled import"}</Link> },
                { id: "by", header: "Imported", sortValue: (row) => row.importedAt,
                  cell: (row) => <span className="text-caption">{longDate(row.importedAt)}{row.importedBy ? ` · ${row.importedBy}` : ""}</span> },
                { id: "registered", header: "Registered", sortValue: (row) => row.registered, cell: (row) => `${row.registered} of ${row.records}` },
                { id: "supplied", header: "Supplied", sortValue: (row) => row.supplied,
                  cell: (row) => <Badge variant={row.supplied >= 90 ? "success" : row.supplied >= 70 ? "warning" : "danger"}>{row.supplied}%</Badge> },
              ]}
            />
          </SectionCard>
          <div className="grid min-w-0 gap-section lg:grid-cols-2">
            <SectionCard title="Required details still missing" description="Onboarding's required details, by how many current staff lack them.">
              {completion.requiredMissingByDetail.length ? (
                <ul className="divide-y divide-border">
                  {completion.requiredMissingByDetail.map((row) => (
                    <li key={row.field} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="font-medium">{row.label}</span>
                      <Badge variant="danger">{row.people} {row.people === 1 ? "person" : "people"}</Badge>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-body text-muted-foreground">Every current staff record has its required details.</p>}
            </SectionCard>
            <SectionCard
              title="Departments without a HOD"
              actions={<LinkButton href="/ems/organisation">Organisation</LinkButton>}
            >
              {onboarding.departmentsWithoutHod.length ? (
                <ul className="flex flex-wrap gap-2">
                  {onboarding.departmentsWithoutHod.map((department) => (
                    <li key={department.id}>
                      <Link href={`/ems/organisation/departments/${department.id}`}><Badge variant="warning">{department.name}</Badge></Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-body text-muted-foreground">Every department has a HOD.</p>}
            </SectionCard>
          </div>
        </div>
      )}
    </DashboardPageTemplate>
  );
}
