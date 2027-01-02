import type { AccessTokenPayload } from 'src/auth/access-token-payload';
import { Role } from 'src/common/enum/role.enum';
import { PrismaService } from 'src/prisma/prisma.service';
import { WorkAccessService } from '../work-access.service';
import { DEFAULT_SCHEDULE, WorkCalendar, WorkScheduleService } from '../work-schedule';
import { AnalyticsService } from './analytics.service';

const user = {} as AccessTokenPayload;

// The caller is "me" in department "mine"; Mary's department varies.
function setup(role: Role, { maryDepartment = 'other', reportsToMe = false, tasks = [] as unknown[] } = {}) {
    const db = {
        employee: {
            findUnique: jest.fn().mockResolvedValue({ departmentId: 'mine' }),
            findFirst: jest.fn().mockResolvedValue({ id: 'mary', firstName: 'Mary', lastName: 'Member', dateJoined: null, departmentId: maryDepartment }),
            findMany: jest.fn().mockResolvedValue([]),
        },
        attendanceRecord: { findMany: jest.fn().mockResolvedValue([]) },
        leaveRequest: { findMany: jest.fn().mockResolvedValue([]) },
        workTask: { findMany: jest.fn(({ where }) => Promise.resolve(where.OR ? tasks : [])), count: jest.fn().mockResolvedValue(0) },
        workSprint: { findMany: jest.fn().mockResolvedValue([]) },
        workProject: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const access = {
        resolveActor: jest.fn().mockResolvedValue({ employeeId: 'me', organizationId: 'org', role, timeZone: 'Africa/Nairobi' }),
        canManageAttendance: () => role === Role.HR,
        isReportingManagerOf: jest.fn().mockResolvedValue(reportsToMe),
    };
    const schedules = { calendar: jest.fn().mockResolvedValue(new WorkCalendar(DEFAULT_SCHEDULE, new Map())) };
    const service = new AnalyticsService(
        db as unknown as PrismaService,
        access as unknown as WorkAccessService,
        schedules as unknown as WorkScheduleService,
    );
    const openMary = () => service.get(user, { scope: 'personal', employeeId: 'mary', from: '2026-10-01', to: '2026-10-09' });
    return { service, db, openMary };
}

describe('personal analytics access', () => {
    it.each([
        ['an attendance manager', Role.HR, {}],
        ['the head of their department', Role.HOD, { maryDepartment: 'mine' }],
        ['their reporting manager', Role.EMPLOYEE, { reportsToMe: true }],
    ])('opens for %s', async (_, role, options) => {
        const view = await setup(role, options).openMary();
        expect(view.subject).toEqual({ scope: 'personal', employee: { id: 'mary', name: 'Mary Member' } });
    });

    it.each([
        ['the head of another department', Role.HOD, {}],
        ['a colleague in the same department', Role.EMPLOYEE, { maryDepartment: 'mine' }],
    ])('is not found for %s', async (_, role, options) => {
        await expect(setup(role, options).openMary()).rejects.toMatchObject({ status: 404 });
    });

    it.each([
        ['everyone to attendance managers', Role.HR, undefined],
        ['direct reports and the department to a HOD', Role.HOD, [{ reportingManagerId: 'me' }, { departmentId: 'mine' }]],
        ['only direct reports to anyone else', Role.EMPLOYEE, [{ reportingManagerId: 'me' }]],
    ])('lists %s', async (_, role, rules) => {
        const { service, db } = setup(role);
        await service.people(user);
        const { where } = db.employee.findMany.mock.calls[0][0];
        expect(where).toMatchObject({ organizationId: 'org', id: { not: 'me' } });
        expect(where.OR).toEqual(rules);
    });
});

it('groups one person\'s tasks by project', async () => {
    const press = { id: 'p1', name: 'Press' };
    const day = (date: string) => new Date(`${date}T00:00:00Z`);
    const { openMary } = setup(Role.HR, {
        tasks: [
            { project: { id: 'p2', name: 'Stores' }, status: 'TODO', dueDate: null, completedAt: null },
            { project: press, status: 'DONE', dueDate: day('2026-10-05'), completedAt: new Date('2026-10-05T09:00:00Z') },
            { project: press, status: 'DONE', dueDate: day('2026-10-05'), completedAt: new Date('2026-10-06T09:00:00Z') },
            { project: press, status: 'IN_PROGRESS', dueDate: day('2026-10-02'), completedAt: null },
        ],
    });
    expect((await openMary()).byProject).toEqual([
        { ...press, tasksCompleted: { onTime: 1, late: 1, noDeadline: 0 }, tasksOpen: 1, tasksOverdue: 1 },
        { id: 'p2', name: 'Stores', tasksCompleted: { onTime: 0, late: 0, noDeadline: 0 }, tasksOpen: 1, tasksOverdue: 0 },
    ]);
});
