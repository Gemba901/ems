"use client";
// HR/HOD change of manager or department with a reporting effective date. The server writes the dated trail.

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { FormField } from "@/components/patterns/FormField";
import { LoadingState } from "@/components/patterns/LoadingState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { useAuthStore } from "@/store/auth.store";
import { EMPLOYMENT_QUERY_KEY, EmsEmploymentService } from "@/services/ems-employment.service";
import type { EmploymentRecord, ReportingChangeInput } from "./employment-types";
import { calendarDay, todayInput } from "./renewal-status";

interface Props {
  record: EmploymentRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ReportingChangeDialog({ record, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Change reporting for {record.name}</DialogTitle>
          <DialogDescription>
            {record.can.changeDepartment
              ? "Choose a new manager, a new department, or both, and the date the change takes effect."
              : "Choose a new manager and the date the change takes effect. HR moves people between departments."}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so each opening starts from the person's current values. */}
        {open && <ReportingChangeForm record={record} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ReportingChangeForm({ record, onDone }: { record: EmploymentRecord; onDone: () => void }) {
  const token = useAuthStore((s) => s.accessToken);
  const client = useQueryClient();
  const { can, reporting } = record;
  const currentManager = reporting.manager.value ?? "";
  const currentDepartment = reporting.department?.id ?? "";
  const [manager, setManager] = useState(currentManager);
  const [department, setDepartment] = useState(currentDepartment);
  // The company's day from the API, so "today" doesn't depend on the browser's clock or time zone.
  const today = record.today || todayInput();
  const [effectiveDate, setEffectiveDate] = useState(today);
  // History comes newest first; a change can't be dated before the latest one (the API refuses it too).
  const latestEffective = reporting.history[0]?.effectiveDate || undefined;
  const [reason, setReason] = useState("");

  const options = useQuery({
    queryKey: [EMPLOYMENT_QUERY_KEY, "reporting-options", record.employeeId],
    queryFn: () => EmsEmploymentService.reportingOptions(record.employeeId, token ?? ""),
    enabled: !!token,
  });

  const save = useMutation({
    mutationFn: (input: ReportingChangeInput) => EmsEmploymentService.changeReporting(record.employeeId, input, token ?? ""),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: [EMPLOYMENT_QUERY_KEY] });
      onDone();
    },
  });

  const managerChanged = can.changeManager && manager !== currentManager && manager !== "";
  const departmentChanged = can.changeDepartment && department !== currentDepartment && department !== "";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!managerChanged && !departmentChanged) return;
    save.mutate({
      ...(managerChanged ? { reporting: manager } : {}),
      ...(departmentChanged ? { departmentId: department } : {}),
      effectiveDate,
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    });
  };

  if (options.isLoading) return <LoadingState label="Loading managers and departments…" />;
  if (options.error)
    return <ErrorState title="Couldn't load the choices" description={options.error.message} onRetry={() => options.refetch()} retrying={options.isFetching} />;
  const data = options.data;

  return (
    <form onSubmit={submit} className="grid gap-control">
      {can.changeManager && (
        <FormField label="Reports to" description={`Now: ${reporting.manager.label ?? "nobody"}`}>
          <NativeSelect value={manager} onChange={(e) => setManager(e.target.value)} disabled={save.isPending}>
            {!currentManager && <option value="">Choose a manager</option>}
            {/* Keep the current choice listed even if they've since left, so the select shows it. */}
            {currentManager && !data?.managers.some((m) => m.value === currentManager) && !data?.reportingBodies.some((b) => b.value === currentManager) && (
              <option value={currentManager}>{reporting.manager.label ?? "Current manager"}</option>
            )}
            <optgroup label="Top-level reporting body">
              {data?.reportingBodies.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </optgroup>
            <optgroup label="People">
              {data?.managers.map((m) => (
                <option key={m.value} value={m.value}>{[m.label, m.jobTitle, m.department].filter(Boolean).join(" · ")}</option>
              ))}
            </optgroup>
          </NativeSelect>
        </FormField>
      )}
      {can.changeDepartment && (
        <FormField label="Department" description={`Now: ${reporting.department?.name ?? "none"}`}>
          <NativeSelect value={department} onChange={(e) => setDepartment(e.target.value)} disabled={save.isPending}>
            {!currentDepartment && <option value="">Choose a department</option>}
            {data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </NativeSelect>
        </FormField>
      )}
      <FormField label="Effective date" required description={latestEffective
        ? `The day the change took effect. It must be between ${calendarDay(latestEffective)} (the latest change) and today.`
        : "The day the change took effect. It can't be later than today."}>
        <Input type="date" value={effectiveDate} min={latestEffective} max={today} required onChange={(e) => setEffectiveDate(e.target.value)} disabled={save.isPending} />
      </FormField>
      <FormField label="Reason" description="Optional. Shown in the reporting history.">
        <Textarea value={reason} maxLength={500} rows={3} onChange={(e) => setReason(e.target.value)} disabled={save.isPending} />
      </FormField>
      {save.error && <p role="alert" className="text-caption text-danger">{save.error.message}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>Cancel</Button>
        <Button type="submit" disabled={save.isPending || !effectiveDate || (!managerChanged && !departmentChanged)}>
          {save.isPending ? "Saving…" : "Save change"}
        </Button>
      </DialogFooter>
    </form>
  );
}
