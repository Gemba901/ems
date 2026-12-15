import type {
  ApprovedReviewSummary,
  CoachingMetadata,
  EffectivenessAssessment,
} from '../common/contracts';
import type {
  ExecutionAction,
  ExecutionAssignment,
  ExecutionGoal,
  ExecutionView,
} from '../execution/execution.types';
import type { IntelligenceSelection } from './intelligence.selection';
import type { IntelligenceView } from './intelligence.types';
import {
  attachDevelopment,
  type DevelopmentSource,
} from './intelligence.development';
import { intelligenceCsv } from './intelligence.csv';

function fixture() {
  const report = {
    generatedAt: '2026-02-20T10:00:00.000Z',
    today: '2026-02-20',
    revisions: { planning: 3, execution: 4 },
    filters: { scope: 'ORGANIZATION', cycle: '2026' },
    access: { scopeLabel: 'Organisation' },
    kpis: [],
    measuredResults: [],
    actions: [],
    support: [],
    notes: [],
  } as unknown as IntelligenceView;
  const execution: Pick<ExecutionView, 'actor' | 'references'> = {
    actor: {
      userId: 'user-a',
      employeeId: 'employee-a',
      departmentId: 'production',
      name: 'David',
      role: 'ADMIN',
    },
    references: {
      departments: [
        { id: 'production', name: 'Production' },
        { id: 'finance', name: 'Finance' },
      ],
      people: [
        {
          id: 'employee-a',
          name: 'David',
          userId: 'user-a',
          departmentId: 'production',
          position: 'Operator',
          role: 'EMPLOYEE',
        },
        {
          id: 'manager-a',
          name: 'Sara',
          userId: 'manager-user',
          departmentId: 'production',
          position: 'Manager',
          role: 'HOD',
        },
      ],
    },
  };
  const selected: IntelligenceSelection = {
    goals: [
      {
        key: 'plan-a/goal-a/v2',
        documentId: 'plan-a',
        version: 2,
        cycle: '2026',
        current: true,
        item: { id: 'goal-a' },
        kind: 'INDIVIDUAL',
        scopeId: 'employee-a',
      } as ExecutionGoal,
    ],
    assignments: [
      {
        documentId: 'plan-a',
        assignment: { id: 'kpi-a' },
        version: 2,
        current: true,
      } as ExecutionAssignment,
    ],
    actions: [
      {
        key: 'plan-a/action-a/v2',
        documentId: 'plan-a',
        version: 2,
        cycle: '2026',
        action: {
          id: 'action-a',
          dueDate: '2026-01-01',
          ownerId: 'employee-a',
        },
      } as ExecutionAction,
    ],
  };
  const review: ApprovedReviewSummary = {
    id: 'review-a',
    code: 'REV-001',
    type: 'PERSONAL',
    version: 3,
    revisionInProgress: true,
    planDocumentId: 'plan-a',
    planVersion: 2,
    planReferences: {
      goals: [{ id: 'goal-a', version: 2 }],
      assignments: [{ id: 'kpi-a', version: 2 }],
    },
    departmentId: 'production',
    periodStart: '2026-01-01',
    periodEnd: '2026-01-31',
    subjectId: 'employee-a',
    reviewerId: 'manager-a',
    meetingDate: '2026-02-05',
    nextReviewDate: '2026-03-05',
    approvedById: 'manager-a',
    approvedAt: '2026-02-06T10:00:00.000Z',
    acknowledgement: {
      version: 3,
      employeeId: 'employee-a',
      acknowledgedAt: '2026-02-07T10:00:00.000Z',
      concern: false,
      comment: 'PRIVATE-acknowledgement',
    },
    linkedActionIds: ['action-a', 'hidden-action'],
    restricted: false,
    content: {
      achievements: 'PRIVATE-review',
      challenges: '',
      learning: '',
      supportNeeded: '',
      recognition: '',
      findings: '',
      decisions: '',
      noInputReason: '',
      dataLimitReason: '',
      snapshot: { secret: 'PRIVATE-snapshot' },
    },
  };
  const coaching: CoachingMetadata = {
    id: 'coaching-a',
    code: 'COACH-001',
    kind: 'COACHING',
    planDocumentId: 'plan-a',
    departmentId: 'production',
    subjectId: 'employee-a',
    reviewerId: 'manager-a',
    date: '2026-02-05',
    relatesTo: 'goal:goal-a',
    hasResponse: false,
    linkedActionIds: ['action-a', 'hidden-action'],
    createdAt: '2026-02-05T08:00:00.000Z',
    updatedAt: '2026-02-05T08:00:00.000Z',
  };
  const assessment: EffectivenessAssessment = {
    id: 'assessment-a',
    actionId: 'action-a',
    actionDocumentId: 'plan-a',
    actionTitle: 'Check machine setup',
    ownerId: 'employee-a',
    departmentId: 'production',
    status: 'PARTLY_EFFECTIVE',
    note: 'PRIVATE-assessment-note',
    evidence: 'PRIVATE-assessment-evidence',
    assessedById: 'manager-a',
    assessedAt: '2026-02-15T12:00:00.000Z',
    version: 2,
  };
  const source: DevelopmentSource = {
    reviews: [review],
    coaching: [coaching],
    effectiveness: [assessment],
  };
  const attach = () => attachDevelopment(report, source, execution, selected);
  return {
    report,
    execution,
    selected,
    source,
    review,
    coaching,
    assessment,
    attach,
  };
}

describe('Area 06 to 07 development reporting boundary', () => {
  it('uses latest approved metadata during revision, without changing KPI results or source records', () => {
    const f = fixture();
    const before = structuredClone(f.source);
    const result = f.attach();
    expect(result.development?.reviews[0]).toMatchObject({
      id: 'review-a',
      version: 3,
      revisionInProgress: true,
      acknowledgementStatus: 'ACKNOWLEDGED',
      subjectName: 'David',
      reviewerName: 'Sara',
      departmentName: 'Production',
      linkedActionIds: ['action-a'],
    });
    expect(result.development?.summary).toEqual({
      approvedReviews: 1,
      awaitingAcknowledgement: 0,
      acknowledgedReviews: 1,
      coachingConversations: 1,
      awaitingCoachingResponse: 1,
      effectiveActions: 0,
      partlyEffectiveActions: 1,
      notEffectiveActions: 0,
    });
    expect(result.kpis).toBe(f.report.kpis);
    expect(result.measuredResults).toBe(f.report.measuredResults);
    expect(f.source).toEqual(before);
  });

  it('excludes confidential fields at JSON and CSV boundaries, even for an authorised admin', () => {
    const f = fixture();
    Object.assign(f.coaching, {
      topic: 'PRIVATE-topic',
      notes: 'PRIVATE-notes',
      response: 'PRIVATE-response',
    });
    const result = f.attach();
    expect(JSON.stringify(result)).not.toContain('PRIVATE-');
    const csv = intelligenceCsv(result);
    expect(csv).toContain('"AREA_06_REVIEW"');
    expect(csv).toContain('"AREA_06_COACHING"');
    expect(csv).toContain('"AREA_06_EFFECTIVENESS"');
    expect(csv).toContain('PARTLY_EFFECTIVE');
    expect(csv).not.toContain('PRIVATE-');
    expect(csv).not.toContain('hidden-action');
    expect(result.development?.reviews[0].sourceHref).toContain(
      'reviewId=review-a&version=3',
    );
  });

  it('does not treat an earlier version acknowledgement as acknowledgement of the current approval', () => {
    const f = fixture();
    f.review.acknowledgement!.version = 2;
    expect(f.attach().development?.reviews[0]).toMatchObject({
      acknowledgement: null,
      acknowledgementStatus: 'AWAITING_ACKNOWLEDGEMENT',
    });
    expect(f.attach().development?.summary.awaitingAcknowledgement).toBe(1);
    f.review.type = 'DEPARTMENT';
    expect(f.attach().development?.reviews[0].acknowledgementStatus).toBe(
      'NOT_REQUIRED',
    );
    expect(f.attach().development?.summary.awaitingAcknowledgement).toBe(0);
  });

  it('MY and person filters use performance subject/owner, never reviewer/assessor alone', () => {
    const f = fixture();
    f.report.filters.scope = 'MY';
    f.review.subjectId = 'other';
    f.review.reviewerId = 'employee-a';
    f.coaching.subjectId = 'other';
    f.coaching.reviewerId = 'employee-a';
    f.assessment.ownerId = 'other';
    f.assessment.assessedById = 'employee-a';
    expect(f.attach().development).toMatchObject({
      reviews: [],
      coaching: [],
      effectiveness: [],
    });
    f.review.subjectId = 'user-a'; // Canonical EMS user -> employee mapping.
    f.coaching.subjectId = 'employee-a';
    f.assessment.ownerId = 'employee-a';
    expect(f.attach().development?.summary.approvedReviews).toBe(1);
    f.report.filters.scope = 'ORGANIZATION';
    f.report.filters.personId = 'someone-else';
    expect(f.attach().development).toMatchObject({
      reviews: [],
      coaching: [],
      effectiveness: [],
    });
  });

  it('intersects department, authorised selected plans and actions instead of trusting provider-wide access', () => {
    const f = fixture();
    f.report.filters.scope = 'DEPARTMENT';
    f.review.departmentId = 'finance';
    f.coaching.departmentId = 'finance';
    f.assessment.departmentId = 'finance';
    expect(f.attach().development).toMatchObject({
      reviews: [],
      coaching: [],
      effectiveness: [],
    });
    f.report.filters.scope = 'ORGANIZATION';
    f.selected.goals = [];
    f.selected.actions = [];
    expect(f.attach().development).toMatchObject({
      reviews: [],
      coaching: [],
      effectiveness: [],
    });
  });

  it('uses overlapping review periods and event dates for coaching/effectiveness, not action due date', () => {
    const f = fixture();
    f.report.filters.startDate = '2026-01-31';
    f.report.filters.endDate = '2026-02-15';
    expect(f.attach().development).toMatchObject({
      reviews: [expect.any(Object)],
      coaching: [expect.any(Object)],
      effectiveness: [expect.any(Object)],
    });
    f.report.filters.startDate = '2026-02-01';
    expect(f.attach().development?.reviews).toEqual([]);
    f.report.filters.endDate = '2026-02-14';
    expect(f.attach().development?.effectiveness).toEqual([]);
    f.report.filters.endDate = '2026-02-04';
    expect(f.attach().development?.coaching).toEqual([]);
  });

  it('requires exact approved goal/assignment versions when filtering by goal or pillar', () => {
    const f = fixture();
    f.report.filters.goalKey = 'plan-a/goal-a/v2';
    expect(f.attach().development?.reviews).toHaveLength(1);
    f.review.planReferences = {
      goals: [{ id: 'goal-a', version: 1 }],
      assignments: [{ id: 'kpi-a', version: 1 }],
    };
    expect(f.attach().development?.reviews).toEqual([]);
    f.review.planReferences = {
      goals: [],
      assignments: [{ id: 'kpi-a', version: 2 }],
    };
    expect(f.attach().development?.reviews).toHaveLength(1);
    delete f.review.planReferences;
    expect(f.attach().development?.reviews).toEqual([]);
    delete f.report.filters.goalKey;
    expect(f.attach().development?.reviews).toHaveLength(1); // Legacy still visible at plan scope.
    f.report.filters.pillar = 'OPX';
    expect(f.attach().development?.reviews).toEqual([]);
  });

  it('only attributes current goal/KPI coaching to narrow selections and leaves role-level entries at plan scope', () => {
    const f = fixture();
    f.report.filters.objectiveKey = 'company/objective/v1';
    expect(f.attach().development?.coaching).toHaveLength(1);
    f.selected.goals[0].current = false;
    expect(f.attach().development?.coaching).toEqual([]);
    f.coaching.relatesTo = 'kpi:kpi-a';
    expect(f.attach().development?.coaching).toHaveLength(1);
    f.selected.assignments[0].current = false;
    expect(f.attach().development?.coaching).toEqual([]);
    f.coaching.relatesTo = 'role';
    expect(f.attach().development?.coaching).toEqual([]);
    delete f.report.filters.objectiveKey;
    expect(f.attach().development?.coaching).toHaveLength(1);
  });

  it('keeps assessments tied to the exact action document and counts duplicate identities once', () => {
    const f = fixture();
    f.source.reviews.push(structuredClone(f.review));
    f.source.coaching.push(structuredClone(f.coaching));
    f.source.effectiveness.push(structuredClone(f.assessment));
    expect(f.attach().development?.summary).toMatchObject({
      approvedReviews: 1,
      coachingConversations: 1,
      partlyEffectiveActions: 1,
    });
    f.source.effectiveness.forEach((a) => {
      a.actionDocumentId = 'another-plan';
    });
    expect(f.attach().development?.effectiveness).toEqual([]);
  });

  it('exports only selected metadata and neutralises formula-like labels', () => {
    const f = fixture();
    f.review.code = '=REVIEW()';
    f.source.reviews.push({
      ...f.review,
      id: 'excluded-review',
      planDocumentId: 'other-year-plan',
      code: 'EXCLUDED',
    });
    const csv = intelligenceCsv(f.attach());
    expect(csv).toContain('"\'=REVIEW()"');
    expect(csv).not.toContain('EXCLUDED');
    expect(csv).not.toContain('excluded-review');
  });
});
