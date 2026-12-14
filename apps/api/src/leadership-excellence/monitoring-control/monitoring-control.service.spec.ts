import type { ExecutionProvider, OfficialValue } from '../common/contracts';
import type { AccessTokenPayload } from 'src/auth/access-token-payload';
import { Role } from 'src/common/enum/role.enum';
import { AlertsService } from './alerts/alerts.service';
import { PerformanceService } from './performance/performance.service';
import type { MonitoringIntelligenceAssignment } from './monitoring-intelligence.types';
import { MonitoringControlService } from './monitoring-control.service';

describe('MonitoringControlService (provider for Areas 06 / 07)', () => {
  it('passes on Area 04 official values for one KPI, oldest first', async () => {
    const target = {
      periodId: 'p-sep',
      start: '2026-09-01',
      end: '2026-09-30',
      scheduled: true,
      dueAt: '',
      value: 108,
    };
    const row = (
      periodId: string,
      start: string,
      end: string,
      actual: number,
    ) =>
      ({
        submissionId: `r-${periodId}`,
        assignmentId: 'kpi-1',
        periodId,
        periodStart: start,
        periodEnd: end,
        actual,
        inputA: null,
        inputB: null,
        evidence: 'report',
        target: { ...target, periodId, start, end },
        verifiedById: 'emp-verifier',
        verifiedAt: new Date('2026-10-03T10:00:00.000Z'),
        revision: 2,
      }) satisfies OfficialValue;
    const listOfficial = jest.fn(async () => [
      row('p-sep', '2026-09-01', '2026-09-30', 110.5),
      row('p-aug', '2026-08-01', '2026-08-31', 100),
    ]);
    const service = new MonitoringControlService(
      { listOfficial } as unknown as ExecutionProvider,
      {} as PerformanceService,
      {} as AlertsService,
    );

    const rows = await service.getOfficialResults('org-1', 'kpi-1');
    expect(listOfficial).toHaveBeenCalledWith('org-1', ['kpi-1']);
    expect(rows.map((r) => r.periodId)).toEqual(['p-aug', 'p-sep']);
    expect(rows[1]).toEqual({
      assignmentId: 'kpi-1',
      periodId: 'p-sep',
      periodStart: '2026-09-01',
      periodEnd: '2026-09-30',
      actual: 110.5,
      target: { ...target },
      verifiedById: 'emp-verifier',
      verifiedAt: new Date('2026-10-03T10:00:00.000Z'),
      revision: 2,
    });
  });
  const user: AccessTokenPayload = {
    tokenType: 'ACCESS',
    userId: 'user-1',
    organizationId: 'org-1',
    roleId: 1,
    roleLevel: Role.HOD,
    email: null,
    isAdminOrg: false,
  };

  it('uses caller-scoped sources and exposes only safe active-alert fields', async () => {
    const assignments: MonitoringIntelligenceAssignment[] = [];
    const getIntelligenceAssignments = jest.fn(async () => assignments);
    const alert = {
      id: 'alert-1',
      organizationId: 'org-1',
      key: 'gap:kpi-1:p-1',
      kind: 'VERIFIED_GAP' as const,
      status: 'ACKNOWLEDGED' as const,
      title: 'Target not met',
      detail: 'Verified result is below target.',
      assignmentId: 'kpi-1',
      actionId: null,
      departmentId: 'dept-1',
      ownerId: 'emp-owner',
      openedAt: new Date('2026-10-03T10:00:00.000Z'),
      updatedAt: new Date('2026-10-04T10:00:00.000Z'),
      closedAt: null,
      comment: 'Internal acknowledgement',
      escalatedToId: 'emp-manager',
      linkedActionId: null,
      events: [{ note: 'Private follow-up discussion' }],
    };
    const listForIntelligence = jest.fn(async () => [alert]);
    const service = new MonitoringControlService(
      {} as ExecutionProvider,
      { getIntelligenceAssignments } as unknown as PerformanceService,
      { listForIntelligence } as unknown as AlertsService,
    );

    const data = await service.getIntelligenceData(user);
    expect(getIntelligenceAssignments).toHaveBeenCalledWith(user);
    expect(listForIntelligence).toHaveBeenCalledWith(user);
    expect(data.assignments).toBe(assignments);
    expect(data.alerts).toEqual([
      {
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
      },
    ]);
    expect(alert.comment).toBe('Internal acknowledgement');
    expect(data.alerts[0]).not.toHaveProperty('comment');
    expect(data.alerts[0]).not.toHaveProperty('events');
    expect(data.alerts[0]).not.toHaveProperty('organizationId');
  });

  it('propagates source failures instead of presenting unavailable data as empty', async () => {
    const service = new MonitoringControlService(
      {} as ExecutionProvider,
      {
        getIntelligenceAssignments: jest.fn(async () => []),
      } as unknown as PerformanceService,
      {
        listForIntelligence: jest.fn(async () => {
          throw new Error('Monitoring unavailable');
        }),
      } as unknown as AlertsService,
    );
    await expect(service.getIntelligenceData(user)).rejects.toThrow(
      'Monitoring unavailable',
    );
  });
});
