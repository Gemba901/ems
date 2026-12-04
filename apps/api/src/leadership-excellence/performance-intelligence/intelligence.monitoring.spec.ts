import type { ExecutionAction } from '../execution/execution.types';
import type {
  MonitoringIntelligenceAlert,
  MonitoringIntelligenceAssignment,
  MonitoringIntelligenceData,
} from '../monitoring-control/monitoring-intelligence.types';
import type { PeriodRow } from '../monitoring-control/performance/performance-view';
import { intelligenceCsv } from './intelligence.csv';
import { attachMonitoring } from './intelligence.monitoring';
import type {
  IntelligenceMeasure,
  IntelligencePeriod,
  IntelligenceView,
} from './intelligence.types';

const verifiedAt = '2026-02-01T09:00:00.000Z';

function period(
  overrides: Partial<IntelligencePeriod> = {},
): IntelligencePeriod {
  return {
    id: 'jan',
    label: 'January',
    start: '2026-01-01',
    end: '2026-01-31',
    dueDate: '2026-02-02',
    due: true,
    scheduled: true,
    partial: false,
    submissionTime: null,
    submissionTimeZone: null,
    sourceResultId: 'result-one',
    officialResultId: 'result-one',
    status: 'VERIFIED',
    correctionPending: false,
    officialActual: 42,
    provisionalActual: null,
    inputA: 10500,
    inputB: 250,
    verifiedAt,
    target: 40,
    upper: null,
    gap: 2,
    favourability: 'UNFAVOURABLE',
    ...overrides,
  };
}

function sourcePeriod(overrides: Partial<PeriodRow> = {}): PeriodRow {
  return {
    periodId: 'jan',
    start: '2026-01-01',
    end: '2026-01-31',
    dueAt: '2026-02-02T23:59:59Z',
    dataStatus: 'VERIFIED',
    actual: 42,
    target: 40,
    upper: null,
    inputA: 10500,
    inputB: 250,
    evidence: null,
    revision: 1,
    verifiedAt: new Date(verifiedAt),
    correctionPending: false,
    assessment: { status: 'NEEDS_ATTENTION', gap: 2 },
    ...overrides,
  };
}

function fixture() {
  // Only fields consumed by the composer/exporter are needed for these pure
  // boundary tests; full workspace projection is tested in its own suite.
  const measure = {
    key: 'plan-one/kpi-one/v2',
    documentId: 'plan-one',
    assignmentId: 'kpi-one',
    version: 2,
    current: true,
    name: 'Waste cost per accepted unit',
    code: 'KPI-001',
    unit: 'KES/unit',
    coverage: {},
    periods: [period()],
  } as IntelligenceMeasure;
  const report = {
    generatedAt: verifiedAt,
    today: '2026-02-03',
    revisions: { planning: 5, execution: 7 },
    filters: { scope: 'MY' },
    access: { scopeLabel: 'My performance' },
    kpis: [measure],
    measuredResults: [],
    actions: [],
    support: [],
    notes: [],
  } as unknown as IntelligenceView;
  const assignment = {
    documentId: 'plan-one',
    assignmentId: 'kpi-one',
    planVersion: 2,
    departmentId: 'production',
    ownerId: 'operator',
    periods: [sourcePeriod()],
    latestVerified: sourcePeriod(),
  } as MonitoringIntelligenceAssignment;
  const source: MonitoringIntelligenceData = {
    assignments: [assignment],
    alerts: [],
  };
  const execution = { actions: [] as ExecutionAction[] };
  return { report, source, measure, assignment, execution };
}

function alert(
  overrides: Partial<MonitoringIntelligenceAlert> = {},
): MonitoringIntelligenceAlert {
  return {
    id: 'alert-one',
    kind: 'VERIFIED_GAP',
    status: 'OPEN',
    title: 'PRIVATE unfiltered title',
    detail: 'PRIVATE other-period evidence',
    assignmentId: 'kpi-one',
    actionId: null,
    departmentId: 'production',
    ownerId: 'operator',
    openedAt: new Date(verifiedAt),
    updatedAt: new Date(verifiedAt),
    closedAt: null,
    ...overrides,
  };
}

describe('Area 05 intelligence composition', () => {
  it('attaches the exact authorised current assignment/version without mutating either source', () => {
    const f = fixture(),
      before = structuredClone(f);
    const result = attachMonitoring(f.report, f.source, f.execution);
    expect(result.monitoring!.checks).toEqual([
      expect.objectContaining({
        measureKey: f.measure.key,
        assignmentId: 'kpi-one',
        documentId: 'plan-one',
        version: 2,
        name: f.measure.name,
        periodId: 'jan',
        periodLabel: 'January',
        actual: 42,
        target: 40,
        status: 'NEEDS_ATTENTION',
        gap: 2,
        verifiedAt,
      }),
    ]);
    expect(f).toEqual(before);
  });

  it.each([
    { documentId: 'another-plan' },
    { assignmentId: 'another-kpi' },
    { planVersion: 1 },
    { planVersion: 3 },
  ])('rejects a source identity mismatch %j', (mismatch) => {
    const f = fixture();
    Object.assign(f.assignment, mismatch);
    f.source.alerts.push(alert());
    expect(
      attachMonitoring(f.report, f.source, f.execution).monitoring,
    ).toEqual({ checks: [], alerts: [] });
  });

  it('does not apply current monitoring to historical versions or excluded measures', () => {
    const f = fixture();
    f.measure.current = false;
    expect(
      attachMonitoring(f.report, f.source, f.execution).monitoring!.checks,
    ).toEqual([]);
    f.report.kpis = [];
    expect(
      attachMonitoring(f.report, f.source, f.execution).monitoring!.checks,
    ).toEqual([]);
  });

  it.each([
    { periodId: 'feb' },
    { start: '2026-01-02' },
    { end: '2026-01-30' },
    { actual: 43 },
    { target: 41 },
    { upper: 50 },
    { inputA: 10750 },
    { inputB: 251 },
    { verifiedAt: new Date('2026-02-01T09:00:01Z') },
    { actual: null },
    { verifiedAt: null },
    { assessment: null },
    { dataStatus: 'PENDING_VERIFICATION' },
  ] as Partial<PeriodRow>[])(
    'drops excluded/stale/unverified period data %j',
    (mismatch) => {
      const f = fixture();
      Object.assign(f.assignment.periods[0], mismatch);
      f.source.alerts.push(alert());
      expect(
        attachMonitoring(f.report, f.source, f.execution).monitoring,
      ).toEqual({ checks: [], alerts: [] });
    },
  );

  it.each([
    { scheduled: false },
    { verifiedAt: null },
    { officialActual: null },
  ] as Partial<IntelligencePeriod>[])(
    'requires a scheduled official period in the selected report %j',
    (change) => {
      const f = fixture();
      Object.assign(f.measure.periods[0], change);
      expect(
        attachMonitoring(f.report, f.source, f.execution).monitoring!.checks,
      ).toEqual([]);
    },
  );

  it('retains verified zero during a pending correction and normalises equivalent timestamps', () => {
    const f = fixture();
    Object.assign(f.measure.periods[0], {
      officialActual: 0,
      inputA: 0,
      target: 0,
      status: 'SUBMITTED',
      provisionalActual: 9,
      correctionPending: true,
      verifiedAt: '2026-02-01T12:00:00+03:00',
    });
    Object.assign(f.assignment.periods[0], {
      actual: 0,
      inputA: 0,
      target: 0,
      correctionPending: true,
      assessment: { status: 'ON_TARGET', gap: 0 },
    });
    expect(
      attachMonitoring(f.report, f.source, f.execution).monitoring!.checks,
    ).toEqual([
      expect.objectContaining({
        actual: 0,
        target: 0,
        gap: 0,
        correctionPending: true,
        verifiedAt,
      }),
    ]);
  });

  it('only uses selected missing periods, regenerating alert text without unfiltered evidence', () => {
    const f = fixture();
    f.measure.periods = [
      period({
        status: 'MISSING',
        officialActual: null,
        verifiedAt: null,
      }),
    ];
    f.assignment.periods = [
      sourcePeriod({
        actual: null,
        verifiedAt: null,
        assessment: null,
        dataStatus: 'NOT_REPORTED',
      }),
      sourcePeriod({
        periodId: 'dec',
        start: '2025-12-01',
        end: '2025-12-31',
        dataStatus: 'NOT_REPORTED',
        actual: null,
      }),
    ];
    f.source.alerts = [
      alert({ kind: 'MISSING_RESULT' }),
      alert({ id: 'closed-status', kind: 'MISSING_RESULT', status: 'CLOSED' }),
      alert({
        id: 'closed-time',
        kind: 'MISSING_RESULT',
        closedAt: new Date(verifiedAt),
      }),
      alert({
        id: 'other-dept',
        kind: 'MISSING_RESULT',
        departmentId: 'finance',
      }),
      alert({ id: 'other-owner', kind: 'MISSING_RESULT', ownerId: 'other' }),
      alert({
        id: 'other-assignment',
        kind: 'MISSING_RESULT',
        assignmentId: 'other',
      }),
    ];
    const result = attachMonitoring(f.report, f.source, f.execution);
    expect(result.monitoring!.alerts).toEqual([
      expect.objectContaining({
        id: 'alert-one',
        title: 'KPI-001: result not reported',
        detail: '1 selected period(s) past the deadline: January.',
      }),
    ]);
    expect(JSON.stringify(result.monitoring)).not.toContain('PRIVATE');
  });

  it.each([
    { due: false },
    { scheduled: false },
    { status: 'SUBMITTED' },
    { officialActual: 0 },
  ] as Partial<IntelligencePeriod>[])(
    'does not label a non-missing selected period as missing %j',
    (change) => {
      const f = fixture();
      f.measure.periods = [
        period({ status: 'MISSING', officialActual: null, ...change }),
      ];
      f.assignment.periods = [sourcePeriod({ dataStatus: 'NOT_REPORTED' })];
      f.source.alerts = [alert({ kind: 'MISSING_RESULT' })];
      expect(
        attachMonitoring(f.report, f.source, f.execution).monitoring!.alerts,
      ).toEqual([]);
    },
  );

  it('keeps an active latest verified-gap alert only when that assessed period remains selected', () => {
    const f = fixture();
    f.source.alerts = [alert()];
    expect(
      attachMonitoring(f.report, f.source, f.execution).monitoring!.alerts,
    ).toEqual([
      expect.objectContaining({
        title: 'KPI-001: needs attention',
        detail: 'January: verified 42 KES/unit; target 40.',
      }),
    ]);
    f.assignment.latestVerified = sourcePeriod({ periodId: 'feb' });
    expect(
      attachMonitoring(f.report, f.source, f.execution).monitoring!.alerts,
    ).toEqual([]);
    f.assignment.latestVerified = f.assignment.periods[0];
    f.assignment.periods[0].assessment = { status: 'ON_TARGET', gap: 0 };
    expect(
      attachMonitoring(f.report, f.source, f.execution).monitoring!.alerts,
    ).toEqual([]);
  });

  it('maps raw action IDs through authorised execution rows and the filtered report action keys', () => {
    const f = fixture();
    f.execution.actions = [
      {
        key: 'plan-one/action-one/v2',
        departmentId: 'production',
        action: {
          id: 'action-one',
          ownerId: 'operator',
          title: 'Check machine setup',
          dueDate: '2026-01-31',
        },
      } as ExecutionAction,
    ];
    f.report.actions = [
      {
        key: 'plan-one/action-one/v2',
        overdue: true,
      } as IntelligenceView['actions'][number],
    ];
    f.source.alerts = [
      alert({
        kind: 'OVERDUE_ACTION',
        assignmentId: null,
        actionId: 'action-one',
      }),
    ];
    const attach = () =>
      attachMonitoring(f.report, f.source, f.execution).monitoring!.alerts;
    expect(attach()).toEqual([
      expect.objectContaining({
        title: 'Action overdue: Check machine setup',
        detail: 'Due 2026-01-31.',
      }),
    ]);
    f.source.alerts[0].ownerId = 'other';
    expect(attach()).toEqual([]);
    f.source.alerts[0].ownerId = 'operator';
    f.source.alerts[0].departmentId = 'finance';
    expect(attach()).toEqual([]);
    f.source.alerts[0].departmentId = 'production';
    f.report.actions[0].overdue = false;
    expect(attach()).toEqual([]);
    f.report.actions[0] = {
      key: 'plan-one/action-one/v1',
      overdue: true,
    } as IntelligenceView['actions'][number];
    expect(attach()).toEqual([]);
    f.report.actions = [];
    expect(attach()).toEqual([]);
  });

  it('exports only the composed monitoring rows and neutralises spreadsheet formulas', () => {
    const f = fixture();
    f.measure.name = '=HYPERLINK("https://example.invalid")';
    f.measure.code = '+KPI-001';
    f.source.alerts = [
      alert(),
      alert({ id: 'PRIVATE-excluded', ownerId: 'other' }),
    ];
    const csv = intelligenceCsv(
      attachMonitoring(f.report, f.source, f.execution),
    );
    expect(csv).toContain('"AREA_05_CHECK"');
    expect(csv).toContain('"AREA_05_ALERT"');
    expect(csv).toContain('"\'=HYPERLINK(""https://example.invalid"")"');
    expect(csv).toContain('"\'+KPI-001: needs attention"');
    expect(csv).not.toContain('PRIVATE');
  });
});
