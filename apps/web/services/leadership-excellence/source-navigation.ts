import type { ExecutionAssignment, ExecutionResult } from "./execution/types";
import type { PlanningView } from "./performance-planning/types";

/** A deep link identifies one authorised approved snapshot, never the live draft. */
export function approvedPlanningSource(
  view: PlanningView,
  request: { documentId: string; itemId: string; version: number; kind: string; cycle: string },
  today: string,
) {
  if (!Number.isInteger(request.version) || request.version < 1 ||
      !["objective", "goal"].includes(request.kind)) return null;
  const document = view.documents.find((entry) => entry.id === request.documentId &&
    entry.cycle === request.cycle && entry.permissions.canRead);
  const snapshot = document?.versions.find((entry) => entry.version === request.version && entry.effectiveDate <= today);
  if (!document || !snapshot) return null;
  if (snapshot.approvedItem && (snapshot.approvedItem.itemId !== request.itemId || snapshot.approvedItem.kind !== request.kind)) return null;
  if (snapshot.itemVersions && snapshot.itemVersions[request.itemId] !== request.version) return null;
  const item = (request.kind === "objective" ? snapshot.data.objectives : snapshot.data.goals)
    .find((entry) => entry.id === request.itemId);
  return item ? { document, snapshot, item } : null;
}

/** A result ID from another assignment/version cannot select a lookalike period. */
export function executionPeriodSource(
  assignment: ExecutionAssignment,
  results: ExecutionResult[],
  periodId: string | null,
  resultId: string | null,
  start?: string | null,
  end?: string | null,
) {
  const scheduled = assignment.periods.find((entry) => entry.id === periodId);
  const result = results.find((entry) => entry.assignmentKey === assignment.key && entry.periodId === periodId && (!resultId || entry.id === resultId));
  if (resultId && result?.id !== resultId) return null;
  const resultStart = result?.periodStart || scheduled?.start;
  const resultEnd = result?.periodEnd || scheduled?.end;
  if ((start && start !== resultStart) || (end && end !== resultEnd)) return null;
  const historical = !!result && (!scheduled || resultStart !== scheduled.start || resultEnd !== scheduled.end);
  if (historical) {
    if (!resultStart || !resultEnd) return null;
    return { result, historical, period: {
      id: result.periodId, label: `${resultStart} to ${resultEnd}`, start: resultStart, end: resultEnd,
      // The old observation cannot inherit a changed schedule's target.
      target: null, upper: null, scheduled: false,
    } };
  }
  return scheduled ? { period: scheduled, result, historical: false } : null;
}
