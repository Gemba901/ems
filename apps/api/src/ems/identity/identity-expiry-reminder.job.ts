import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from 'db';
import { ScheduledJobsService } from '../../operations/scheduled-jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import { tenantTransaction } from '../../prisma/tenant-transaction';
import { profileCalendarToday } from '../employee-profile-dates';
import { ACTIVE_EMPLOYMENT_STATUSES } from '../employment-status';
import { activeEmsWorkspace, identityExpiryRows } from './identity-expiry-alerts';

export const IDENTITY_EXPIRY_NOTICE_PREFIX = 'ems-identity-expiry:';
const ALERTS_PAGE =
  '/ems/lifecycle/identity-statutory-licences?tab=expiry-alerts';
const CATCH_UP_INTERVAL_MS = 5 * 60_000;

@Injectable()
export class EmsIdentityExpiryReminderJob {
  private readonly logger = new Logger(EmsIdentityExpiryReminderJob.name);
  private readonly recent = new Map<string, Promise<void>>();

  constructor(
    private readonly db: PrismaService,
    private readonly jobs: ScheduledJobsService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, { timeZone: 'UTC' })
  async run(now = new Date()) {
    try {
      await this.jobs.run(
        'ems-identity-expiry',
        now.toISOString().slice(0, 13),
        async () => {
          const organizations = await this.db.organization.findMany({
            where: activeEmsWorkspace,
            select: { id: true, timeZone: true },
          });
          let failed = 0;
          for (const org of organizations) {
            try {
              await this.deliver(
                org.id,
                profileCalendarToday(org.timeZone, now),
              );
            } catch {
              failed++;
            }
          }
          if (failed)
            throw new Error('One or more expiry checks could not finish.');
        },
      );
    } catch {
      this.logger.error('Could not schedule EMS document expiry checks.');
    }
  }

  // Also catch up a single recipient when the bell opens, including on a developer
  // machine with business jobs off. Polls share work and never notify other staff.
  catchUp(organizationId: string, recipientId: string): Promise<void> {
    const key = JSON.stringify([organizationId, recipientId]);
    const existing = this.recent.get(key);
    if (existing) return existing;
    const work = this.catchUpRecipient(organizationId, recipientId).catch(
      () => {
        this.logger.warn(
          'Could not refresh EMS expiry reminders for the notification inbox.',
        );
      },
    );
    this.recent.set(key, work);
    const expiry = setTimeout(
      () => this.recent.delete(key),
      CATCH_UP_INTERVAL_MS,
    );
    expiry.unref();
    return work;
  }

  private async catchUpRecipient(organizationId: string, recipientId: string) {
    const org = await this.db.organization.findFirst({
      where: { ...activeEmsWorkspace, id: organizationId },
      select: { timeZone: true },
    });
    if (org)
      await this.deliver(
        organizationId,
        profileCalendarToday(org.timeZone),
        recipientId,
      );
  }

  private deliver(organizationId: string, today: string, recipientId?: string) {
    // A reminder and its deduplication key are the same notification row. This
    // avoids duplicate sends across retries, concurrent bell reads and workers.
    return tenantTransaction(
      this.db,
      organizationId,
      (tx) => tx.$executeRaw`
      WITH hr AS (
        SELECT e.id FROM "Employee" e
        JOIN "UserOrganization" membership ON membership."userId" = e."userId"
          AND membership."organizationId" = e."organizationId"
        JOIN "Role" role ON role.id = membership."roleId" AND role.name = 'HR'
        JOIN "Organization" org ON org.id = e."organizationId"
        WHERE e."organizationId" = ${organizationId}
          AND e."employmentStatus"::text IN (${Prisma.join(ACTIVE_EMPLOYMENT_STATUSES)})
          AND org.status = 'ACTIVE' AND (org."isAdminOrg" OR 'EMS' = ANY(org.modules))
          ${recipientId === undefined ? Prisma.empty : Prisma.sql`AND e.id = ${recipientId}`}
      ), warnings AS (${identityExpiryRows(organizationId, today)})
      INSERT INTO "Notification" (id, "employeeId", type, module, title, message, "actionUrl")
      SELECT ${IDENTITY_EXPIRY_NOTICE_PREFIX}::text || encode(sha256(convert_to(jsonb_build_array(
               ${organizationId}::text, hr.id, w."employeeId", w."documentType", w."expiryDate", w."daysRemaining" < 0
             )::text, 'UTF8')), 'hex'),
             hr.id,
             (CASE WHEN w."daysRemaining" < 0 THEN 'ALERT' ELSE 'REMINDER' END)::"NotificationType",
             'EMS',
             CASE WHEN w."daysRemaining" < 0 THEN 'Document renewal overdue' ELSE 'Upcoming document renewal' END,
             'Open expiry alerts to review the current renewal details.', ${ALERTS_PAGE}
      FROM hr CROSS JOIN warnings w
      ON CONFLICT (id) DO NOTHING
    `,
    );
  }
}
