import type { ExecutionView } from '../execution/execution.types';
import type { MonitoringIntelligenceData } from '../monitoring-control/monitoring-intelligence.types';
import type {
  IntelligenceMonitoring,
  IntelligenceView,
} from './intelligence.types';

const date = (value: Date | string) => new Date(value).toISOString();
const identity = (
  document: string,
  assignment: string | null,
  version: number,
) => JSON.stringify([document, assignment, version]);

/**
 * Area 05 supplies its own authorised assessment/alert read model. Do not apply
 * a current plan's assessment to old versions, other scopes, or excluded periods.
 * An intervening result correction must not mix two different official values.
 */
export function attachMonitoring(
  report: IntelligenceView,
  source: MonitoringIntelligenceData,
  execution: Pick<ExecutionView, 'actions'>,
): IntelligenceView {
  const monitoring: IntelligenceMonitoring = { checks: [], alerts: [] };
  const measures = new Map(
    report.kpis
      .filter((m) => m.current)
      .map((m) => [identity(m.documentId, m.assignmentId, m.version), m]),
  );
  const matched = source.assignments.flatMap((assignment) => {
    const measure = measures.get(
      identity(
        assignment.documentId,
        assignment.assignmentId,
        assignment.planVersion,
      ),
    );
    if (!measure) return [];
    for (const period of assignment.periods) {
      const selected = measure.periods.find(
        (p) =>
          p.id === period.periodId &&
          p.start === period.start &&
          p.end === period.end,
      );
      if (
        !selected ||
        !selected.scheduled ||
        !selected.verifiedAt ||
        period.actual === null ||
        !period.verifiedAt ||
        !period.assessment ||
        period.dataStatus !== 'VERIFIED' ||
        selected.officialActual !== period.actual ||
        selected.target !== period.target ||
        selected.upper !== period.upper ||
        selected.inputA !== period.inputA ||
        selected.inputB !== period.inputB ||
        date(selected.verifiedAt) !== date(period.verifiedAt)
      )
        continue;
      monitoring.checks.push({
        measureKey: measure.key,
        assignmentId: assignment.assignmentId,
        documentId: assignment.documentId,
        version: assignment.planVersion,
        name: measure.name,
        periodId: period.periodId,
        periodLabel: selected.label,
        actual: period.actual,
        target: period.target,
        upper: period.upper,
        status: period.assessment.status,
        gap: period.assessment.gap,
        correctionPending: selected.correctionPending,
        verifiedAt: date(period.verifiedAt),
        sourceHref: `/leadership-excellence/monitoring-control/performance-gaps?assignmentId=${encodeURIComponent(assignment.assignmentId)}`,
      });
    }
    return [{ measure, assignment }];
  });

  const selectedActions = new Map(report.actions.map((a) => [a.key, a]));
  for (const alert of source.alerts) {
    if (alert.closedAt || alert.status === 'CLOSED') continue;
    let detail = '';
    let title = '';
    if (alert.kind === 'OVERDUE_ACTION' && alert.actionId) {
      const row = execution.actions.find(
        (a) =>
          a.action.id === alert.actionId &&
          a.action.ownerId === alert.ownerId &&
          a.departmentId === (alert.departmentId || '') &&
          selectedActions.get(a.key)?.overdue,
      );
      if (!row) continue;
      title = `Action overdue: ${row.action.title}`;
      detail = `Due ${row.action.dueDate}.`;
    } else {
      const selected = matched.find(
        ({ assignment }) =>
          assignment.assignmentId === alert.assignmentId &&
          assignment.departmentId === (alert.departmentId || '') &&
          assignment.ownerId === alert.ownerId,
      );
      if (!selected) continue;
      const { measure, assignment } = selected;
      if (alert.kind === 'MISSING_RESULT') {
        const missing = measure.periods.filter(
          (p) =>
            p.scheduled &&
            p.due &&
            p.officialActual === null &&
            ['MISSING', 'DRAFT', 'RETURNED'].includes(p.status) &&
            assignment.periods.some(
              (a) =>
                a.periodId === p.id &&
                a.start === p.start &&
                a.end === p.end &&
                a.dataStatus === 'NOT_REPORTED',
            ),
        );
        if (!missing.length) continue;
        title = `${measure.code}: result not reported`;
        detail = `${missing.length} selected period(s) past the deadline: ${missing.map((p) => p.label).join(', ')}.`;
      } else if (alert.kind === 'VERIFIED_GAP') {
        const latest = assignment.latestVerified;
        const check = monitoring.checks.find(
          (c) =>
            c.measureKey === measure.key &&
            c.periodId === latest?.periodId &&
            ['NEEDS_ATTENTION', 'BELOW_TARGET'].includes(c.status),
        );
        if (!check) continue;
        title = `${measure.code}: ${check.status === 'BELOW_TARGET' ? 'below target' : 'needs attention'}`;
        detail = `${check.periodLabel}: verified ${check.actual} ${measure.unit}; target ${check.target}${check.upper === null ? '' : ` to ${check.upper}`}.`;
      } else continue;
    }
    monitoring.alerts.push({
      id: alert.id,
      kind: alert.kind,
      status: alert.status,
      title,
      detail,
      openedAt: date(alert.openedAt),
      updatedAt: date(alert.updatedAt),
      sourceHref: '/leadership-excellence/monitoring-control/alerts',
    });
  }

  return {
    ...report,
    monitoring,
    notes: [
      ...report.notes,
      'Monitoring checks use Area 05 assessments for the selected approved KPI versions and verified periods. Warning tolerances can distinguish needs attention from below target.',
      'Alerts show saved active Area 05 monitoring issues that still match these filters. Opening this report does not create or change alerts.',
    ],
  };
}
