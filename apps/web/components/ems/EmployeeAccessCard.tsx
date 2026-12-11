"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EmsAccessService, type AccessChange } from "@/services/ems-access.service";
import ChangeAccessDialog, { accessLabel } from "./ChangeAccessDialog";
import { refreshAccessViews } from "./access-refresh";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// Access level as a kit badge tone: Admins stand out most, Employee stays plain.
const ROLE_TONE: Record<string, "default" | "info" | "success" | "warning" | "neutral"> = {
  SUPER_ADMIN: "default", ADMIN: "default", MANAGEMENT: "info", HR: "success", HOD: "warning", EMPLOYEE: "neutral",
};
const when = (value: string) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function historyLine(change: AccessChange) {
  if (change.kind === "DECLINED") return `Declined suggested ${accessLabel(change.suggestedRole)}`;
  if (change.kind === "SUGGESTED") return `Suggested ${accessLabel(change.suggestedRole)}`;
  const move = change.fromRole === change.toRole ? accessLabel(change.toRole) : `${accessLabel(change.fromRole)} → ${accessLabel(change.toRole)}`;
  return change.kind === "APPROVED" ? `Approved suggestion: ${move}` : move;
}

/**
 * Access on a profile: the person's actual company role (read-only here), what their import suggested, and the access
 * history. Admins can Change access and approve or decline a suggestion; HR sees it all read-only.
 */
export default function EmployeeAccessCard({ employeeId, name, token }: { employeeId: string; name: string; token: string }) {
  const client = useQueryClient();
  const key = ["ems-access", employeeId];
  const access = useQuery({ queryKey: key, queryFn: () => EmsAccessService.employee(employeeId, token) });
  const [changing, setChanging] = useState(false), [showAll, setShowAll] = useState(false), [notice, setNotice] = useState<string | null>(null);
  // Reload every screen that shows access, the Employees list included, not just this card.
  const refresh = () => { void refreshAccessViews(client); };
  const decide = useMutation({
    mutationFn: (decision: "APPROVE" | "DECLINE") => EmsAccessService.decide({ employeeIds: [employeeId], decision,
      expectedRevisions: { [employeeId]: access.data!.revision } }, token),
    onSuccess: (result, decision) => {
      setNotice(result.skipped[0]?.reason ?? (decision === "APPROVE" ? "Suggestion approved." : "Suggestion declined."));
      refresh();
    },
  });

  if (access.isPending) return <p className="text-xs text-muted-foreground" role="status">Loading access…</p>;
  if (access.error || !access.data) return <p role="alert" className="text-xs text-danger">{(access.error as Error)?.message ?? "Access could not load."}</p>;
  const data = access.data;
  const pending = data.suggestedAccessState === "PENDING" && data.suggestedAccess;
  const history = showAll ? data.history : data.history.slice(0, 3);

  return <div className="space-y-3" data-access-card>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Badge variant={ROLE_TONE[data.role ?? ""] ?? "neutral"} className="h-auto px-3 py-1.5 font-bold uppercase tracking-wide">{accessLabel(data.role)}</Badge>
      {data.canChange && data.accountLinked && <Button variant="outline" size="sm" type="button" onClick={() => { setNotice(null); setChanging(true); }}>Change access</Button>}
      {data.canSuggest && <Button variant="outline" size="sm" type="button" onClick={() => { setNotice(null); setChanging(true); }}>Suggest a change</Button>}
    </div>
    {!data.accountLinked && <p className="text-xs text-muted-foreground">No BEES account linked yet. Access can be changed once they have one.</p>}

    {pending && <div className="rounded-lg border border-warning/50 bg-warning-subtle px-3 py-2 text-xs text-warning" data-access-suggestion>
      {data.suggestedBy
        ? <p>{data.suggestedBy.by ?? "HR"} suggested <strong>{accessLabel(data.suggestedAccess)}</strong>: “{data.suggestedBy.reason}”. Waiting for an Admin.</p>
        : <p>Their import suggested <strong>{accessLabel(data.suggestedAccess)}</strong>{data.sheetValue ? ` (“${data.sheetValue}”)` : ""}. Waiting for an Admin.</p>}
      {data.canChange && <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" type="button" disabled={decide.isPending || !data.accountLinked} onClick={() => decide.mutate("APPROVE")}>Approve {accessLabel(data.suggestedAccess)}</Button>
        <Button variant="outline" size="sm" type="button" disabled={decide.isPending} onClick={() => decide.mutate("DECLINE")}>Decline</Button>
      </div>}
    </div>}
    {!pending && data.suggestedAccessState && <p className="text-xs text-muted-foreground">Suggested {accessLabel(data.suggestedAccess)} · {data.suggestedAccessState === "APPROVED" ? "approved" : "declined"}</p>}
    {(notice || decide.error) && <p role="status" className="text-xs text-foreground">{notice ?? (decide.error as Error).message}</p>}

    <div>
      <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Access history</p>
      {data.history.length ? <ol className="space-y-1.5">
        {history.map(change => <li key={change.id} className="text-xs text-foreground">
          <span className="font-semibold">{historyLine(change)}</span>
          <span className="block text-muted-foreground">{when(change.changedAt)} · {change.actorName ?? "An Admin"} · {change.reason}</span>
        </li>)}
      </ol> : <p className="text-xs text-muted-foreground">No changes since registration.</p>}
      {data.history.length > 3 && <Button variant="link" size="sm" type="button" onClick={() => setShowAll(v => !v)} className="mt-1 h-auto p-0 text-xs">
        {showAll ? "Show fewer" : `Show all ${data.history.length}${data.hasMoreHistory ? "+" : ""}`}</Button>}
    </div>

    {changing && <ChangeAccessDialog token={token} people={[{ id: employeeId, name, role: data.role, revision: data.revision }]}
      mode={data.canChange ? "change" : "suggest"} onClose={() => setChanging(false)}
      onDone={result => { setNotice(result.changed ? (data.canChange ? "Access changed." : "Suggestion sent to the Admins.") : null); refresh(); }} />}
  </div>;
}
