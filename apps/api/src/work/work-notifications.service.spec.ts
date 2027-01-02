import { Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Role } from 'src/common/enum/role.enum';
import { WorkNotificationsService } from './work-notifications.service';

const actor = { employeeId: 'ada', organizationId: 'org', role: Role.ADMIN, timeZone: 'Africa/Nairobi' };
const task = {
    id: 'task',
    title: 'Fix the press',
    dueDate: new Date('2026-10-09T00:00:00Z'),
    project: { id: 'project', name: 'Line 2' },
    assignee: { id: 'mary' },
};

function setup() {
    const db = {
        employee: { findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'ada', firstName: 'Ada', lastName: 'Admin' }) },
        workProject: { findUniqueOrThrow: jest.fn().mockResolvedValue({ name: 'Line 2' }) },
        notification: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    return { db, service: new WorkNotificationsService(db as unknown as PrismaService) };
}

describe('workspace notifications', () => {
    afterEach(() => jest.restoreAllMocks());

    it('alerts everyone added to a project except the person who added them', async () => {
        const { db, service } = setup();
        await service.addedToProject(actor, 'project', ['ada', 'mary', 'otto']);
        const { data } = db.notification.createMany.mock.calls[0][0];
        expect(data.map((n: { employeeId: string }) => n.employeeId)).toEqual(['mary', 'otto']);
        expect(data[0]).toMatchObject({ module: 'WORK', message: 'Ada Admin added you to "Line 2".', actionUrl: '/work/projects/project' });
    });

    it('alerts the assignee with a link that opens the task', async () => {
        const { db, service } = setup();
        await service.taskAssigned(actor, task);
        expect(db.notification.createMany.mock.calls[0][0].data).toEqual([
            expect.objectContaining({
                employeeId: 'mary',
                type: 'ACTION_REQUIRED',
                message: 'Ada Admin assigned you "Fix the press" in "Line 2". It is due on 9 Oct 2026.',
                actionUrl: '/work/projects/project?task=task',
            }),
        ]);
    });

    it('stays quiet when nobody else is affected', async () => {
        const { db, service } = setup();
        await service.addedToProject(actor, 'project', ['ada']);
        await service.taskAssigned(actor, { ...task, assignee: { id: 'ada' } });
        await service.taskAssigned(actor, { ...task, assignee: null });
        expect(db.notification.createMany).not.toHaveBeenCalled();
    });

    it('never fails the change it reports', async () => {
        const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
        const { db, service } = setup();
        db.notification.createMany.mockRejectedValue(new Error('storage unavailable'));
        await expect(service.taskAssigned(actor, task)).resolves.toBeUndefined();
        expect(log).toHaveBeenCalled();
    });
});
