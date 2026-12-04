import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { calendarPeriods, planningCalendarIssues } from './planning-calendar';
import { measurementValueIssue } from './planning-measurements';
import {
  cleanNumber,
  cleanText,
  departmentGoalSmartIssues,
  FREQUENCIES,
  isManager,
  objectiveAllocations,
  objectiveAlignmentValues,
  parentReferenceIssues,
  permissions,
  resolveApprovedParent,
  sourceIssues,
  validDate,
  validObjectivePriority,
  validObjectiveWeightage,
  assignmentReadinessIssues,
  planSetupIssues,
  validatePlan,
  approvedPlanningItems,
} from './planning.rules';
import type {
  Goal,
  Frequency,
  Objective,
  PlanningActor,
  PlanningDocument,
  PlanningReferences,
  PlanningState,
  ProgrammeResult,
  TargetPeriod,
} from './planning.types';

export function programmeItemLocked(
  document: PlanningDocument,
  kind: string,
  id: string,
) {
  const approval = document.itemApprovals?.find(
    (a) => a.kind === kind && a.itemId === id,
  );
  return approval
    ? approval.status === 'APPROVED'
    : document.status === 'APPROVED';
}
export function programmeItemIssues(
  document: PlanningDocument,
  kind: 'objective' | 'goal',
  id: string,
  state: PlanningState,
  refs: PlanningReferences,
  today: string,
): string[] {
  const item = (
    kind === 'objective' ? document.data.objectives : document.data.goals
  ).find((i) => i.id === id);
  if (!item) return ['Select an existing commitment in this plan.'];
  // Whole-plan approval carries forward the version of each locked goal.
  if (document.kind === 'DEPARTMENT' && programmeItemLocked(document, kind, id))
    return [];
  const calendarIssues = planningCalendarIssues(document, refs, item);
  const errors: string[] = [];
  const need = (value: unknown, message: string) => {
    if (!value) errors.push(message);
  };
  const person = (value: string) => refs.people.some((p) => p.id === value);
  const numeric = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value);
  need(
    person(document.data.approverId),
    'Choose the designated approver in plan settings.',
  );
  need(item.title.trim(), 'Describe the commitment.');
  need(
    item.measure?.trim() && item.unit?.trim(),
    'Enter the KPI / measurement and unit.',
  );
  need(item.definition?.trim(), 'Explain exactly how this measure is counted.');
  need(numeric(item.target), 'Enter a numerical target; zero is valid.');
  for (const [label, value] of [
    ['Baseline', item.baseline],
    ['Target', item.target],
  ] as const) {
    const issue = measurementValueIssue(item.unit, value, label);
    if (issue) errors.push(issue);
  }
  need(person(item.ownerId), 'Choose the responsible person from EMS.');
  need(
    validDate(item.endDate) &&
      item.endDate >= document.data.startDate &&
      item.endDate <= document.data.endDate,
    'Choose a due date within the planning period.',
  );
  need(
    ['HIGHER', 'LOWER', 'MAINTAIN_MIN', 'MAINTAIN_MAX'].includes(
      item.direction || '',
    ),
    'Choose whether a higher, lower or maintained value is required.',
  );
  if (document.kind !== 'INDIVIDUAL') {
    need(
      numeric(item.baseline),
      'Record the measured baseline before approval; an explanation is not a measured baseline.',
    );
    need(
      item.baselinePeriod?.trim(),
      'Identify the baseline measurement period.',
    );
  }
  if (item.unit === '%')
    for (const [label, value] of [
      ['Baseline', item.baseline],
      ['Target', item.target],
    ] as const)
      if (numeric(value))
        need(
          value >= 0 && value <= 100,
          `${label} percentage must be from 0 to 100.`,
        );
  if (numeric(item.target) && numeric(item.baseline)) {
    if (item.direction === 'HIGHER')
      need(
        item.target >= item.baseline,
        'A higher-is-better target must be at least the baseline.',
      );
    if (item.direction === 'LOWER')
      need(
        item.target <= item.baseline,
        'A lower-is-better target must not exceed the baseline.',
      );
  }
  if (kind === 'objective') {
    const o = item as Objective;
    need(o.result?.trim(), 'Write the measurable company result.');
    const alignments = objectiveAlignmentValues(o);
    need(
      alignments.length > 0 &&
        alignments.every((value) =>
          ['Q', 'C', 'D', 'S', 'M', 'T', 'OTHER'].includes(value),
        ),
      'Select one or more QCDSMT alignments or Business focus.',
    );
    if (alignments.includes('OTHER'))
      need(o.otherBusinessFocus?.trim(), 'Describe the Business focus.');
    need(o.dataSource?.trim(), 'Identify the source of the company measure.');
    need(
      FREQUENCIES.includes(o.reviewFrequency as Frequency),
      'Choose the company measurement review frequency.',
    );
    need(o.selectionReason?.trim(), 'Explain why this objective was selected.');
    need(
      o.approach?.trim(),
      'Explain how the company will achieve this result.',
    );
    need(
      o.guardrails?.trim(),
      'Describe quality, safety or other controls that must remain satisfactory.',
    );
    need(
      validObjectivePriority(o.priority),
      'Enter priority as a whole number from 1 to 10.',
    );
    need(
      validObjectiveWeightage(o.weightage, o.pillar, refs, document),
      'Enter weightage within the selected pillar allocation.',
    );
    const allocation = objectiveAllocations(
      document.data.objectives,
      refs,
      document,
    ).find((a) => a.pillar === o.pillar);
    need(
      allocation && allocation.total <= allocation.target,
      `${o.pillar || 'Selected pillar'}: objective weightages must not exceed ${allocation?.target || 'the pillar allocation'}%.`,
    );
    errors.push(
      ...sourceIssues(
        { ...o, sourceRationale: o.sourceRationale || o.selectionReason || '' },
        state,
      ),
    );
  } else {
    const g = item as Goal;
    // Older department plans can contain an explicitly justified ongoing duty
    // or a contribution linked to an approved company goal instead of an objective.
    const legacyDepartmentGoal =
      document.kind === 'DEPARTMENT' &&
      document.planningModel !== 'PROGRAMME' &&
      (g.parent ? g.parent.itemKind !== 'OBJECTIVE' : !!g.ongoingReason?.trim());
    if (document.kind === 'INDIVIDUAL')
      need(
        g.ownerId === document.scopeId,
        'The individual commitment belongs to the selected EMS employee.',
      );
    need(
      g.source?.trim(),
      'Identify the baseline / measurement source and checks.',
    );
    need(
      FREQUENCIES.includes(g.frequency as never),
      'Choose the measurement review frequency.',
    );
    need(
      g.parent || legacyDepartmentGoal,
      document.kind === 'INDIVIDUAL'
        ? 'Choose an approved department goal for this individual plan.'
        : 'Choose an approved company objective for this department goal.',
    );
    if (g.parent) {
      errors.push(...parentReferenceIssues(document, g.parent, state));
      const resolved = resolveApprovedParent(state, g.parent);
      if (resolved)
        need(
          g.endDate <= resolved.goal.endDate &&
            g.endDate >= resolved.goal.startDate,
          'The contribution due date must stay within its approved parent period.',
        );
    }
    if (document.kind === 'DEPARTMENT') {
      errors.push(...departmentGoalSmartIssues(g));
      need(
        (legacyDepartmentGoal && !g.parent) ||
          (Number.isSafeInteger(g.goalNo) && Number(g.goalNo) >= 1),
        'Save this contribution with its approved parent to generate its goal code.',
      );
      need(
        g.departmentCode,
        'Save this contribution to generate its department goal ID.',
      );
      need(
        !document.data.goals.some(
          (other) => other.id !== g.id && other.code === g.code,
        ),
        'This department goal ID already exists. Resolve the duplicate before approval.',
      );
      // Keep assignment and action codes intact so a readiness link opens
      // the editor for the record that actually needs attention.
      const relatedIssues = legacyDepartmentGoal
        ? validatePlan(document, state, refs, today, id)
        : assignmentReadinessIssues(document, state, refs, id);
      return [
        ...new Set([
          ...calendarIssues,
          ...errors.map((issue) => `${item.code}: ${issue}`),
          ...relatedIssues,
        ]),
      ];
    }
    errors.push(...assignmentReadinessIssues(document, state, refs, id));
  }
  return [...calendarIssues, ...errors];
}

/** The workspace badges, submit checks and final approval share one validator. */
export function planningReadinessIssues(
  document: PlanningDocument,
  state: PlanningState,
  refs: PlanningReferences,
  today: string,
): string[] {
  const rows =
    document.kind === 'COMPANY'
      ? document.data.objectives
      : document.data.goals;
  const programme =
    document.kind === 'DEPARTMENT' ||
    (['COMPANY', 'INDIVIDUAL'].includes(document.kind) &&
      (document.planningModel === 'PROGRAMME' ||
        rows.some((row) => row.direction)));
  if (!programme) return validatePlan(document, state, refs, today);
  const errors = planSetupIssues(document, state, refs);
  if (document.kind === 'DEPARTMENT')
    errors.push(...planningCalendarIssues(document, refs));
  if (!rows.length) errors.push('Add at least one measurable commitment.');
  if (document.kind === 'COMPANY')
    for (const allocation of objectiveAllocations(
      document.data.objectives,
      refs,
      document,
    )) {
      if (allocation.count && !allocation.balanced)
        errors.push(
          `${allocation.pillar}: objective weightages must total exactly ${allocation.target}% before approving the whole plan. Currently ${allocation.total}%.`,
        );
    }
  for (const row of rows)
    errors.push(
      ...programmeItemIssues(
        document,
        document.kind === 'COMPANY' ? 'objective' : 'goal',
        row.id,
        state,
        refs,
        today,
      ),
    );
  errors.push(...assignmentReadinessIssues(document, state, refs));
  return [...new Set(errors)];
}

/** Resolve only an immutable approved item. Draft data is never a result target. */
export function programmeCommitment(
  document: PlanningDocument,
  itemId: string,
  version: number,
) {
  const snapshot = document.versions.find((v) => v.version === version);
  if (!snapshot)
    throw new BadRequestException('Choose an approved commitment version.');
  if (
    (snapshot.approvedItem && snapshot.approvedItem.itemId !== itemId) ||
    (snapshot.itemVersions?.[itemId] &&
      snapshot.itemVersions[itemId] !== version)
  )
    throw new BadRequestException(
      'Choose this commitment’s own approval version.',
    );
  const item =
    document.kind === 'COMPANY'
      ? snapshot.companyPlanningModel === 'MEASURABLE_OBJECTIVES' &&
        snapshot.data.objectives.find((i) => i.id === itemId)
      : snapshot.data.goals.find((i) => i.id === itemId);
  if (!item)
    throw new BadRequestException(
      'This commitment was not approved in that version.',
    );
  return { snapshot, item };
}

/** The initial approval can report the commitment's earlier planning periods.
 * Subsequent revisions start on their effective dates. A revision inside a
 * calendar period creates two explicit segments, each with one immutable target. */
export function programmeResultPeriods(
  document: PlanningDocument,
  itemId: string,
  version: number,
): TargetPeriod[] {
  const { snapshot, item } = programmeCommitment(document, itemId, version);
  const history = document.versions
    .filter((entry) =>
      approvedPlanningItems(document, entry).some(
        (row) => row.goal.id === itemId,
      ),
    )
    .sort((a, b) => a.version - b.version);
  const first = history[0];
  if (!first) return [];
  const start = item.startDate || snapshot.data.startDate;
  const end = item.endDate || snapshot.data.endDate;
  const frequency = (
    document.kind === 'COMPANY'
      ? (item as Objective).reviewFrequency
      : (item as Goal).frequency
  ) as Frequency;
  const purpose = document.kind === 'COMPANY' ? 'REVIEW' : 'REPORTING';
  const periods = calendarPeriods(
    start,
    end,
    frequency,
    snapshot.calendar,
    purpose,
  );
  const effective = (entry: typeof snapshot) =>
    entry.version === first.version ? start : entry.effectiveDate;
  const activeAt = (date: string) => history.filter((entry) => effective(entry) <= date).at(-1);
  const previousDay = (value: string) =>
    new Date(Date.parse(`${value}T00:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10);
  const boundaries = [
    ...new Set([
      start,
      ...history.map(effective).filter((date) => date > start && date <= end),
    ]),
  ].sort().filter((date) => date === start || activeAt(date)?.version !== activeAt(previousDay(date))?.version);
  const result: TargetPeriod[] = [];
  for (const period of periods) {
    const cuts = [
      period.start,
      ...boundaries.filter((date) => date > period.start && date <= period.end),
    ];
    for (let index = 0; index < cuts.length; index++) {
      const segmentStart = cuts[index];
      const active = activeAt(segmentStart);
      if (active?.version !== version) continue;
      const segmentEnd =
        index + 1 < cuts.length ? previousDay(cuts[index + 1]) : period.end;
      const segment =
        segmentStart === period.start && segmentEnd === period.end
          ? period
          : calendarPeriods(
              segmentStart,
              segmentEnd,
              frequency,
              snapshot.calendar,
              purpose,
            )[0];
      result.push({
        ...segment,
        id: `${segmentStart}/${segmentEnd}`,
        label:
          segmentStart === segmentEnd
            ? segmentStart
            : `${segmentStart} – ${segmentEnd}`,
        start: segmentStart,
        end: segmentEnd,
        target: item.target ?? null,
      });
    }
  }
  return result;
}
export function programmeTargetMet(actual: number, item: Objective | Goal) {
  if (typeof item.target !== 'number' || !Number.isFinite(item.target))
    return false;
  if (item.direction === 'LOWER' || item.direction === 'MAINTAIN_MAX')
    return actual <= item.target;
  if (item.direction === 'HIGHER' || item.direction === 'MAINTAIN_MIN')
    return actual >= item.target;
  return false;
}
export function recordProgrammeResult(
  document: PlanningDocument,
  state: PlanningState,
  payload: Record<string, unknown>,
  actor: PlanningActor,
  today = new Date().toISOString().slice(0, 10),
) {
  if (!['COMPANY', 'DEPARTMENT', 'INDIVIDUAL'].includes(document.kind))
    throw new BadRequestException(
      'Choose a measurable company, department or individual commitment.',
    );
  if (!permissions({ ...document, status: 'DRAFT' }, actor).canEdit)
    throw new ForbiddenException(
      'Only an authorised planner or the responsible individual can record results.',
    );
  const itemId = cleanText(payload.itemId, 100),
    version = Number(payload.version);
  const { item, snapshot } = programmeCommitment(document, itemId, version);
  if (snapshot.effectiveDate > today)
    throw new BadRequestException(
      'This approved commitment is not effective yet.',
    );
  const periodStart = cleanText(payload.periodStart, 10),
    periodEnd = cleanText(payload.periodEnd, 10);
  if (
    !validDate(periodStart) ||
    !validDate(periodEnd) ||
    periodStart > periodEnd ||
    periodStart < snapshot.data.startDate ||
    periodEnd > snapshot.data.endDate
  )
    throw new BadRequestException(
      'Choose a measurement period within the planning period.',
    );
  if (periodEnd > today)
    throw new BadRequestException(
      'Actual results cannot include future dates. Choose a completed reporting period.',
    );
  const reportingPeriod = programmeResultPeriods(
    document,
    itemId,
    version,
  ).find(
    (period) =>
      period.start === periodStart &&
      period.end === periodEnd &&
      period.scheduled !== false,
  );
  if (!reportingPeriod)
    throw new BadRequestException(
      'Choose a scheduled reporting period for the approval version effective during that period. Split a period at a revision effective date.',
    );
  if (
    (state.programmeResults || []).some(
      (r) =>
        r.documentId === document.id &&
        r.itemId === itemId &&
        r.periodStart <= periodEnd &&
        r.periodEnd >= periodStart &&
        r.status !== 'REJECTED',
    )
  )
    throw new ConflictException(
      'This commitment already has a measurement for that period.',
    );
  let actual = cleanNumber(payload.actual);
  const numerator = cleanNumber(payload.numerator),
    denominator = cleanNumber(payload.denominator);
  if (numerator !== null || denominator !== null) {
    if (
      item.unit !== '%' ||
      !Number.isInteger(numerator) ||
      !Number.isInteger(denominator) ||
      numerator === null ||
      denominator === null ||
      numerator < 0 ||
      denominator <= 0 ||
      numerator > denominator
    )
      throw new BadRequestException(
        'Percentage counts need a positive whole total and a qualifying count between zero and the total.',
      );
    actual = Math.round((numerator / denominator) * 10000) / 100;
  }
  if (actual === null || (item.unit === '%' && (actual < 0 || actual > 100)))
    throw new BadRequestException(
      'Enter a valid measured value; zero is valid and a blank value is not zero.',
    );
  const actualIssue = measurementValueIssue(item.unit, actual, 'Actual');
  if (actualIssue) throw new BadRequestException(actualIssue);
  const source = cleanText(payload.source),
    notes = cleanText(payload.notes);
  if (!source || !notes)
    throw new BadRequestException(
      'Identify the source and describe its evidence, scope and checks.',
    );
  const result: ProgrammeResult = {
    id: randomUUID(),
    documentId: document.id,
    itemId,
    itemKind: document.kind === 'COMPANY' ? 'OBJECTIVE' : 'GOAL',
    version,
    scope: document.kind as ProgrammeResult['scope'],
    periodStart,
    periodEnd,
    actual,
    numerator,
    denominator,
    source,
    notes,
    status: 'PENDING',
    recordedBy: actor.userId,
    recordedAt: new Date().toISOString(),
    verifiedBy: '',
    verifiedAt: '',
    verificationNote: '',
  };
  (state.programmeResults ||= []).push(result);
  return result.id;
}
export function verifyProgrammeResult(
  document: PlanningDocument,
  state: PlanningState,
  payload: Record<string, unknown>,
  actor: PlanningActor,
) {
  if (!permissions(document, actor).canApprove)
    throw new ForbiddenException(
      'Only the designated approver can verify the measurement.',
    );
  const result = state.programmeResults?.find(
    (r) => r.id === payload.id && r.documentId === document.id,
  );
  if (!result || result.status !== 'PENDING')
    throw new ConflictException('Select a measurement awaiting verification.');
  if (result.recordedBy === actor.userId)
    throw new ForbiddenException(
      'The recorder cannot verify their own measurement.',
    );
  const note = cleanText(payload.note);
  if (!['VERIFIED', 'REJECTED'].includes(String(payload.decision)) || !note)
    throw new BadRequestException(
      'Choose the verification decision and record the evidence checks.',
    );
  result.status = payload.decision as 'VERIFIED' | 'REJECTED';
  result.verificationNote = note;
  result.verifiedBy = actor.userId;
  result.verifiedAt = new Date().toISOString();
  return result.id;
}
export function reviewProgrammeResult(
  document: PlanningDocument,
  state: PlanningState,
  payload: Record<string, unknown>,
  actor: PlanningActor,
  today = new Date().toISOString().slice(0, 10),
) {
  if (document.kind !== 'COMPANY' || !permissions(document, actor).canApprove)
    throw new ForbiddenException(
      'Only the designated company approver can record this management review.',
    );
  const itemId = cleanText(payload.itemId, 100),
    version = Number(payload.version),
    { item, snapshot } = programmeCommitment(document, itemId, version);
  if (snapshot.effectiveDate > today)
    throw new BadRequestException(
      'This approved commitment is not effective yet.',
    );
  const decision = cleanText(payload.decision),
    note = cleanText(payload.note),
    nextReviewDate = cleanText(payload.nextReviewDate, 10);
  if (
    !['INVESTIGATE', 'SUSTAIN', 'REVISE'].includes(decision) ||
    !note ||
    !validDate(nextReviewDate)
  )
    throw new BadRequestException(
      'Enter the management decision, reason and next review date.',
    );
  const latest = (state.programmeResults || [])
    .filter(
      (r) =>
        r.documentId === document.id &&
        r.itemId === itemId &&
        r.version === version &&
        r.status === 'VERIFIED',
    )
    .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0];
  if (
    decision === 'SUSTAIN' &&
    (!latest || !programmeTargetMet(latest.actual, item))
  )
    throw new BadRequestException(
      'Verify the company objective’s own result meeting its target before sustaining the method.',
    );
  const review = {
    id: randomUUID(),
    documentId: document.id,
    itemId,
    version,
    resultId: latest?.id || '',
    decision: decision as 'INVESTIGATE' | 'SUSTAIN' | 'REVISE',
    note,
    nextReviewDate,
    reviewedBy: actor.userId,
    reviewedAt: new Date().toISOString(),
  };
  (state.programmeReviews ||= []).push(review);
  return review.id;
}
