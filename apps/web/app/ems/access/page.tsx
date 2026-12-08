"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { Role } from "@/types/role";
import { useAuthStore } from "@/store/auth.store";
import { EmsAccessService, type AccessResult } from "@/services/ems-access.service";
import { accessLabel } from "@/components/ems/ChangeAccessDialog";
import { ACCESS_BATCH, checkPicked, sendInBatches, togglePicked, type Picked } from "@/components/ems/access-selection";
import { refreshAccessViews } from "@/components/ems/access-refresh";

/**
 * Access suggestions: people an import suggested for access above Employee. Everyone registered as Employee;
 * an Admin approves (gives the suggested access) or declines here. HR can see the list.
 */
export default function AccessSuggestionsPage() {
  const { accessToken, user } = useAuthStore();
  const client = useQueryClient();
  const [batchId, setBatchId] = useState<string | undefined>();
  useEffect(() => { setBatchId(new URLSearchParams(window.location.search).get("batch") || undefined); }, []);
  const query = useQuery({
    queryKey: ["ems-access-suggestions", user?.organizationId, batchId ?? "all"],
    queryFn: () => EmsAccessService.suggestions(accessToken!, batchId), enabled: !!accessToken,
  });
  const rows = useMemo(() => query.data?.suggestions ?? [], [query.data]);
  // Each selected person keeps the suggestion's revision from when they were selected: that is what the Admin
  // reviewed, and what is sent. If the list refreshes with a newer version, the row is flagged and left out until
  // it's selected again, so an approval never lands on a suggestion nobody looked at.
  const [picked, setPicked] = useState<Picked>(new Map());
  const { ready, changed } = useMemo(() => checkPicked(picked, rows), [picked, rows]);
  const [reason, setReason] = useState(""), [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const [result, setResult] = useState<{ decision: string; value: AccessResult; error: string | null; notSent: number } | null>(null);
  const decide = useMutation({
    // Any number can be selected; they're sent 200 at a time (the server's limit per request).
    mutationFn: async (decision: "APPROVE" | "DECLINE") => {
      setProgress({ sent: 0, total: ready.size });
      return sendInBatches(ready, (employeeIds, expectedRevisions) => EmsAccessService.decide({
        employeeIds, decision, reason: reason.trim() || undefined, expectedRevisions }, accessToken!),
        (sent, total) => setProgress({ sent, total }));
    },
    onSuccess: (outcome, decision) => {
      setResult({ decision, value: outcome.result, error: outcome.error, notSent: outcome.notSent });
      if (!outcome.error) setReason("");
      // Everything sent is done (saved or skipped with a reason). If a batch failed, the rest stay selected.
      const sent = new Set([...outcome.result.changedIds, ...outcome.result.skipped.map(skip => skip.employeeId)]);
      setPicked(previous => outcome.error ? new Map([...previous].filter(([id]) => !sent.has(id))) : new Map());
      void refreshAccessViews(client);
    },
    onSettled: () => setProgress(null),
  });
  const canDecide = !!query.data?.canDecide, busy = decide.isPending;
  const all = rows.length > 0 && rows.every(r => ready.has(r.employeeId));
  const toggle = (r: (typeof rows)[number]) => setPicked(p => togglePicked(p, r, !ready.has(r.employeeId)));

  return <ProtectedRoute allowedRoles={[Role.SUPER_ADMIN, Role.ADMIN, Role.HR]}>
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/ems/employees" aria-label="Back to Employees" className="text-slate-500 hover:text-purple-800"><ArrowLeft className="h-5 w-5" /></Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Access suggestions</h1>
          <p className="text-sm text-slate-500">Everyone registers as Employee. An Admin approves or declines anything higher that an import or HR suggested.</p>
        </div>
      </div>
      {batchId && <p className="text-sm text-slate-600">From one import only. <Link href="/ems/access" onClick={() => setBatchId(undefined)} className="font-medium text-purple-900 underline">Show all imports</Link></p>}

      {result && <div role="status" className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800">
        {result.value.changed} {result.decision === "APPROVE" ? "approved" : "declined"}.
        {result.error && <span className="block text-red-700">Stopped: {result.error} {result.notSent} still selected and not sent. Try again.</span>}
        {result.value.skipped.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-amber-900">
          {result.value.skipped.map(s => <li key={s.employeeId}><strong>{s.name}</strong>: {s.reason}</li>)}</ul>}
      </div>}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {canDecide && changed.size > 0 && <p role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
          {changed.size} {changed.size === 1 ? "suggestion has" : "suggestions have"} changed since you selected {changed.size === 1 ? "it" : "them"}, so {changed.size === 1 ? "it isn't" : "they aren't"} included. Check the rows marked <strong>Changed</strong>, then select them again.
        </p>}
        {canDecide && ready.size > 0 && <div className="flex flex-wrap items-end gap-2 border-b border-purple-100 bg-purple-50/60 px-4 py-3 text-xs text-purple-950">
          <span className="font-semibold">{ready.size} selected{ready.size > ACCESS_BATCH ? ` · sent ${ACCESS_BATCH} at a time` : ""}</span>
          {progress && <span role="status" className="text-purple-900">Saving {progress.sent} of {progress.total}…</span>}
          <label className="min-w-48 flex-1">Reason (optional, kept in each person&apos;s access history)
            <input value={reason} maxLength={500} disabled={busy} onChange={e => setReason(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800" /></label>
          <button type="button" disabled={busy} onClick={() => decide.mutate("APPROVE")} className="rounded-lg bg-purple-900 px-3 py-2 font-semibold text-white hover:bg-purple-950 disabled:opacity-50">Approve</button>
          <button type="button" disabled={busy} onClick={() => decide.mutate("DECLINE")} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Decline</button>
        </div>}
        {decide.error && <p role="alert" className="px-4 py-2 text-sm text-red-700">{(decide.error as Error).message}</p>}
        {query.isPending ? <p className="py-12 text-center text-sm text-slate-500">Loading…</p>
          : query.error ? <p role="alert" className="px-4 py-6 text-sm text-red-700">{(query.error as Error).message}</p>
          : !rows.length ? <p className="py-12 text-center text-sm text-slate-500">No suggestions waiting.</p>
          : <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-xs text-slate-500"><tr>
              {canDecide && <th scope="col" className="w-10 px-4 py-3"><input type="checkbox" aria-label={`Select all ${rows.length}`} checked={all}
                disabled={busy} onChange={() => setPicked(all ? new Map() : new Map(rows.map(r => [r.employeeId, r.revision])))} /></th>}
              {["Name", "Department", "Job title", "Now", "Suggested", "From"].map(h => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map(r => <tr key={r.employeeId} className="align-top">
              {canDecide && <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${r.name}`} checked={ready.has(r.employeeId)} disabled={busy} onChange={() => toggle(r)} /></td>}
              <td className="min-w-40 px-4 py-3"><Link href={`/ems/employees/${encodeURIComponent(r.employeeId)}`} className="font-semibold text-purple-900 underline underline-offset-2">{r.name}</Link>
                {changed.has(r.employeeId) && <span className="mt-1 block w-fit rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">Changed since you selected it</span>}
                {r.employeeCode && <span className="block font-mono text-xs text-slate-500">{r.employeeCode}</span>}</td>
              <td className="px-4 py-3 text-slate-600">{r.department ?? "—"}</td>
              <td className="px-4 py-3 text-slate-600">{r.jobTitle ?? "—"}</td>
              <td className="px-4 py-3 text-slate-600">{accessLabel(r.role)}{!r.accountLinked && <span className="block text-xs text-amber-800">No account linked yet</span>}</td>
              <td className="px-4 py-3"><span className="font-semibold text-slate-900">{accessLabel(r.suggestedAccess)}</span>
                {r.source !== 'HR' && r.sheetValue && <span className="block text-xs text-slate-500">Sheet: “{r.sheetValue}”</span>}</td>
              <td className="min-w-48 px-4 py-3 text-xs text-slate-600">{r.source === 'HR'
                ? <><span className="font-semibold text-slate-800">{r.suggestedBy ?? 'HR'}</span><span className="block break-words">“{r.suggestionReason}”</span></>
                : 'Import'}</td>
            </tr>)}</tbody>
          </table></div>}
      </div>
      {!canDecide && rows.length > 0 && <p className="text-xs text-slate-500">Only an Admin can approve or decline.</p>}
    </div>
  </ProtectedRoute>;
}
