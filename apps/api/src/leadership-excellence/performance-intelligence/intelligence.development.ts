import type {
  ApprovedReviewSummary,
  CoachingMetadata,
  EffectivenessAssessment,
} from '../common/contracts';
import type { ExecutionView } from '../execution/execution.types';
import type { IntelligenceSelection } from './intelligence.selection';
import type {
  IntelligenceDevelopment,
  IntelligenceView,
} from './intelligence.types';

export interface DevelopmentSource {
  reviews: ApprovedReviewSummary[];
  coaching: CoachingMetadata[];
  effectiveness: EffectivenessAssessment[];
}

const root = '/leadership-excellence/reviews-development';
const unique = <T extends { id: string }>(rows: T[]) => [
  ...new Map(rows.map((row) => [row.id, row])).values(),
];

/**
 * Area 06 already applies tenant/reader permissions. Intersect that output with
 * this report's approved planning scope and date window, and explicitly select
 * metadata fields. Even an authorised manager's confidential text is excluded
 * from Area 07 JSON/CSV/print rather than merely hidden in the UI.
 */
export function attachDevelopment(
  report: IntelligenceView,
  source: DevelopmentSource,
  execution: Pick<ExecutionView, 'actor' | 'references'>,
  selected: IntelligenceSelection,
): IntelligenceView {
  const f = report.filters;
  const canonical = (id: string) =>
    execution.references.people.find((p) => p.id === id || p.userId === id)
      ?.id || id;
  const name = (id: string) =>
    execution.references.people.find((p) => p.id === id || p.userId === id)
      ?.name || '';
  const departmentName = (id: string | null) =>
    execution.references.departments.find((d) => d.id === id)?.name || '';
  const person =
    f.scope === 'MY'
      ? execution.actor.employeeId || execution.actor.userId
      : f.personId;
  const department =
    f.departmentId ||
    (f.scope === 'DEPARTMENT' ? execution.actor.departmentId : undefined);
  // Reviewer/assessor access is permission, not ownership of the performance.
  const inScope = (departmentId: string | null, subjectId: string) =>
    (!department || department === departmentId) &&
    (!person || canonical(person) === canonical(subjectId));
  const inDate = (value: string) => {
    const date = value.slice(0, 10);
    return (
      (!f.startDate || date >= f.startDate) && (!f.endDate || date <= f.endDate)
    );
  };
  const narrow = !!(f.goalKey || f.objectiveKey || f.pillar || f.alignment);
  const plans = new Set(selected.goals.map((g) => g.documentId));
  const selectedAction = (documentId: string | null, actionId: string) =>
    selected.actions.find(
      (a) => a.documentId === documentId && a.action.id === actionId,
    );
  const safeLinks = (documentId: string, ids: string[]) =>
    ids.filter((id) =>
      selected.actions.some(
        (a) =>
          a.action.id === id &&
          (a.documentId === documentId ||
            selected.goals.some((g) => g.documentId === documentId)),
      ),
    );

  const reviews: IntelligenceDevelopment['reviews'] = unique(source.reviews)
    .filter((r) => {
      if (
        !plans.has(r.planDocumentId) ||
        !inScope(r.departmentId, r.subjectId) ||
        (f.startDate && r.periodEnd < f.startDate) ||
        (f.endDate && r.periodStart > f.endDate)
      )
        return false;
      // Under a goal/pillar selector, use ONLY the frozen approved references.
      // Legacy snapshots without these identities remain available at plan scope.
      if (!narrow) return true;
      return (
        (r.planReferences?.goals || []).some((ref) =>
          selected.goals.some(
            (g) =>
              g.documentId === r.planDocumentId &&
              g.item.id === ref.id &&
              g.version === ref.version,
          ),
        ) ||
        (r.planReferences?.assignments || []).some((ref) =>
          selected.assignments.some(
            (a) =>
              a.documentId === r.planDocumentId &&
              a.assignment.id === ref.id &&
              a.version === ref.version,
          ),
        )
      );
    })
    .map((r) => {
      const ack =
        r.acknowledgement?.version === r.version ? r.acknowledgement : null;
      return {
        id: r.id,
        code: r.code,
        type: r.type,
        version: r.version,
        revisionInProgress: r.revisionInProgress,
        planDocumentId: r.planDocumentId,
        planVersion: r.planVersion,
        departmentId: r.departmentId,
        departmentName: departmentName(r.departmentId),
        subjectId: r.subjectId,
        subjectName: name(r.subjectId),
        reviewerId: r.reviewerId,
        reviewerName: name(r.reviewerId),
        periodStart: r.periodStart,
        periodEnd: r.periodEnd,
        meetingDate: r.meetingDate,
        nextReviewDate: r.nextReviewDate,
        approvedAt: r.approvedAt,
        restricted: r.restricted,
        acknowledgement: ack
          ? {
              version: ack.version,
              employeeId: ack.employeeId,
              acknowledgedAt: ack.acknowledgedAt,
              concern: ack.concern,
            }
          : null,
        acknowledgementStatus:
          r.type === 'DEPARTMENT'
            ? ('NOT_REQUIRED' as const)
            : ack
              ? ('ACKNOWLEDGED' as const)
              : ('AWAITING_ACKNOWLEDGEMENT' as const),
        linkedActionIds: safeLinks(r.planDocumentId, r.linkedActionIds),
        sourceHref: `${root}/reviews?${new URLSearchParams({ reviewId: r.id, version: String(r.version) })}`,
      };
    });

  const coaching: IntelligenceDevelopment['coaching'] = unique(source.coaching)
    .filter((c) => {
      if (
        !plans.has(c.planDocumentId) ||
        !inScope(c.departmentId, c.subjectId) ||
        !inDate(c.date)
      )
        return false;
      if (!narrow) return true;
      // Conversations are tied to a current role/goal/KPI, not historical scores.
      if (c.relatesTo.startsWith('goal:'))
        return selected.goals.some(
          (g) =>
            g.current &&
            g.documentId === c.planDocumentId &&
            g.item.id === c.relatesTo.slice(5),
        );
      if (c.relatesTo.startsWith('kpi:'))
        return selected.assignments.some(
          (a) =>
            a.current &&
            a.documentId === c.planDocumentId &&
            a.assignment.id === c.relatesTo.slice(4),
        );
      return false;
    })
    .map((c) => ({
      id: c.id,
      code: c.code,
      kind: c.kind,
      planDocumentId: c.planDocumentId,
      departmentId: c.departmentId,
      departmentName: departmentName(c.departmentId),
      subjectId: c.subjectId,
      subjectName: name(c.subjectId),
      reviewerId: c.reviewerId,
      reviewerName: name(c.reviewerId),
      date: c.date,
      relatesTo: c.relatesTo,
      hasResponse: c.hasResponse,
      linkedActionIds: safeLinks(c.planDocumentId, c.linkedActionIds),
      sourceHref: `${root}/feedback-coaching?${new URLSearchParams({ coachingId: c.id })}`,
    }));

  const effectiveness: IntelligenceDevelopment['effectiveness'] = unique(
    source.effectiveness,
  )
    .filter(
      (a) =>
        inScope(a.departmentId, a.ownerId) &&
        inDate(a.assessedAt) &&
        !!selectedAction(a.actionDocumentId, a.actionId),
    )
    .map((a) => {
      const action = selectedAction(a.actionDocumentId, a.actionId)!;
      return {
        id: a.id,
        actionId: a.actionId,
        actionDocumentId: a.actionDocumentId,
        actionTitle: a.actionTitle,
        ownerId: a.ownerId,
        ownerName: name(a.ownerId),
        departmentId: a.departmentId,
        departmentName: departmentName(a.departmentId),
        status: a.status,
        assessedById: a.assessedById,
        assessedByName: name(a.assessedById),
        assessedAt: a.assessedAt,
        version: a.version,
        sourceHref: `${root}/improvement-actions?${new URLSearchParams({ actionId: a.actionId, assessmentVersion: String(a.version) })}`,
        actionHref: `/leadership-excellence/execution/delivery-actions?${new URLSearchParams(
          {
            cycle: action.cycle,
            scope: f.scope === 'MY' ? 'personal' : 'department',
            action: action.key,
          },
        )}`,
      };
    });
  reviews.sort(
    (a, b) =>
      b.approvedAt.localeCompare(a.approvedAt) || a.id.localeCompare(b.id),
  );
  coaching.sort(
    (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
  effectiveness.sort(
    (a, b) =>
      b.assessedAt.localeCompare(a.assessedAt) || a.id.localeCompare(b.id),
  );
  return {
    ...report,
    development: {
      reviews,
      coaching,
      effectiveness,
      summary: {
        approvedReviews: reviews.length,
        awaitingAcknowledgement: reviews.filter(
          (r) => r.acknowledgementStatus === 'AWAITING_ACKNOWLEDGEMENT',
        ).length,
        acknowledgedReviews: reviews.filter(
          (r) => r.acknowledgementStatus === 'ACKNOWLEDGED',
        ).length,
        coachingConversations: coaching.length,
        awaitingCoachingResponse: coaching.filter((c) => !c.hasResponse).length,
        effectiveActions: effectiveness.filter((a) => a.status === 'EFFECTIVE')
          .length,
        partlyEffectiveActions: effectiveness.filter(
          (a) => a.status === 'PARTLY_EFFECTIVE',
        ).length,
        notEffectiveActions: effectiveness.filter(
          (a) => a.status === 'NOT_EFFECTIVE',
        ).length,
      },
    },
    notes: [
      ...report.notes,
      'Reviews use the latest approved Area 06 version. Acknowledgement applies only to that version; a draft revision does not replace it.',
      'Review periods overlap the selected dates. Coaching and effectiveness use their event dates. Confidential review text and coaching notes are not included.',
      'Goal and pillar filters require approved review references; older reviews without version references appear only at plan scope. Coaching relates to current goals and KPIs.',
      'Action effectiveness is an assessment of delivery, not a KPI result or a company performance score.',
    ],
  };
}
