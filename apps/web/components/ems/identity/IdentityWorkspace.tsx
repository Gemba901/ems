"use client";

import { Suspense, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Pencil, UserRound } from "lucide-react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { TenantImage } from "@/components/files/TenantImage";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { LoadingState } from "@/components/patterns/LoadingState";
import { PageHeader } from "@/components/patterns/PageHeader";
import { SectionCard } from "@/components/patterns/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/contexts/toast.context";
import { EmsIdentityService, IdentityRequestError, type IdentityRecord } from "@/services/ems-identity.service";
import { useAuthStore, Role } from "@/store/auth.store";
import { useEmsHome } from "../EmsBreadcrumbs";
import { IdentityEditor } from "./IdentityEditor";
import { IdentityCorrections } from "./IdentityCorrections";
import { invalidateIdentityRecord } from "./identity-queries";
import { IdentityEmployeeRegister } from "./IdentityEmployeeRegister";
import { IdentityExpiryAlerts } from "./IdentityExpiryAlerts";
import { LicenceEligibilityPanel } from "./LicenceEligibilityPanel";
import {
  conditionalDocuments, documentFlagLabel, identityFieldLabel, identityFields, renewalSections, showDocumentDetails,
  type CorrectionStart, type DocumentField, type DocumentFlag,
} from "./identity-fields";

type View = "masked" | "revealed" | "edit" | "correct";
const expiryStates = {
  missing: { label: "Missing details", variant: "neutral" },
  valid: { label: "Valid", variant: "success" },
  expiring_soon: { label: "Expiring soon", variant: "warning" },
  expired: { label: "Expired", variant: "danger" },
  not_required: { label: "Not applicable", variant: "neutral" },
} as const;
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function RecordFields({ fields, record }: { fields: readonly DocumentField[]; record: IdentityRecord }) {
  return fields.map(({ key, label, type }) => {
    const value = record[key];
    return <div key={key} className="min-w-0">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="break-words text-body">{type === "date" && value
        ? dateFormat.format(new Date(value)) : value ?? "Not recorded"}</dd>
    </div>;
  });
}

function Expiry({ label, status, days, dueToday = "Expires today" }: {
  label: string; status: keyof typeof expiryStates; days: number | null; dueToday?: string;
}) {
  const state = expiryStates[status] ?? expiryStates.missing;
  return <div>
    <dt className="text-caption text-muted-foreground">{label}</dt>
    <dd className="flex flex-wrap items-center gap-control">
      <Badge variant={state.variant}>{state.label}</Badge>
      {typeof days === "number" && <span className="text-caption">{days === 0 ? dueToday :
        `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"} ${days < 0 ? "overdue" : "remaining"}`}</span>}
    </dd>
  </div>;
}

function ConditionalRecordFields({ flag, record, children }: {
  flag: DocumentFlag; record: IdentityRecord; children: ReactNode;
}) {
  return <>
    <div>
      <dt className="text-caption text-muted-foreground">{identityFieldLabel(flag)}</dt>
      <dd className="text-body">{documentFlagLabel(flag, record[flag])}</dd>
    </div>
    {showDocumentDetails(record, flag) && <>
      <RecordFields fields={conditionalDocuments[flag]} record={record} />
      {children}
    </>}
  </>;
}

function IdentitySummary({ record, view, setView, personal }: {
  record: IdentityRecord; view: View; setView: (value: View) => void; personal: boolean;
}) {
  const { employeeName, employeeCode } = record;
  return (
    <SectionCard title={employeeName} description={employeeCode ?? undefined} actions={
      <div className="flex flex-wrap gap-control">
        <Button variant="outline" onClick={() => setView(view === "masked" ? "revealed" : "masked")}>
          {view === "masked" ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
          {view === "masked" ? "Show full numbers" : "Hide numbers"}
        </Button>
        {record.canEdit && <Button onClick={() => setView("edit")}><Pencil aria-hidden="true" />Edit details</Button>}
        {personal && <Button variant={record.canEdit ? "outline" : "default"} onClick={() => setView("correct")}><Pencil aria-hidden="true" />Request a correction</Button>}
      </div>
    }>
      <div className="flex items-center gap-control border-b border-border pb-4">
        {record.avatarUrl
          ? <TenantImage src={record.avatarUrl} alt={`Profile photo of ${employeeName}`} className="size-12 rounded-full object-cover" />
          : <UserRound aria-hidden="true" className="size-12 rounded-full bg-muted p-3 text-muted-foreground" />}
        <div><p className="text-body font-medium">Profile photo</p><p className="text-caption text-muted-foreground">
          {record.avatarUrl ? "Shared across the employee profile" : "No photo on file"}
        </p></div>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <RecordFields fields={identityFields} record={record} />
        <Expiry label="National ID status" status={record.status} days={record.daysRemaining} />
      </dl>
      <section className="space-y-4 border-t border-border pt-4" aria-label="Passport & work permit">
        <h3 className="text-section-title">Passport &amp; work permit</h3>
        <dl className="grid gap-4 sm:grid-cols-2">
          <ConditionalRecordFields flag="passportRequired" record={record}>
            <Expiry label="Passport status" status={record.passportStatus} days={record.passportDaysRemaining} />
          </ConditionalRecordFields>
        </dl>
        <dl className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
          <ConditionalRecordFields flag="workPermitRequired" record={record}>
            <Expiry label="Work permit status" status={record.workPermitStatus} days={record.workPermitDaysRemaining} />
          </ConditionalRecordFields>
        </dl>
      </section>
      <section className="space-y-4 border-t border-border pt-4" aria-label="Police clearance">
        <h3 className="text-section-title">Police clearance</h3>
        <dl className="grid gap-4 sm:grid-cols-2">
          <ConditionalRecordFields flag="policeClearanceSubmitted" record={record}>
            <Expiry label="Police clearance status" days={record.policeClearanceDaysRemaining} dueToday="Due today" status={record.policeClearanceStatus} />
          </ConditionalRecordFields>
        </dl>
      </section>
      <section className="space-y-4 border-t border-border pt-4" aria-label="Driving licence">
        <h3 className="text-section-title">Driving licence</h3>
        <dl className="grid gap-4 sm:grid-cols-2">
          <ConditionalRecordFields flag="drivingLicenceRequired" record={record}>
            <Expiry label="Driving licence status" status={record.drivingLicenceStatus} days={record.drivingLicenceDaysRemaining} />
          </ConditionalRecordFields>
        </dl>
      </section>
      <section className="space-y-4 border-t border-border pt-4" aria-label="Occupational licence or certificate">
        <h3 className="text-section-title">Occupational licence or certificate</h3>
        <dl className="grid gap-4 sm:grid-cols-2">
          <ConditionalRecordFields flag="occupationalLicenceRequired" record={record}>
            <Expiry label="Occupational licence status" status={record.occupationalLicenceStatus} days={record.occupationalLicenceDaysRemaining} />
          </ConditionalRecordFields>
        </dl>
      </section>
    </SectionCard>
  );
}

function IdentityDetails({ employeeId, token, scope, start, onSubmitted, onCancel }: {
  employeeId?: string; token: string; scope: string; start?: CorrectionStart | null; onSubmitted?: () => void; onCancel?: () => void;
}) {
  const [view, setView] = useState<View>(start ? "correct" : "masked");
  const reveal = view !== "masked";
  const client = useQueryClient();
  const { toast } = useToast();
  const query = useQuery({
    queryKey: ["ems-identity", scope, employeeId ?? "me", reveal],
    queryFn: ({ signal }) => EmsIdentityService.read(employeeId, token, reveal, signal),
    gcTime: 0, retry: false, refetchOnWindowFocus: view === "masked",
  });
  function saved(record: IdentityRecord) {
    invalidateIdentityRecord(client, scope, record.employeeId);
    client.setQueryData(["ems-identity", scope, employeeId ?? "me", false], record);
    setView("masked");
    toast("Identity details saved", "success");
  }
  function submitted() {
    void client.invalidateQueries({ queryKey: ["ems-identity-corrections", scope] });
    setView("masked");
    toast("Correction sent to HR", "success");
    onSubmitted?.();
  }
  const error = query.error;
  return (
    <>
      {query.isPending ? <LoadingState label="Loading identity details…" /> :
        error ? (
          <div className="space-y-3">
            {error instanceof IdentityRequestError && error.status === 404
              ? <EmptyState title={employeeId ? "Employee record unavailable" : "No employee record linked"} description={employeeId
                ? "Check the employee record in this organisation." : "An employee record must be linked to this account to show personal details."} />
              : error instanceof IdentityRequestError && error.status === 403
                ? <ErrorState title="Private employee record" description="Only HR and the employee can view these details." />
                : <ErrorState description={error.message} onRetry={() => void query.refetch()} retrying={query.isFetching} />}
            {reveal && <Button variant="outline" onClick={() => setView("masked")}>Back to masked details</Button>}
          </div>
        ) : view === "edit" && query.data.canEdit
          ? <IdentityEditor mode="edit" record={query.data} token={token} onClose={() => setView("masked")} onSaved={saved} />
          : view === "correct" && !employeeId
            ? <IdentityEditor mode="correction" record={query.data} token={token} start={start}
              onClose={() => { setView("masked"); onCancel?.(); }} onSubmitted={submitted} />
            : <IdentitySummary record={query.data} view={view} setView={setView} personal={!employeeId} />}
    </>
  );
}

export function EmployeeIdentityDialog({ employeeId, onClose, returnFocus }: {
  employeeId: string | null; onClose: () => void; returnFocus?: RefObject<HTMLElement | null>;
}) {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.accessToken);
  if (!token || !user?.organizationId || user.roleLevel !== Role.HR) return null;
  const scope = JSON.stringify([user.organizationId, user.userId, user.roleLevel]);
  return (
    <Dialog open={!!employeeId} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent finalFocus={returnFocus} className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-border py-4 pl-5 pr-14">
          <DialogTitle>Identity and statutory details</DialogTitle>
        </DialogHeader>
        {employeeId && <>
          <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
            <IdentityDetails key={scope + employeeId} employeeId={employeeId} token={token} scope={scope} />
          </div>
          <div className="border-t border-border px-5 py-3">
            <Link href={`/ems/employees/${encodeURIComponent(employeeId)}`} className="text-body text-primary underline underline-offset-4">View full employee profile</Link>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}

// Keep the bell link and the selected view in sync, including when the register is already open.
function useIdentityTab(defaultTab: "employees" | "details") {
  const params = useSearchParams();
  const requested = params.get("tab");
  const tab = requested === "expiry-alerts" || requested === "corrections" ? requested : defaultTab;
  function setTab(value: string) {
    const url = new URL(window.location.href);
    url.searchParams.delete("correction");
    if (value === defaultTab) url.searchParams.delete("tab");
    else url.searchParams.set("tab", value);
    window.history.replaceState(null, "", url.pathname + url.search);
  }
  return [tab, setTab] as const;
}

function HrIdentityRegister({ initialEmployeeId, token, scope }: {
  initialEmployeeId?: string; token: string; scope: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useIdentityTab("employees");
  const [selected, setSelected] = useState<string | null>(initialEmployeeId ?? null);
  const returnFocus = useRef<HTMLElement | null>(null);
  function openEmployee(id: string) {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelected(id);
  }
  return <>
    <Tabs value={tab} onValueChange={value => setTab(String(value))}>
      <TabsList className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto" aria-label="Identity register views"><TabsTrigger value="employees">Employees</TabsTrigger>
        <TabsTrigger value="corrections">Correction requests</TabsTrigger>
        <TabsTrigger value="expiry-alerts">Expiry alerts</TabsTrigger></TabsList>
      <TabsContent value="employees"><IdentityEmployeeRegister token={token} scope={scope} onSelect={openEmployee} /></TabsContent>
      <TabsContent value="corrections"><IdentityCorrections token={token} scope={scope} mine={false} /></TabsContent>
      <TabsContent value="expiry-alerts"><IdentityExpiryAlerts token={token} scope={scope} mine={false}
        onOpen={item => openEmployee(item.employeeId)} /></TabsContent>
    </Tabs>
    <EmployeeIdentityDialog employeeId={selected} returnFocus={returnFocus} onClose={() => {
      setSelected(null);
      if (initialEmployeeId) router.replace("/ems/lifecycle/identity-statutory-licences", { scroll: false });
    }} />
  </>;
}

function MyIdentity({ token, scope, startWithPhoto }: { token: string; scope: string; startWithPhoto: boolean }) {
  const [tab, setTab] = useIdentityTab("details");
  const [start, setStart] = useState<CorrectionStart | null>(startWithPhoto ? { section: "photo" } : null);
  return <Tabs value={tab} onValueChange={value => { setStart(null); setTab(String(value)); }}>
    <TabsList className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto" aria-label="My identity views"><TabsTrigger value="details">My details</TabsTrigger>
      <TabsTrigger value="corrections">My correction requests</TabsTrigger>
      <TabsTrigger value="expiry-alerts">Expiry alerts</TabsTrigger></TabsList>
    <TabsContent value="details"><IdentityDetails key={start?.section} token={token} scope={scope} start={start}
      onCancel={() => setStart(null)} onSubmitted={() => { setStart(null); setTab("corrections"); }} /></TabsContent>
    <TabsContent value="corrections"><IdentityCorrections token={token} scope={scope} mine
      onResubmit={intent => { setStart(intent); setTab("details"); }} /></TabsContent>
    <TabsContent value="expiry-alerts"><IdentityExpiryAlerts token={token} scope={scope} mine
      onOpen={item => { setStart({ section: renewalSections[item.documentType] }); setTab("details"); }} /></TabsContent>
  </Tabs>;
}

export function IdentityWorkspace({ employeeId, personal = false, startWithPhoto = false }: {
  employeeId?: string; personal?: boolean; startWithPhoto?: boolean;
}) {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.accessToken);
  const home = useEmsHome();
  const scope = JSON.stringify([user?.organizationId, user?.userId, user?.roleLevel]);
  const isRegister = user?.roleLevel === Role.HR && !personal;
  return <ProtectedRoute>{user && token &&
    <div className="space-y-section">
      <PageHeader title="Identity and statutory details"
        description={isRegister ? "Select an employee to view or update their identity documents, permits and licences." : "Your identity documents, statutory registrations, permits and licences."}
        breadcrumbs={[{ label: "EMS", href: home }, { label: "Employee life cycle", href: "/ems/lifecycle" }, { label: "Identity & licences" }]} />
      {!employeeId && !personal && <LicenceEligibilityPanel key={scope} token={token} scope={scope} isHr={user.roleLevel === Role.HR} />}
      <Suspense fallback={<LoadingState label="Loading identity workspace…" />}>{isRegister ? <HrIdentityRegister key={scope + (employeeId ?? "")} initialEmployeeId={employeeId} token={token} scope={scope} />
        : employeeId ? <ErrorState title="Private employee record" description="Open your own identity record from My profile." />
        : <MyIdentity key={scope} token={token} scope={scope} startWithPhoto={startWithPhoto} />}</Suspense>
    </div>
  }</ProtectedRoute>;
}
