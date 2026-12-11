"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { EmsAccessService, type AccessResult, type AccessRole } from "@/services/ems-access.service";
import { ACCESS_ROLE_LABELS, ASSIGNABLE_ROLES } from "./onboarding-access";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

export const accessLabel = (role?: string | null) =>
  role ? ACCESS_ROLE_LABELS[role as keyof typeof ACCESS_ROLE_LABELS] ?? (role === "SUPER_ADMIN" ? "Super Admin" : role) : "No access yet";

/**
 * Change access for one person (profile) or several (Employees list): Admins only, a reason is kept in the history.
 * mode "suggest" is HR's version: the same choice and reason, saved as a suggestion an Admin approves or declines.
 *
 * What's saved is what the dialog shows: people passed without a revision (the Employees list) are read fresh when
 * the dialog opens, with their current access, and those revisions are sent. Anyone changed after that is skipped
 * and listed ("Changed since you opened it"), never changed on details nobody reviewed.
 */
export default function ChangeAccessDialog({ people, token, onClose, onDone, mode = "change" }: {
  people: { id: string; name: string; role?: string | null; revision?: number }[];
  token: string; onClose: () => void; onDone: (result: AccessResult) => void; mode?: "change" | "suggest";
}) {
  const suggesting = mode === "suggest";
  const [showNames, setShowNames] = useState(false);
  const needsLoad = people.some(p => p.revision === undefined);
  const fresh = useQuery({
    queryKey: ["ems-access-people", ...people.map(p => p.id)],
    queryFn: () => EmsAccessService.people(people.map(p => p.id), token),
    enabled: needsLoad, staleTime: Infinity, gcTime: 0, retry: false,
  });
  // The people as reviewed in this dialog, each with the revision that will be sent.
  const shown = needsLoad
    ? fresh.data?.people.map(p => ({ id: p.employeeId, name: p.name, role: p.role, revision: p.revision })) ?? []
    : people as { id: string; name: string; role?: string | null; revision: number }[];
  const missing = needsLoad && fresh.data ? people.length - shown.length : 0;
  const single = shown.length === 1 ? shown[0] : null;
  const [role, setRole] = useState<AccessRole | "">(""), [reason, setReason] = useState("");
  const [result, setResult] = useState<AccessResult | null>(null);
  const save = useMutation({
    mutationFn: () => (suggesting ? EmsAccessService.suggest : EmsAccessService.change)({
      employeeIds: shown.map(p => p.id), role: role as AccessRole, reason: reason.trim(),
      expectedRevisions: Object.fromEntries(shown.map(p => [p.id, p.revision])),
    }, token),
    onSuccess: value => { onDone(value); if (value.skipped.length) setResult(value); else onClose(); },
  });
  const busy = save.isPending;
  const loaded = !needsLoad || !!fresh.data;
  const ready = loaded && shown.length > 0 && !!role && reason.trim().length >= 3 && (!single || role !== single.role);

  // The kit dialog handles focus, Escape and the backdrop; it won't close while saving.
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>{suggesting ? "Suggest access change" : "Change access"}</DialogTitle>
        <DialogDescription render={<div />} className="break-words">{!loaded ? (fresh.error ? null : "Checking everyone's current access…") : single ? `${single.name} · now ${accessLabel(single.role)}` : <>{shown.length} people{" "}
          <Button variant="link" type="button" onClick={() => setShowNames(v => !v)} className="h-auto p-0 text-xs">{showNames ? "Hide names" : "Show names"}</Button></>}</DialogDescription>
        {!single && showNames && <ul className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-border p-2 text-xs text-foreground" data-access-names>
          {shown.map(p => <li key={p.id}>{p.name}{p.role !== undefined ? ` · now ${accessLabel(p.role)}` : ""}</li>)}</ul>}
        {fresh.error && <p role="alert" className="mt-1 text-sm text-danger">{(fresh.error as Error).message}</p>}
        {missing > 0 && <p className="mt-1 text-xs text-warning">{missing} of the selected {missing === 1 ? "person is" : "people are"} no longer in this company and won&apos;t be included.</p>}
      </DialogHeader>

      {result ? <div className="space-y-2 text-sm" role="status">
        <p className="text-foreground">{result.changed ? `${result.changed} ${suggesting ? "suggested" : "changed"}.` : "Nothing changed."} {result.skipped.length} skipped:</p>
        <ul className="max-h-60 space-y-1 overflow-y-auto rounded-lg border border-warning/50 bg-warning-subtle p-2 text-xs text-warning">
          {result.skipped.map(s => <li key={s.employeeId}><strong>{s.name}</strong>: {s.reason}</li>)}
        </ul>
      </div> : <div className="space-y-4">
        <label className="block text-xs font-medium text-muted-foreground">{suggesting ? "Suggested access" : "New access"}
          <NativeSelect value={role} disabled={busy} onChange={event => setRole(event.target.value as AccessRole)} className="mt-1 w-full">
            <option value="">Choose…</option>
            {ASSIGNABLE_ROLES.map(r => <option key={r} value={r} disabled={!!single && single.role === r}>{accessLabel(r)}{single?.role === r ? " (current)" : ""}</option>)}
          </NativeSelect>
        </label>
        <label className="block text-xs font-medium text-muted-foreground">Reason (kept in the access history)
          <Textarea value={reason} disabled={busy} maxLength={500} rows={3} onChange={event => setReason(event.target.value)}
            placeholder="e.g. Appointed HOD of Stores from 1 December" className="mt-1" />
        </label>
        <p className="text-xs text-muted-foreground">{suggesting
          ? "Nothing changes yet: an Admin approves or declines it on Access suggestions, and sees your reason."
          : "Takes effect on their next page load. You can't change your own access, and the company keeps at least one Admin."}</p>
        {save.error && <p role="alert" className="text-sm text-danger">{(save.error as Error).message}</p>}
      </div>}

      <DialogFooter>
        {result ? <Button type="button" onClick={onClose}>Close</Button> : <>
          <Button variant="outline" type="button" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="button" disabled={busy || !ready} onClick={() => save.mutate()}>{busy ? "Saving…" : suggesting ? "Send suggestion" : "Change access"}</Button>
        </>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
