import type {
  KpiDefinition,
  Pillar,
} from '../performance-planning/planning.types';

export interface IntelligenceFilters {
  cycle?: string;
  startDate?: string;
  endDate?: string;
  departmentId?: string;
  personId?: string;
  /** Exact authorised document/item/vN identity, including its approved version. */
  objectiveKey?: string;
  goalKey?: string;
  pillar?: Pillar;
  alignment?: 'Q' | 'C' | 'D' | 'S' | 'M' | 'T' | 'OTHER';
  scope?: 'MY' | 'DEPARTMENT' | 'ORGANIZATION';
  search?: string;
}
export type IntelligencePeriodStatus =
  | 'VERIFIED'
  | 'SUBMITTED'
  | 'DRAFT'
  | 'RETURNED'
  | 'MISSING'
  | 'NOT_DUE'
  | 'NOT_SCHEDULED';
export type IntelligenceFavourability =
  | 'FAVOURABLE'
  | 'UNFAVOURABLE'
  | 'ON_TARGET'
  | 'UNKNOWN';
export interface IntelligencePeriod {
  id: string;
  label: string;
  start: string;
  end: string;
  dueDate: string;
  due: boolean;
  submissionTime: string | null;
  submissionTimeZone: string | null;
  scheduled: boolean;
  partial: boolean;
  sourceResultId: string | null;
  officialResultId: string | null;
  /** Opens the original approved assignment/measurement and dated observation. */
  sourceHref?: string | null;
  historyHref?: string | null;
  status: IntelligencePeriodStatus;
  /** Previous verified result survives an unverified correction. */
  correctionPending: boolean;
  officialActual: number | null;
  provisionalActual: number | null;
  inputA: number | null;
  inputB: number | null;
  verifiedAt: string | null;
  target: number | null;
  upper: number | null;
  gap: number | null;
  favourability: IntelligenceFavourability;
}
export interface IntelligenceCoverage {
  scheduled: number;
  due: number;
  verified: number;
  submitted: number;
  missing: number;
  notDue: number;
  notScheduled: number;
  correctionPending: number;
  partial: boolean;
}
export interface IntelligencePlanReference {
  key: string;
  documentId: string;
  itemId: string;
  version: number;
  cycle: string;
  code: string;
  title: string;
  sourceHref: string;
}
export interface IntelligenceMeasure {
  key: string;
  source: 'AREA_04_KPI' | 'AREA_03_MEASURED_RESULT';
  documentId: string;
  itemId: string;
  assignmentId: string | null;
  version: number;
  current: boolean;
  effectiveDate: string;
  cycle: string;
  scope: string;
  departmentId: string;
  departmentName: string;
  personId: string;
  personName: string;
  goalKey: string;
  goalTitle: string;
  goalHref?: string | null;
  objective?: IntelligencePlanReference | null;
  code: string;
  name: string;
  pillar: Pillar | '';
  alignments: string[];
  unit: string;
  direction: string;
  aggregation: string;
  /** Exact immutable approved definition; programme measures have no KPI definition. */
  definition: KpiDefinition | null;
  measurementDefinition: string;
  measurementSource: string;
  officialActual: number | null;
  comparableTarget: number | null;
  comparableUpper: number | null;
  gap: number | null;
  favourability: IntelligenceFavourability;
  comparisonNote: string;
  coverage: IntelligenceCoverage;
  periods: IntelligencePeriod[];
  /** Chronological verified points only; versions and unlike measures never combined. */
  trend: {
    periodId: string;
    start: string;
    end: string;
    actual: number;
    target: number | null;
    verifiedAt: string;
    resultId: string;
  }[];
  sourceHref: string;
}
export interface IntelligenceView {
  generatedAt: string;
  today: string;
  revisions: { planning: number; execution: number };
  filters: IntelligenceFilters & {
    scope: 'MY' | 'DEPARTMENT' | 'ORGANIZATION';
  };
  access: {
    scopeLabel: string;
    canViewDepartment: boolean;
    canViewOrganization: boolean;
  };
  options: {
    cycles: string[];
    departments: { id: string; name: string }[];
    people: { id: string; name: string; departmentId: string | null }[];
    pillars: { code: Pillar; name: string }[];
    alignments: string[];
    objectives?: IntelligencePlanReference[];
    goals?: IntelligencePlanReference[];
  };
  summary: {
    kpis: number;
    companyMeasures: number;
    departmentMeasures: number;
    individualMeasures: number;
    verifiedPeriods: number;
    submittedPeriods: number;
    missingPeriods: number;
    correctionPending: number;
    atOrAboveTarget: number;
    belowTarget: number;
    incomparable: number;
    actions: number;
    overdueActions: number;
    openSupport: number;
    unacknowledgedSupport: number;
    overallScore: null;
  };
  /** Employee KPI numbers never stand in for independently measured company results. */
  kpis: IntelligenceMeasure[];
  measuredResults: IntelligenceMeasure[];
  actions: {
    key: string;
    documentId: string;
    goalKey: string;
    goalTitle: string;
    title: string;
    ownerId: string;
    ownerName: string;
    dueDate: string;
    status: string;
    /** Area 04 progress as originally exposed to report consumers. */
    progress: number;
    /** Null for older whole-action completions or pending checks without a milestone ledger. */
    verifiedMilestoneProgress: number | null;
    /** Previous whole-action reading, including completion recorded by status. Null if absent. */
    legacyReportedProgress: number | null;
    overdue: boolean;
    sourceHref: string;
  }[];
  support: {
    id: string;
    goalKey: string;
    goalTitle: string;
    title: string;
    assignedToId: string;
    assignedToName: string;
    dueDate: string;
    status: string;
    acknowledgedAt: string | null;
    overdue: boolean;
    sourceHref: string;
  }[];
  /** Area 05 checks are attached only to matching authorised versions/periods. */
  monitoring?: IntelligenceMonitoring;
  /** Permission-safe Area 06 metadata; confidential notes stay in Area 06. */
  development?: IntelligenceDevelopment;
  notes: string[];
}

export interface IntelligenceDevelopment {
  summary: {
    approvedReviews: number;
    awaitingAcknowledgement: number;
    acknowledgedReviews: number;
    coachingConversations: number;
    awaitingCoachingResponse: number;
    effectiveActions: number;
    partlyEffectiveActions: number;
    notEffectiveActions: number;
  };
  reviews: {
    id: string;
    code: string;
    type: 'DEPARTMENT' | 'PERSONAL';
    version: number;
    revisionInProgress: boolean;
    planDocumentId: string;
    planVersion: number | null;
    departmentId: string | null;
    departmentName: string;
    subjectId: string;
    subjectName: string;
    reviewerId: string;
    reviewerName: string;
    periodStart: string;
    periodEnd: string;
    meetingDate: string;
    nextReviewDate: string | null;
    approvedAt: string;
    acknowledgement: {
      version: number;
      employeeId: string;
      acknowledgedAt: string;
      concern: boolean;
    } | null;
    acknowledgementStatus:
      | 'ACKNOWLEDGED'
      | 'AWAITING_ACKNOWLEDGEMENT'
      | 'NOT_REQUIRED';
    restricted: boolean;
    linkedActionIds: string[];
    sourceHref: string;
  }[];
  coaching: {
    id: string;
    code: string;
    kind: 'RECOGNITION' | 'FEEDBACK' | 'COACHING';
    planDocumentId: string;
    departmentId: string | null;
    departmentName: string;
    subjectId: string;
    subjectName: string;
    reviewerId: string;
    reviewerName: string;
    date: string;
    relatesTo: string;
    hasResponse: boolean;
    linkedActionIds: string[];
    sourceHref: string;
  }[];
  effectiveness: {
    id: string;
    actionId: string;
    actionDocumentId: string | null;
    actionTitle: string;
    ownerId: string;
    ownerName: string;
    departmentId: string | null;
    departmentName: string;
    status: 'EFFECTIVE' | 'PARTLY_EFFECTIVE' | 'NOT_EFFECTIVE';
    assessedById: string;
    assessedByName: string;
    assessedAt: string;
    version: number;
    sourceHref: string;
    actionHref: string;
  }[];
}

export interface IntelligenceMonitoring {
  checks: {
    measureKey: string;
    assignmentId: string;
    documentId: string;
    version: number;
    name: string;
    periodId: string;
    periodLabel: string;
    actual: number;
    target: number | null;
    upper: number | null;
    status:
      | 'ON_TARGET'
      | 'NEEDS_ATTENTION'
      | 'BELOW_TARGET'
      | 'NOT_MEASURED'
      | 'TARGET_INCOMPLETE';
    gap: number | null;
    correctionPending: boolean;
    verifiedAt: string;
    sourceHref: string;
  }[];
  alerts: {
    id: string;
    kind: 'MISSING_RESULT' | 'VERIFIED_GAP' | 'OVERDUE_ACTION';
    status: string;
    title: string;
    detail: string;
    openedAt: string;
    updatedAt: string;
    sourceHref: string;
  }[];
}
