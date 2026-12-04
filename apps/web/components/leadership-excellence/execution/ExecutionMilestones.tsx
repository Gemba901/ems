import { useState, type FormEvent } from "react";
import type {
  ExecutionAction,
  ExecutionActionUpdate,
} from "@/services/leadership-excellence/execution.service";
import {
  Button,
  control,
  ErrorList,
  Field,
} from "../performance-planning/PlanningUi";
import { useExecution } from "./ExecutionProvider";
import { ExecutionStatus, ReloadExecutionEntries } from "./ExecutionUi";

type Editor =
  | { kind: "submit" | "return"; milestoneId: string }
  | { kind: "block" };

export function ExecutionMilestones({
  entry,
  update,
}: {
  entry: ExecutionAction;
  update?: ExecutionActionUpdate;
}) {
  const { data, run, busy } = useExecution();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revisions, setRevisions] = useState({
    execution: data.revision,
    planning: data.planningRevision,
  });
  const milestones = entry.action.milestones || [];
  const checks = update?.milestones || [];
  const status = update?.status || "NOT_STARTED";
  const owner = entry.canUpdate && status !== "COMPLETED";
  const progress = update?.progress ?? 0;
  const openWork = milestones.some((milestone) => {
    const step = checks.find((item) => item.milestoneId === milestone.id);
    return !step || step.status === "RETURNED";
  });
  function openEditor(next: Editor, initial = "") {
    setError("");
    setNotice("");
    setText(initial);
    setEditor(next);
  }
  async function send(
    command: "SUBMIT_MILESTONE" | "CHECK_MILESTONE" | "UPDATE_ACTION",
    fields: Record<string, unknown>,
    message: string,
  ) {
    setError("");
    setNotice("");
    try {
      const next = await run(
        command,
        {
          actionKey: entry.key,
          planningRevision: revisions.planning,
          ...fields,
        },
        revisions.execution,
      );
      setRevisions({
        execution: next.revision,
        planning: next.planningRevision,
      });
      setEditor(null);
      setText("");
      setNotice(message);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save your update. Please try again.",
      );
    }
  }
  function submitForm(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!editor || !value || busy) return;
    if (editor.kind === "block") {
      void send(
        "UPDATE_ACTION",
        { status: "BLOCKED", delayReason: value },
        "Action marked as blocked.",
      );
    } else if (editor.kind === "submit") {
      void send(
        "SUBMIT_MILESTONE",
        { milestoneId: editor.milestoneId, evidence: value },
        "Evidence submitted for verification.",
      );
    } else {
      void send(
        "CHECK_MILESTONE",
        { milestoneId: editor.milestoneId, decision: "RETURN", note: value },
        "Milestone returned to the owner.",
      );
    }
  }
  function form(label: string, button: string) {
    return (
      <form onSubmit={submitForm} className="mt-3 space-y-3">
        <Field label={label}>
          <textarea
            className={control}
            autoFocus
            rows={2}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={busy || !text.trim()}>
            {button}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => setEditor(null)}
          >
            Cancel
          </Button>
        </div>
      </form>
    );
  }
  return (
    <section aria-label="Action milestones" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Milestones</h3>
        <span className="text-sm font-medium tabular-nums">
          {progress}% verified
        </span>
      </div>
      <progress
        aria-label="Verified action progress"
        max={100}
        value={progress}
        className="block h-1.5 w-full accent-indigo-600"
      />
      <p className="text-xs text-slate-600">
        Each verified milestone adds its weight to the action’s progress.
      </p>
      {update?.legacyReportedProgress != null && (
        <p className="text-xs text-slate-600">
          Before milestone tracking, the owner reported {update.legacyReportedProgress}%.
        </p>
      )}
      <ErrorList error={error} />
      {error && (
        <ReloadExecutionEntries
          onReload={(execution, planning) =>
            setRevisions({ execution, planning })
          }
        />
      )}
      {notice && (
        <p role="status" className="text-sm text-emerald-700">
          {notice}
        </p>
      )}
      <ol className="divide-y divide-slate-200 rounded-lg border border-slate-200">
        {milestones.map((milestone) => {
          const check = checks.find(
            (item) => item.milestoneId === milestone.id,
          );
          const pending = check?.status === "SUBMITTED";
          const canReview =
            pending &&
            entry.canCheck &&
            check.submittedBy !== data.actor.userId;
          const canSubmit = owner && (!check || check.status === "RETURNED");
          const editing =
            editor &&
            editor.kind !== "block" &&
            editor.milestoneId === milestone.id;
          return (
            <li key={milestone.id} className="min-w-0 space-y-2 p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold">
                    {milestone.title}
                  </p>
                  <p className="text-xs text-slate-600">
                    Weight {milestone.weight}%
                  </p>
                </div>
                {check ? (
                  <ExecutionStatus status={check.status} />
                ) : (
                  <span className="text-xs text-slate-500">
                    Awaiting evidence
                  </span>
                )}
              </div>
              {check?.evidence && (
                <p className="whitespace-pre-wrap break-words text-sm text-slate-700">
                  <strong>Evidence</strong> · {check.evidence}
                </p>
              )}
              {check?.reviewNote && (
                <p className="whitespace-pre-wrap break-words text-sm text-slate-700">
                  <strong>Reviewer feedback</strong> · {check.reviewNote}
                </p>
              )}
              {editing &&
                canSubmit &&
                editor.kind === "submit" &&
                form("Evidence reference or link", "Submit for verification")}
              {editing &&
                canReview &&
                editor.kind === "return" &&
                form("What should the owner change?", "Return to owner")}
              {editing && !canSubmit && !canReview && (
                <div className="mt-2 text-sm text-slate-600">
                  This milestone has been updated.{" "}
                  <button
                    type="button"
                    className="text-indigo-700 underline"
                    onClick={() => setEditor(null)}
                  >
                    Close editor
                  </button>
                </div>
              )}
              {!editing && (canSubmit || canReview) && (
                <div className="flex flex-wrap gap-2">
                  {canSubmit && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || !!editor}
                      onClick={() =>
                        openEditor(
                          { kind: "submit", milestoneId: milestone.id },
                          check?.evidence,
                        )
                      }
                    >
                      {check ? "Resubmit evidence" : "Add evidence"}
                    </Button>
                  )}
                  {canReview && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy || !!editor}
                        onClick={() =>
                          void send(
                            "CHECK_MILESTONE",
                            { milestoneId: milestone.id, decision: "VERIFY" },
                            "Milestone verified.",
                          )
                        }
                      >
                        Verify milestone
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !!editor}
                        onClick={() =>
                          openEditor({
                            kind: "return",
                            milestoneId: milestone.id,
                          })
                        }
                      >
                        Return for changes
                      </Button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {update?.status === "BLOCKED" && update.delayReason && (
        <p className="whitespace-pre-wrap break-words text-sm text-amber-800">
          <strong>Blocked</strong> · {update.delayReason}
        </p>
      )}
      {owner &&
        openWork &&
        (editor?.kind === "block" ? (
          form("What is blocking this action?", "Mark as blocked")
        ) : (
          <div className="flex flex-wrap gap-2">
            {(status === "NOT_STARTED" || status === "BLOCKED") && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy || !!editor}
                onClick={() =>
                  void send(
                    "UPDATE_ACTION",
                    { status: "IN_PROGRESS" },
                    "Action in progress.",
                  )
                }
              >
                {status === "BLOCKED" ? "Resume action" : "Start action"}
              </Button>
            )}
            {status !== "BLOCKED" && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || !!editor}
                onClick={() => openEditor({ kind: "block" })}
              >
                Mark as blocked
              </Button>
            )}
          </div>
        ))}
    </section>
  );
}
