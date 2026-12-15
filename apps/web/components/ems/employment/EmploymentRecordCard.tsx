"use client";
// One person's Module 4 details: contract, organisation & reporting, and role, level, grade & JD.
// Section titles carry no workbook numbering; staff never see it.
// Edit buttons follow the record's `can` flags; the server enforces the same rules.

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Pencil } from "lucide-react";
import { SectionCard } from "@/components/patterns/SectionCard";
import { DetailList } from "@/components/patterns/DetailList";
import { Timeline } from "@/components/patterns/Timeline";
import { FormField } from "@/components/patterns/FormField";
import { LoadingState } from "@/components/patterns/LoadingState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuthStore } from "@/store/auth.store";
import { EMPLOYMENT_QUERY_KEY, EmsEmploymentService } from "@/services/ems-employment.service";
import type { EmploymentRecord, ReportingHistoryEntry } from "./employment-types";
import { calendarDay, daysRemainingLabel, renewalLabel, renewalTone } from "./renewal-status";
import { longDateTime, shortDate } from "./employment-format";
import { JdAcknowledgementPanel } from "./JdAcknowledgementPanel";
import { ReportingChangeDialog } from "./ReportingChangeDialog";

const humanise = (value: string | null) =>
  value ? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ") : null;

/** Your own record (no employeeId) or someone else's. */
export function useEmploymentRecord(employeeId?: string) {
  const token = useAuthStore((s) => s.accessToken);
  return useQuery({
    queryKey: [EMPLOYMENT_QUERY_KEY, "record", employeeId ?? "me"],
    queryFn: () => (employeeId ? EmsEmploymentService.record(employeeId, token ?? "") : EmsEmploymentService.mine(token ?? "")),
    enabled: !!token,
  });
}

export function EmploymentRecordCard({ employeeId }: { employeeId?: string }) {
  const query = useEmploymentRecord(employeeId);
  if (query.isLoading || (!query.data && !query.error)) return <LoadingState label="Loading employment record…" />;
  if (query.error || !query.data)
    return <ErrorState title="Couldn't load the employment record" description={query.error?.message} onRetry={() => query.refetch()} retrying={query.isFetching} />;
  return <EmploymentRecordSections record={query.data} self={!employeeId} />;
}

function EmploymentRecordSections({ record, self }: { record: EmploymentRecord; self: boolean }) {
  const [editing, setEditing] = useState<"contract" | "reporting" | "role" | null>(null);
  const close = (open: boolean) => { if (!open) setEditing(null); };
  const { can, contract, reporting, role } = record;

  return (
    <div className="space-y-section">
      <SectionCard
        title="Employment & contract"
        description={self ? "Your contract dates, as HR holds them." : "Contract dates. Renewal status is worked out from the end date."}
        actions={can.editContract && (
          <Button variant="outline" size="sm" onClick={() => setEditing("contract")}><Pencil aria-hidden /> Edit</Button>
        )}
      >
        <DetailList emptyLabel="Not recorded" items={[
          { label: "Employment type", value: humanise(contract.employmentType) },
          { label: "Date joined", value: contract.dateJoined ? calendarDay(contract.dateJoined) : null },
          { label: "Contract start", value: contract.startDate ? calendarDay(contract.startDate) : null },
          { label: "Contract end", value: contract.recorded ? (contract.endDate ? calendarDay(contract.endDate) : "No end date") : null },
          { label: "Renewal status", value: (
            <span className="inline-flex flex-wrap items-center gap-2">
              <Badge variant={renewalTone(contract.renewalStatus)}>{renewalLabel(contract.renewalStatus)}</Badge>
              {contract.daysRemaining !== null && <span className="text-caption text-muted-foreground">{daysRemainingLabel(contract.daysRemaining)}</span>}
            </span>
          ) },
        ]} />
      </SectionCard>

      <SectionCard
        title="Organisation & reporting"
        description="Department, who they report to, and every change with the date it took effect."
        actions={(can.changeManager || can.changeDepartment) && (
          <Button variant="outline" size="sm" onClick={() => setEditing("reporting")}><ArrowRightLeft aria-hidden /> Change</Button>
        )}
      >
        <DetailList emptyLabel="Not set" items={[
          { label: "Department", value: reporting.department?.name ?? null },
          { label: "Reports to", value: reporting.manager.label },
        ]} />
        <h3 className="mt-4 mb-2 text-body font-semibold">Reporting history</h3>
        {reporting.history.length
          ? <Timeline label="Reporting history" items={reporting.history.map(historyItem)} />
          : <p className="text-caption text-muted-foreground">No changes recorded in BEES yet.</p>}
      </SectionCard>

      <SectionCard
        title="Role, level, grade & job description"
        description="The position is the department and job title; it has one job description, kept in versions."
        actions={(can.editJobTitle || can.editLevelGrade) && (
          <Button variant="outline" size="sm" onClick={() => setEditing("role")}><Pencil aria-hidden /> Edit</Button>
        )}
      >
        <DetailList emptyLabel="Not set" items={[
          { label: "Job title", value: role.jobTitle },
          { label: "Level", value: role.level },
          { label: "Grade", value: role.grade },
        ]} />
        <h3 className="mt-4 mb-2 text-body font-semibold">{self ? "Your job description" : "Job description"}</h3>
        <JdAcknowledgementPanel jobDescription={role.jobDescription} self={self} />
        {role.issues.some((i) => !i.current) && (
          <>
            <h3 className="mt-4 mb-2 text-body font-semibold">Earlier versions issued</h3>
            <ul className="space-y-1 text-caption text-muted-foreground">
              {role.issues.filter((i) => !i.current).map((i) => (
                <li key={i.id}>
                  {i.jobTitle} v{i.version} · issued {shortDate(i.issuedAt)} · {i.acknowledgedAt ? `acknowledged ${shortDate(i.acknowledgedAt)}` : "not acknowledged"}
                </li>
              ))}
            </ul>
          </>
        )}
      </SectionCard>

      {can.editContract && <ContractDialog record={record} open={editing === "contract"} onOpenChange={close} />}
      {(can.changeManager || can.changeDepartment) && <ReportingChangeDialog record={record} open={editing === "reporting"} onOpenChange={close} />}
      {(can.editJobTitle || can.editLevelGrade) && <RoleDialog record={record} open={editing === "role"} onOpenChange={close} />}
    </div>
  );
}

function historyItem(entry: ReportingHistoryEntry) {
  const parts: string[] = [];
  if (entry.from.reporting !== entry.to.reporting) parts.push(`Reports to ${entry.to.reporting ?? "nobody"} (was ${entry.from.reporting ?? "nobody"})`);
  if (entry.from.department !== entry.to.department) parts.push(`Moved to ${entry.to.department ?? "no department"} (was ${entry.from.department ?? "none"})`);
  return {
    id: entry.id,
    title: parts.join(" · ") || "Reporting updated",
    dateTime: entry.effectiveDate,
    timeLabel: `Effective ${calendarDay(entry.effectiveDate)}`,
    description: [entry.reason, `Recorded ${longDateTime(entry.changedAt)}`].filter(Boolean).join(" · "),
  };
}

interface EditProps { record: EmploymentRecord; open: boolean; onOpenChange: (open: boolean) => void }

function useSave<T>(fn: (input: T, token: string) => Promise<unknown>, onDone: () => void) {
  const token = useAuthStore((s) => s.accessToken);
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => fn(input, token ?? ""),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: [EMPLOYMENT_QUERY_KEY] });
      onDone();
    },
  });
}

function ContractDialog({ record, open, onOpenChange }: EditProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Contract dates for {record.name}</DialogTitle>
          <DialogDescription>Leave the end date empty for a contract with no end date.</DialogDescription>
        </DialogHeader>
        {open && <ContractForm record={record} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ContractForm({ record, onDone }: { record: EmploymentRecord; onDone: () => void }) {
  const { contract } = record;
  const [startDate, setStartDate] = useState(contract.startDate ?? contract.dateJoined ?? "");
  const [endDate, setEndDate] = useState(contract.endDate ?? "");
  const save = useSave((input: { startDate: string; endDate: string | null }, token) =>
    EmsEmploymentService.updateContract(record.employeeId, input, token), onDone);
  const invalid = !!endDate && !!startDate && endDate < startDate;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!startDate || invalid) return;
    save.mutate({ startDate, endDate: endDate || null });
  };
  return (
    <form onSubmit={submit} className="grid gap-control">
      <FormField label="Contract start" required>
        <Input type="date" value={startDate} required onChange={(e) => setStartDate(e.target.value)} disabled={save.isPending} />
      </FormField>
      <FormField label="Contract end" description="Renewal status turns to Expiring soon 60 days before this date."
        error={invalid ? "The end date can't be before the start date." : undefined}>
        <Input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} disabled={save.isPending} />
      </FormField>
      {save.error && <p role="alert" className="text-caption text-danger">{save.error.message}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>Cancel</Button>
        <Button type="submit" disabled={save.isPending || !startDate || invalid}>{save.isPending ? "Saving…" : "Save contract"}</Button>
      </DialogFooter>
    </form>
  );
}

function RoleDialog({ record, open, onOpenChange }: EditProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Role for {record.name}</DialogTitle>
          <DialogDescription>
            {record.can.editJobTitle
              ? "Changing the job title moves them to that position's job description."
              : "You can change level and grade. HR changes the job title."}
          </DialogDescription>
        </DialogHeader>
        {open && <RoleForm record={record} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function RoleForm({ record, onDone }: { record: EmploymentRecord; onDone: () => void }) {
  const { can, role } = record;
  const [jobTitle, setJobTitle] = useState(role.jobTitle ?? "");
  const [level, setLevel] = useState(role.level ?? "");
  const [grade, setGrade] = useState(role.grade ?? "");
  const save = useSave((input: { jobTitle?: string; level?: string; grade?: string }, token) =>
    EmsEmploymentService.updateRole(record.employeeId, input, token), onDone);
  const input = {
    ...(can.editJobTitle && jobTitle.trim() !== (role.jobTitle ?? "") ? { jobTitle: jobTitle.trim() } : {}),
    ...(can.editLevelGrade && level.trim() !== (role.level ?? "") ? { level: level.trim() } : {}),
    ...(can.editLevelGrade && grade.trim() !== (role.grade ?? "") ? { grade: grade.trim() } : {}),
  };
  const changed = Object.keys(input).length > 0;
  const blankTitle = can.editJobTitle && !jobTitle.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (changed && !blankTitle) save.mutate(input);
  };
  return (
    <form onSubmit={submit} className="grid gap-control">
      {can.editJobTitle && (
        <FormField label="Job title" required error={blankTitle ? "Job title can't be blank." : undefined}>
          <Input value={jobTitle} maxLength={200} onChange={(e) => setJobTitle(e.target.value)} disabled={save.isPending} />
        </FormField>
      )}
      {can.editLevelGrade && (
        <>
          <FormField label="Level" description="Leave empty to clear.">
            <Input value={level} maxLength={100} onChange={(e) => setLevel(e.target.value)} disabled={save.isPending} />
          </FormField>
          <FormField label="Grade" description="Leave empty to clear.">
            <Input value={grade} maxLength={100} onChange={(e) => setGrade(e.target.value)} disabled={save.isPending} />
          </FormField>
        </>
      )}
      {save.error && <p role="alert" className="text-caption text-danger">{save.error.message}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>Cancel</Button>
        <Button type="submit" disabled={save.isPending || !changed || blankTitle}>{save.isPending ? "Saving…" : "Save role"}</Button>
      </DialogFooter>
    </form>
  );
}
