import { TasksService } from './tasks.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { WorkAccessService } from '../work-access.service';
import { WorkNotificationsService } from '../work-notifications.service';
import type { AccessTokenPayload } from 'src/auth/access-token-payload';

// Exercise both the preflight check and the atomic update guard: only the latter
// protects two writers that loaded the same task version.
describe('task edit conflicts', () => {
  const user = {} as AccessTokenPayload;
  function setup(version: number, count: number, saved: object = {}) {
    const notifications = { taskAssigned: jest.fn() };
    const tx = {
      employee: {
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue({ firstName: 'Ada', lastName: 'Admin' }),
      },
      workTask: {
        updateMany: jest.fn().mockResolvedValue({ count }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'task',
          status: 'TODO',
          assignee: null,
          createdBy: null,
          _count: { comments: 0 },
          ...saved,
        }),
      },
      workTaskActivity: { create: jest.fn() },
    };
    const prisma = {
      workTask: {
        findFirst: jest
          .fn()
          .mockResolvedValue({
            id: 'task',
            projectId: 'project',
            version,
            title: 'Original',
            assigneeId: 'current',
            status: 'TODO',
            priority: 'MEDIUM',
          }),
      },
      $transaction: jest.fn((callback: (client: unknown) => unknown) =>
        callback(tx),
      ),
    };
    const access = {
      resolveActor: jest
        .fn()
        .mockResolvedValue({ employeeId: 'employee', organizationId: 'org' }),
      getProjectAccess: jest.fn().mockResolvedValue({ canManage: true }),
      assertProjectMember: jest.fn(),
    };
    return {
      service: new TasksService(
        prisma as unknown as PrismaService,
        access as unknown as WorkAccessService,
        notifications as unknown as WorkNotificationsService,
      ),
      notifications,
      prisma,
      tx,
    };
  }
  it('rejects an already stale draft without writing', async () => {
    const { service, prisma } = setup(2, 1);
    await expect(
      service.update(user, 'task', { expectedVersion: 1, title: 'Changed' }),
    ).rejects.toMatchObject({
      response: { code: 'VERSION_CONFLICT', statusCode: 409 },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('rejects a competing write without recording activity', async () => {
    const { service, tx } = setup(1, 0);
    await expect(
      service.update(user, 'task', { expectedVersion: 1, title: 'Changed' }),
    ).rejects.toMatchObject({
      response: { code: 'VERSION_CONFLICT', statusCode: 409 },
    });
    expect(tx.workTask.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'task', version: 1 } }),
    );
    expect(tx.workTaskActivity.create).not.toHaveBeenCalled();
  });

  it('alerts the new assignee once the change is saved', async () => {
    const { service, notifications } = setup(1, 1);
    await service.update(user, 'task', { expectedVersion: 1, assigneeId: 'new' });
    expect(notifications.taskAssigned).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['the assignee is unchanged', { assigneeId: 'current' }, {}],
    ['only other fields change', { title: 'Changed' }, {}],
    ['the task is already done', { assigneeId: 'new' }, { status: 'DONE' }],
  ])('does not alert when %s', async (_, change, saved) => {
    const { service, notifications } = setup(1, 1, saved);
    await service.update(user, 'task', { expectedVersion: 1, ...change });
    expect(notifications.taskAssigned).not.toHaveBeenCalled();
  });
  it('does not alert when the save loses to another writer', async () => {
    const { service, notifications } = setup(1, 0);
    await expect(
      service.update(user, 'task', { expectedVersion: 1, assigneeId: 'new' }),
    ).rejects.toMatchObject({ response: { code: 'VERSION_CONFLICT' } });
    expect(notifications.taskAssigned).not.toHaveBeenCalled();
  });
});
