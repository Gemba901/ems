"use client";

import { useRef, useState, type RefObject } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { FormField } from "@/components/patterns/FormField";
import { LoadingState } from "@/components/patterns/LoadingState";
import { SectionCard } from "@/components/patterns/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/contexts/toast.context";
import { EmsIdentityService, type CorrectionStatus, type IdentityCorrection, type IdentityCorrectionDetail } from "@/services/ems-identity.service";
import { acknowledgementLabel } from "./correction-timing";
import { documentSectionFor, identityFieldLabel, type CorrectionStart } from "./identity-fields";
import { invalidateIdentityRecord } from "./identity-queries";
import { IdentityComparison, IdentityValue } from "./IdentityComparison";
import { IdentityProofPreview } from "./IdentityProofPreview";

const states = {
  PENDING: { label: "Pending review", variant: "info" },
  APPROVED: { label: "Approved", variant: "success" },
  RETURNED: { label: "Returned", variant: "danger" },
} as const;
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "long" });

function CorrectionBadge({ row }: { row: IdentityCorrection }) {
  if (row.status === "PENDING" && !row.acknowledgedAt) return <Badge variant="warning">Awaiting acknowledgement</Badge>;
  return <Badge variant={states[row.status].variant}>{states[row.status].label}</Badge>;
}

function RequestTiming({ row }: { row: IdentityCorrection }) {
  const acknowledgement = acknowledgementLabel(row);
  return <span className="block text-caption font-normal tabular-nums text-muted-foreground">
    Sent <time dateTime={row.createdAt}>{dateTime.format(new Date(row.createdAt))}</time>
    {acknowledgement && <span className="block [overflow-wrap:anywhere]">
      {acknowledgement}
      {row.acknowledgedAt && <> · <time dateTime={row.acknowledgedAt}>{dateTime.format(new Date(row.acknowledgedAt))}</time></>}
    </span>}
  </span>;
}

type ResponseAction = "ACKNOWLEDGE" | "APPROVE" | "RETURN";

function CorrectionDetail({ token, scope, id, mine, onClose, focusRef, onResubmit }: {
  token: string; scope: string; id: string; mine: boolean; onClose: () => void; focusRef: RefObject<HTMLElement | null>;
  onResubmit?: (start: CorrectionStart) => void;
}) {
  const [reveal, setReveal] = useState(false);
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<{ action: ResponseAction; message: string } | null>(null);
  const [action, setAction] = useState<ResponseAction | null>(null);
  const saving = action !== null;
  const client = useQueryClient();
  const { toast } = useToast();
  const detail = useQuery({
    queryKey: ["ems-identity-corrections", scope, "detail", id, reveal],
    queryFn: ({ signal }) => EmsIdentityService.correction(token, id, reveal, signal),
    gcTime: 0, retry: false,
  });
  const row = detail.data;
  const canAcknowledge = !mine && row?.status === "PENDING" && row.canAcknowledge && !row.acknowledgedAt;
  async function respond(decision: ResponseAction) {
    if (!row || mine || row.status !== "PENDING" || saving) return;
    if (decision === "ACKNOWLEDGE" ? !canAcknowledge : !row.canReview) return;
    if (decision === "RETURN" && !reason.trim()) return;
    setAction(decision); setError(null);
    try {
      if (decision === "ACKNOWLEDGE") {
        const result = await EmsIdentityService.acknowledgeCorrection(token, id);
        const details = { queryKey: ["ems-identity-corrections", scope, "detail", id] };
        await client.cancelQueries(details);
        // Each cached view must keep its own masked or revealed field values.
        client.setQueriesData<IdentityCorrectionDetail>(details, current =>
          current && { ...current, ...result, canAcknowledge: false });
        void client.invalidateQueries({ queryKey: ["ems-identity-corrections", scope, "list"] });
        toast("Request acknowledged", "success");
        return;
      }
      const result = await EmsIdentityService.reviewCorrection(token, id, decision, decision === "RETURN" ? reason.trim() : undefined);
      if (result.status === "APPROVED") invalidateIdentityRecord(client, scope, result.employeeId);
      void client.invalidateQueries({ queryKey: ["ems-identity-corrections", scope] });
      toast(result.status === "APPROVED" ? "Correction approved and record updated" : "Correction returned to employee", "success");
      onClose();
    } catch (cause) {
      setError({ action: decision, message: cause instanceof Error ? cause.message : "Unable to update this correction. Please try again." });
      void client.invalidateQueries({ queryKey: ["ems-identity-corrections", scope] });
    } finally { setAction(null); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent finalFocus={focusRef} className="max-h-[90dvh] grid-cols-1 overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{mine ? "My correction request" : "Review correction"}</DialogTitle></DialogHeader>
      {detail.isPending ? <LoadingState label="Loading correction…" /> : detail.isError
        ? <ErrorState description={detail.error.message} onRetry={() => void detail.refetch()} /> : row && <>
          <div className="flex flex-wrap items-center justify-between gap-control">
            <p className="font-semibold [overflow-wrap:anywhere]">{row.employeeName}</p>
            <CorrectionBadge row={row} />
          </div>
          <div aria-live="polite" className="space-y-2">
            <RequestTiming row={row} />
            {canAcknowledge &&
              <div className="flex flex-wrap items-center gap-control">
                <Button variant="outline" disabled={saving} onClick={() => void respond("ACKNOWLEDGE")}>
                  {action === "ACKNOWLEDGE" ? "Acknowledging…" : "Acknowledge"}
                </Button>
                <p className="text-caption text-muted-foreground">Confirm receipt now and review later.</p>
              </div>}
            {error?.action === "ACKNOWLEDGE" && <p role="alert" className="text-body text-danger">{error.message}</p>}
          </div>
          <div className="space-y-4 rounded-lg border border-border p-card">
            <div className="flex flex-wrap items-center justify-between gap-control">
              <h3 className="text-section-title">Requested changes</h3>
              {row.fields.some(field => field.endsWith("Number") || field === "nationalId") &&
                <Button variant="outline" size="sm" disabled={saving} onClick={() => setReveal(!reveal)}>{reveal ? "Hide numbers" : "Show full numbers"}</Button>}
            </div>
            {row.fields.map(field => <IdentityComparison key={field} field={field} before={row.before} reviewing>
              <IdentityValue field={field} data={row.changes} />
            </IdentityComparison>)}
          </div>
          {row.changeReason && <div className="space-y-1">
            <h3 className="font-medium">Reason for change</h3>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{row.changeReason}</p>
          </div>}
          <IdentityProofPreview proofAssetId={row.proofAssetId} />
          {row.reviewedAt && <p className="text-caption text-muted-foreground">{states[row.status].label}{row.reviewerName && ` by ${row.reviewerName}`} · {dateTime.format(new Date(row.reviewedAt))}</p>}
          {row.reason && <div className="rounded-lg bg-muted p-card"><h3 className="font-medium">Reason for return</h3><p className="whitespace-pre-wrap">{row.reason}</p></div>}
          {row.status === "RETURNED" && mine && onResubmit && <Button onClick={() => {
            onClose();
            onResubmit({ section: documentSectionFor(row.fields[0]), reason: row.reason, changeReason: row.changeReason });
          }}>Correct and resubmit</Button>}
          {!mine && row.canReview && row.status === "PENDING" && <div className="space-y-3 border-t border-border pt-4">
            {returning && <FormField label="What should the employee change?" required>
              <Textarea value={reason} maxLength={500} disabled={saving} onChange={event => setReason(event.target.value)} />
            </FormField>}
            {!row.acknowledgedAt && <p className="text-caption text-muted-foreground">Approving or returning this request also confirms receipt.</p>}
            <div className="flex flex-wrap justify-end gap-control">
              <Button variant="outline" disabled={saving} onClick={() => setReturning(!returning)}>{returning ? "Cancel return" : "Return for changes"}</Button>
              {returning ? <Button disabled={saving || !reason.trim()} onClick={() => void respond("RETURN")}>{action === "RETURN" ? "Returning…" : "Send back to employee"}</Button>
                : <Button disabled={saving} onClick={() => void respond("APPROVE")}>{action === "APPROVE" ? "Approving…" : "Approve correction"}</Button>}
            </div>
          </div>}
          {error && error.action !== "ACKNOWLEDGE" && <p role="alert" className="text-body text-danger">{error.message}</p>}
        </>}
    </DialogContent>
  </Dialog>;
}

export function IdentityCorrections({ token, scope, mine, onResubmit }: {
  token: string; scope: string; mine: boolean; onResubmit?: (start: CorrectionStart) => void;
}) {
  const [status, setStatus] = useState<CorrectionStatus | "">(mine ? "" : "PENDING");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const list = useQuery({
    queryKey: ["ems-identity-corrections", scope, "list", mine, status, page],
    queryFn: ({ signal }) => EmsIdentityService.corrections(token, mine, page, status, signal),
    gcTime: 0, retry: false,
  });
  return <SectionCard title={mine ? "My correction requests" : "Employee correction requests"}>
    {!mine && <div className="max-w-xs"><FormField label="Request status">
      <NativeSelect value={status} onChange={e => { setStatus(e.target.value as CorrectionStatus | ""); setPage(1); }}>
        <option value="">All statuses</option>
        {Object.entries(states).map(([value, entry]) => <option key={value} value={value}>{entry.label}</option>)}
      </NativeSelect>
    </FormField></div>}
    {list.isPending ? <LoadingState label="Loading correction requests…" /> : list.isError
      ? <ErrorState description={list.error.message} onRetry={() => void list.refetch()} /> : <>
        {list.data.data.length ? <ul className="divide-y divide-border">{list.data.data.map(row => <li key={row.id}>
          <Button variant="ghost" aria-haspopup="dialog" className="h-auto w-full flex-col items-start justify-between gap-control whitespace-normal px-2 py-3 text-left sm:flex-row sm:items-center"
            onClick={e => { focusRef.current = e.currentTarget; setOpen(row.id); }}>
            <span className="min-w-0 break-words"><span className="block font-semibold">{mine ? row.fields.map(identityFieldLabel).join(", ") : row.employeeName}</span>
              {!mine && <span className="block text-caption">{row.fields.map(identityFieldLabel).join(", ")}</span>}
              <RequestTiming row={row} /></span>
            <CorrectionBadge row={row} />
          </Button>
        </li>)}</ul> : <EmptyState title={status === "PENDING" ? "No requests awaiting HR" : "No correction requests"} />}
        {list.data.pagination.pages > 1 && <nav aria-label="Correction pages" className="flex flex-wrap items-center gap-control">
          <Button variant="outline" disabled={list.data.pagination.page <= 1} onClick={() => setPage(list.data.pagination.page - 1)}>Previous</Button>
          <span className="text-caption">Page {list.data.pagination.page} of {list.data.pagination.pages}</span>
          <Button variant="outline" disabled={list.data.pagination.page >= list.data.pagination.pages} onClick={() => setPage(list.data.pagination.page + 1)}>Next</Button>
        </nav>}
      </>}
    {open && <CorrectionDetail key={open} id={open} mine={mine} token={token} scope={scope} focusRef={focusRef}
      onClose={() => setOpen(null)} onResubmit={onResubmit} />}
  </SectionCard>;
}
