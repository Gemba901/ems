import { ConflictException, Injectable } from '@nestjs/common';
import type { AccessTokenPayload } from '../../auth/access-token-payload';
import { ExecutionService } from '../execution/execution.service';
import { PerformancePlanningService } from '../performance-planning/performance-planning.service';
import { MonitoringControlService } from '../monitoring-control/monitoring-control.service';
import { ReviewsDevelopmentService } from '../reviews-development/reviews-development.service';
import { attachDevelopment } from './intelligence.development';
import type { IntelligenceSelection } from './intelligence.selection';
import { projectIntelligence } from './intelligence.projection';
import { attachMonitoring } from './intelligence.monitoring';
import { intelligenceCsv } from './intelligence.csv';
import type {
  IntelligenceFilters,
  IntelligenceView,
} from './intelligence.types';

@Injectable()
export class PerformanceIntelligenceService {
  constructor(
    private readonly execution: ExecutionService,
    private readonly planning: PerformancePlanningService,
    private readonly monitoring: MonitoringControlService,
    private readonly development: ReviewsDevelopmentService,
  ) {}

  async getReport(
    user: AccessTokenPayload,
    filters: IntelligenceFilters = {},
  ): Promise<IntelligenceView> {
    // Each source applies its own tenant and actor permissions. An approval can
    // happen between reads; never combine different planning revisions.
    for (let attempt = 0; attempt < 2; attempt++) {
      const [execution, planning] = await Promise.all([
        this.execution.getWorkspace(user),
        this.planning.getWorkspace(user),
      ]);
      if (execution.planningRevision !== planning.revision) continue;
      const selection: IntelligenceSelection = {
        goals: [],
        assignments: [],
        actions: [],
      };
      const report = projectIntelligence(
        execution,
        planning,
        filters,
        new Date().toISOString(),
        selection,
      );
      // Validate scope before accessing monitoring, and intersect its separate
      // permission-filtered response with this report's exact versions/periods.
      const readFilter = {
        periodStart: report.filters.startDate,
        periodEnd: report.filters.endDate,
        departmentId:
          report.filters.departmentId ||
          (report.filters.scope === 'DEPARTMENT'
            ? execution.actor.departmentId || undefined
            : undefined),
      };
      // Providers retain their own permission checks; never impersonate an admin.
      const [monitoring, reviews, coaching, effectiveness] = await Promise.all([
        this.monitoring.getIntelligenceData(user),
        this.development.listApprovedReviews(user, readFilter),
        this.development.listCoachingMetadata(user, readFilter),
        this.development.listEffectiveness(user, readFilter),
      ]);
      return attachDevelopment(
        attachMonitoring(report, monitoring, execution),
        { reviews, coaching, effectiveness },
        execution,
        selection,
      );
    }
    throw new ConflictException(
      'Planning records changed while the report was loading. Refresh to view the latest approved version.',
    );
  }

  async exportCsv(
    user: AccessTokenPayload,
    filters: IntelligenceFilters = {},
  ): Promise<string> {
    return intelligenceCsv(await this.getReport(user, filters));
  }
}
