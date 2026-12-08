import { ConflictException } from '@nestjs/common';
import { emptyExecutionState } from '../execution/execution.projection';
import type {
  ExecutionAssignment,
  ExecutionResult,
  ExecutionView,
} from '../execution/execution.types';
import type { PlanningView } from '../performance-planning/planning.types';
import { PerformanceIntelligenceService } from './performance-intelligence.service';
import type { AccessTokenPayload } from '../../auth/access-token-payload';
import { Role } from '../../common/enum/role.enum';

jest.mock('../execution/execution.service', () => ({
  ExecutionService: class {},
}));
jest.mock('../performance-planning/performance-planning.service', () => ({
  PerformancePlanningService: class {},
}));
jest.mock('../monitoring-control/monitoring-control.service', () => ({
  MonitoringControlService: class {},
}));
jest.mock('../reviews-development/reviews-development.service', () => ({
  ReviewsDevelopmentService: class {},
}));

const user: AccessTokenPayload = {
  tokenType: 'ACCESS',
  userId: 'user-a',
  organizationId: 'tenant-a',
  roleId: 1,
  roleLevel: Role.EMPLOYEE,
  email: null,
  isAdminOrg: false,
};
const actor = {
  userId: 'user-a',
  employeeId: 'employee-a',
  departmentId: 'dept-a',
  name: 'Employee A',
  role: 'EMPLOYEE',
};
function setup() {
  const view: ExecutionView = {
    ...emptyExecutionState(),
    revision: 2,
    planningRevision: 3,
    today: '2026-11-23',
    actor,
    canViewDepartment: false,
    references: { departments: [], people: [] },
    goals: [],
    assignments: [],
    actions: [],
  };
  const plan: PlanningView = {
    revision: 3,
    actor,
    documents: [],
    kras: [],
    definitions: [],
    sharedActions: [],
    references: { departments: [], people: [], pillars: [], teams: [] },
  };
  const execution = { getWorkspace: jest.fn().mockResolvedValue(view) };
  const planning = { getWorkspace: jest.fn().mockResolvedValue(plan) };
  const monitoring = {
    getIntelligenceData: jest
      .fn()
      .mockResolvedValue({ assignments: [], alerts: [] }),
  };
  const development = {
    listApprovedReviews: jest.fn().mockResolvedValue([]),
    listCoachingMetadata: jest.fn().mockResolvedValue([]),
    listEffectiveness: jest.fn().mockResolvedValue([]),
  };
  const service = new PerformanceIntelligenceService(
    execution as never,
    planning as never,
    monitoring as never,
    development as never,
  );
  return { view, plan, execution, planning, monitoring, development, service };
}

/** Real reporting projection with only the persistence/source boundary mocked. */
function correctionFixture() {
  const f = setup();
  f.view.today = '2026-02-03';
  const periods = ['01', '02', '03'].map((day) => ({
    id: `2026-01-${day}/2026-01-${day}`,
    label: `January ${day}`,
    start: `2026-01-${day}`,
    end: `2026-01-${day}`,
    scheduled: true,
    target: 40,
    upper: null,
  }));
  const assignment: ExecutionAssignment = {
    key: 'plan-a/assignment-a/v1',
    documentId: 'plan-a',
    version: 1,
    cycle: '2026',
    departmentId: 'dept-a',
    goalKey: 'plan-a/goal-a/v1',
    goalTitle: 'Reduce production waste',
    scope: 'DEPARTMENT',
    current: true,
    effectiveDate: '2026-01-01',
    assignment: {
      id: 'assignment-a',
      code: 'KPI-WASTE',
      createdAt: '',
      createdBy: '',
      updatedAt: '',
      updatedBy: '',
      goalId: 'goal-a',
      definitionId: 'waste-rate',
      ownerId: actor.employeeId,
      providerId: actor.employeeId,
      verifierId: 'verifier-a',
      baseline: 60,
      baselineReason: '',
      startDate: '2026-01-01',
      endDate: '2026-01-03',
      source: 'Production ledger',
      updateFrequency: 'DAILY',
      reviewFrequency: 'MONTHLY',
      targetMode: 'SAME',
      target: 40,
      upper: null,
      targets: [],
    },
    definition: {
      id: 'waste-rate',
      code: 'WASTE',
      kraId: 'cost',
      name: 'Waste cost per accepted unit',
      meaning: 'Waste cost divided by accepted units',
      unit: 'KES/unit',
      direction: 'LOWER',
      formula: 'RATIO',
      inputA: 'Waste cost',
      inputB: 'Accepted units',
      aggregation: 'RATIO',
      source: 'CUSTOM',
    },
    periods,
    entryPeriodIds: periods.map((p) => p.id),
    canEnter: true,
    canVerify: false,
  };
  f.view.assignments = [assignment];
  f.view.results = [
    { inputA: 6000, inputB: 100 },
    { inputA: 4500, inputB: 150 },
  ].map(
    ({ inputA, inputB }, index): ExecutionResult => ({
      id: `result-${index + 1}`,
      assignmentKey: assignment.key,
      periodId: periods[index].id,
      periodStart: periods[index].start,
      periodEnd: periods[index].end,
      inputA,
      inputB,
      actual: inputA / inputB,
      note: 'Private source note',
      evidence: 'Private evidence',
      status: 'VERIFIED',
      updatedAt: '2026-02-01T08:00:00.000Z',
      updatedBy: actor.employeeId,
      submittedAt: '2026-02-01T07:00:00.000Z',
      verificationNote: 'Private verification note',
      official: {
        actual: inputA / inputB,
        inputA,
        inputB,
        verifiedAt: '2026-02-01T08:00:00.000Z',
        verifiedBy: 'verifier-a',
      },
      history: [
        {
          at: '2026-02-01T08:00:00.000Z',
          by: 'verifier-a',
          name: 'Verifier A',
          event: 'VERIFIED',
          detail: 'Initial observation verified',
        },
      ],
    }),
  );
  const filters = {
    cycle: '2026',
    startDate: '2026-01-01',
    endDate: '2026-01-03',
  };
  return { ...f, assignment, filters };
}

describe('Area 07 read-only report service', () => {
  test('passes the real caller and date/department bounds to every Area 06 provider', async () => {
    const { service, development, view } = setup();
    view.actor = { ...view.actor, role: 'HOD' };
    view.canViewDepartment = true;
    const filters = {
      scope: 'DEPARTMENT' as const,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    };
    const report = await service.getReport(user, filters);
    for (const read of Object.values(development))
      expect(read).toHaveBeenCalledWith(user, {
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
        departmentId: 'dept-a',
      });
    expect(report.development).toMatchObject({
      reviews: [],
      coaching: [],
      effectiveness: [],
      summary: { approvedReviews: 0 },
    });
  });

  test('rejects scope widening before querying Area 06 and propagates provider failures', async () => {
    const { service, development } = setup();
    await expect(
      service.getReport(user, { scope: 'ORGANIZATION' }),
    ).rejects.toThrow();
    for (const read of Object.values(development))
      expect(read).not.toHaveBeenCalled();
    development.listApprovedReviews.mockRejectedValue(
      new Error('Review permissions unavailable'),
    );
    await expect(service.exportCsv(user)).rejects.toThrow(
      'Review permissions unavailable',
    );
  });
  test('refetches a verified correction once in reports and CSV while keeping pending values unofficial', async () => {
    const { service, view, execution, filters } = correctionFixture();
    const initial = await service.getReport(user, filters);
    expect(initial.kpis[0]).toMatchObject({
      officialActual: 42,
      comparableTarget: 40,
      coverage: { verified: 2, scheduled: 3, missing: 1, partial: true },
    });

    const correction = view.results[0];
    Object.assign(correction, {
      inputA: 4000,
      actual: 40,
      status: 'SUBMITTED',
      updatedAt: '2026-02-02T09:00:00.000Z',
    });
    view.revision += 1;
    const pending = await service.getReport(user, filters);
    expect(pending.kpis[0].officialActual).toBe(42);
    expect(pending.kpis[0].periods[0]).toMatchObject({
      officialActual: 60,
      provisionalActual: 40,
      correctionPending: true,
      sourceResultId: 'result-1',
    });

    correction.status = 'VERIFIED';
    correction.official = {
      actual: 40,
      inputA: 4000,
      inputB: 100,
      verifiedAt: '2026-02-03T10:00:00.000Z',
      verifiedBy: 'verifier-a',
    };
    correction.history.push({
      at: '2026-02-03T10:00:00.000Z',
      by: 'verifier-a',
      name: 'Verifier A',
      event: 'VERIFIED_CORRECTION',
      detail: 'Corrected waste-cost input verified',
    });
    view.revision += 1;
    const sourceBeforeRead = structuredClone(view);
    const verified = await service.getReport(user, filters);
    expect(verified.kpis[0]).toMatchObject({
      officialActual: 34,
      comparableTarget: 40,
      gap: -6,
      coverage: { verified: 2, scheduled: 3, missing: 1, partial: true },
    });
    expect(verified.kpis[0].periods).toHaveLength(3);
    expect(verified.kpis[0].periods[0]).toMatchObject({
      status: 'VERIFIED',
      officialActual: 40,
      provisionalActual: null,
      correctionPending: false,
      sourceResultId: 'result-1',
      verifiedAt: '2026-02-03T10:00:00.000Z',
    });
    const csv = await service.exportCsv(user, filters);
    expect(csv).toContain('"34","40"');
    expect(csv).not.toContain('"42","40"');
    expect(csv).toContain('2026-02-03T10:00:00.000Z');
    expect(csv).toContain('result-1');
    expect(csv).not.toContain('Private');
    expect(view).toEqual(sourceBeforeRead);
    expect(view.results[0].history).toHaveLength(2);
    expect(execution.getWorkspace).toHaveBeenCalledTimes(4);
  });

  test('a filtered correction report exports the same selected period and excludes other assignments', async () => {
    const { service, view, assignment } = correctionFixture();
    view.assignments.push({
      ...structuredClone(assignment),
      key: 'another-plan/restricted/v1',
      documentId: 'another-plan',
      goalKey: 'another-plan/restricted-goal/v1',
      goalTitle: 'Restricted goal',
      assignment: {
        ...assignment.assignment,
        id: 'restricted',
        code: 'RESTRICTED',
        ownerId: 'another-person',
        providerId: 'another-person',
      },
    });
    const filters = { startDate: '2026-01-02', endDate: '2026-01-02' };
    const report = await service.getReport(user, filters);
    expect(report.kpis).toHaveLength(1);
    expect(report.kpis[0]).toMatchObject({
      officialActual: 30,
      comparableTarget: 40,
      coverage: { verified: 1, scheduled: 1, partial: false },
    });
    expect(report.kpis[0].periods).toHaveLength(1);
    const csv = await service.exportCsv(user, filters);
    expect(csv).toContain('"30","40"');
    expect(csv).toContain('result-2');
    expect(csv).not.toContain('result-1');
    expect(csv).not.toContain('RESTRICTED');
  });

  test('passes the same authenticated tenant/user to both authorised source services', async () => {
    const { service, execution, planning, monitoring } = setup();
    const report = await service.getReport(user, { cycle: '2026' });
    expect(execution.getWorkspace).toHaveBeenCalledWith(user);
    expect(planning.getWorkspace).toHaveBeenCalledWith(user);
    expect(monitoring.getIntelligenceData).toHaveBeenCalledWith(user);
    expect(report.monitoring).toEqual({ checks: [], alerts: [] });
    expect(report.filters).toEqual({ cycle: '2026', scope: 'MY' });
    const other = { ...user, organizationId: 'tenant-b', userId: 'user-b' };
    await service.getReport(other);
    expect(execution.getWorkspace).toHaveBeenLastCalledWith(other);
    expect(planning.getWorkspace).toHaveBeenLastCalledWith(other);
    expect(monitoring.getIntelligenceData).toHaveBeenLastCalledWith(other);
    expect(Object.keys(execution)).toEqual(['getWorkspace']);
    expect(Object.keys(planning)).toEqual(['getWorkspace']);
  });

  test('retries a concurrent approval once and refuses mixed planning revisions', async () => {
    const { service, plan, planning } = setup();
    planning.getWorkspace
      .mockResolvedValueOnce({ ...plan, revision: 2 })
      .mockResolvedValueOnce(plan);
    expect((await service.getReport(user)).revisions.planning).toBe(3);
    expect(planning.getWorkspace).toHaveBeenCalledTimes(2);
    planning.getWorkspace.mockResolvedValue({ ...plan, revision: 9 });
    await expect(service.getReport(user)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  test('exports through the same filtered report rather than retrieving a second source dataset', async () => {
    const { service, execution, planning } = setup();
    const filters = { startDate: '2026-01-01', endDate: '2026-12-31' };
    const spy = jest.spyOn(service, 'getReport');
    const csv = await service.exportCsv(user, filters);
    expect(spy).toHaveBeenCalledWith(user, filters);
    expect(csv).toContain('"Filter: startDate","2026-01-01"');
    expect(execution.getWorkspace).toHaveBeenCalledTimes(1);
    expect(planning.getWorkspace).toHaveBeenCalledTimes(1);
  });

  test('propagates source permission and tenant failures instead of exporting partial or broad data', async () => {
    const { service, execution } = setup();
    execution.getWorkspace.mockRejectedValue(
      new Error('Tenant not authorised'),
    );
    await expect(service.exportCsv(user)).rejects.toThrow(
      'Tenant not authorised',
    );
  });

  test('rejects widened scopes before calling monitoring and does not hide monitoring source failures', async () => {
    const { service, monitoring } = setup();
    await expect(
      service.getReport(user, { scope: 'ORGANIZATION' }),
    ).rejects.toThrow();
    expect(monitoring.getIntelligenceData).not.toHaveBeenCalled();
    monitoring.getIntelligenceData.mockRejectedValue(
      new Error('Monitoring unavailable'),
    );
    await expect(service.getReport(user)).rejects.toThrow(
      'Monitoring unavailable',
    );
  });
});
