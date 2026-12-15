import { Inject, Injectable } from '@nestjs/common';
import type { AccessTokenPayload } from 'src/auth/access-token-payload';
import type {
  ExecutionProvider,
  MonitoringProvider,
  OfficialResult,
} from '../common/contracts';
import { MONITORING_EXECUTION_SOURCE } from './monitoring-control.sources';
import { AlertsService } from './alerts/alerts.service';
import { PerformanceService } from './performance/performance.service';
import type { MonitoringIntelligenceData } from './monitoring-intelligence.types';

/**
 * What Areas 06 and 07 inject. Only verified (official) results leave Area 05.
 * Area 04 stores the official values; this passes them on unchanged.
 */
@Injectable()
export class MonitoringControlService implements MonitoringProvider {
  constructor(
    @Inject(MONITORING_EXECUTION_SOURCE)
    private readonly execution: ExecutionProvider,
    private readonly performance: PerformanceService,
    private readonly alerts: AlertsService,
  ) {}

  /**
   * Supported Area 07 facade. Both sources enforce the caller's organisation and
   * employee/department scope. Alert listing reads the last Area 05 refresh;
   * notes and events remain in Area 05 rather than entering intelligence reports.
   */
  async getIntelligenceData(
    user: AccessTokenPayload,
  ): Promise<MonitoringIntelligenceData> {
    const [assignments, alerts] = await Promise.all([
      this.performance.getIntelligenceAssignments(user),
      this.alerts.listForIntelligence(user),
    ]);
    return {
      assignments,
      alerts: alerts.map((alert) => ({
        id: alert.id,
        kind: alert.kind,
        status: alert.status,
        title: alert.title,
        detail: alert.detail,
        assignmentId: alert.assignmentId,
        actionId: alert.actionId,
        departmentId: alert.departmentId,
        ownerId: alert.ownerId,
        openedAt: alert.openedAt,
        updatedAt: alert.updatedAt,
        closedAt: alert.closedAt,
      })),
    };
  }

  async getOfficialResults(
    organizationId: string,
    assignmentId: string,
  ): Promise<OfficialResult[]> {
    const rows = await this.execution.listOfficial(organizationId, [
      assignmentId,
    ]);
    return rows
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
      .map((r) => ({
        assignmentId: r.assignmentId,
        periodId: r.periodId,
        periodStart: r.periodStart,
        periodEnd: r.periodEnd,
        actual: r.actual,
        target: r.target,
        verifiedById: r.verifiedById,
        verifiedAt: r.verifiedAt,
        revision: r.revision,
      }));
  }
}
