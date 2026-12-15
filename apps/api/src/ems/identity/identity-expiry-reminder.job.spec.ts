import { Prisma } from 'db';
import { ChannelDispatcherService } from '../../notifications/channels/channel-dispatcher.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ScheduledJobsService } from '../../operations/scheduled-jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  EmsIdentityExpiryReminderJob,
  IDENTITY_EXPIRY_NOTICE_PREFIX,
} from './identity-expiry-reminder.job';

function fixture(scheduled: boolean) {
  const statements: Prisma.Sql[] = [];
  const tx = {
    $executeRaw: jest.fn(
      (parts: TemplateStringsArray, ...values: unknown[]) => {
        statements.push(Prisma.sql(parts, ...values));
        return Promise.resolve(1);
      },
    ),
  };
  const db = {
    organization: {
      findFirst: jest.fn().mockResolvedValue({ timeZone: 'UTC' }),
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'org-one', timeZone: 'Asia/Kolkata' }]),
    },
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) =>
      work(tx),
    ),
    notification: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };
  const run = jest.fn(
    (_key: string, _window: string, work: () => Promise<void>) =>
      scheduled ? work() : Promise.resolve(),
  );
  const job = new EmsIdentityExpiryReminderJob(
    db as unknown as PrismaService,
    { run } as unknown as ScheduledJobsService,
  );
  const dispatch = jest.fn();
  const inbox = new NotificationsService(
    db as unknown as PrismaService,
    { dispatch } as unknown as ChannelDispatcherService,
    job,
  );
  return { job, run, statements, db, inbox, dispatch };
}

describe('EMS identity expiry reminder delivery', () => {
  it('uses the hourly lease and each company’s local day', async () => {
    const f = fixture(true);
    await f.job.run(new Date('2026-12-31T20:00:00Z'));
    expect(f.run).toHaveBeenCalledWith(
      'ems-identity-expiry',
      '2026-12-31T20',
      expect.any(Function),
    );
    expect(f.db.organization.findMany).toHaveBeenCalledWith({
      where: {
        status: 'ACTIVE',
        OR: [{ isAdminOrg: true }, { modules: { has: 'EMS' } }],
      },
      select: { id: true, timeZone: true },
    });
    expect(f.statements.at(-1)?.values).toContain('2027-01-01');
  });

  it('catches up only the current HR recipient with the scheduler off, including simultaneous bell polls', async () => {
    const f = fixture(false);
    await f.job.run();
    expect(f.db.organization.findMany).not.toHaveBeenCalled();
    await Promise.all([
      f.inbox.getNotificationsForEmployee('hr-a', 1, 20, 'org-a'),
      f.inbox.getUnreadCount('hr-a', 'org-a'),
    ]);
    expect(f.db.organization.findFirst).toHaveBeenCalledTimes(1);
    const insert = f.statements.at(-1)!;
    expect(insert.text).toContain('ON CONFLICT (id) DO NOTHING');
    expect(insert.values).toEqual(expect.arrayContaining(['hr-a', 'org-a']));
    await f.inbox.getNotificationsForEmployee('hr-b', 1, 20, 'org-a');
    expect(f.db.organization.findFirst).toHaveBeenCalledTimes(2);
    expect(f.statements.at(-1)!.values).toContain('hr-b');
    expect(f.dispatch).not.toHaveBeenCalled();
  });

  it('excludes HR reminders from a non-HR or former HR inbox and unread count', async () => {
    const f = fixture(false);
    await f.inbox.getNotificationsForEmployee('former-hr');
    await f.inbox.getUnreadCount('former-hr');
    expect(f.db.organization.findFirst).not.toHaveBeenCalled();
    const where = {
      employeeId: 'former-hr',
      NOT: { id: { startsWith: IDENTITY_EXPIRY_NOTICE_PREFIX } },
    };
    expect(f.db.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(f.db.notification.count).toHaveBeenCalledWith({
      where: { ...where, isRead: false },
    });
  });

  it('preserves the ordinary inbox if the workspace has no EMS access', async () => {
    const f = fixture(true);
    f.db.organization.findFirst.mockResolvedValue(null);
    await f.inbox.getNotificationsForEmployee('hr', 1, 20, 'disabled-org');
    expect(f.statements).toEqual([]);
    expect(f.db.notification.findMany).toHaveBeenCalledTimes(1);
  });
});
