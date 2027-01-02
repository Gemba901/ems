import type { AccessTokenPayload } from 'src/auth/access-token-payload';
import { Role } from 'src/common/enum/role.enum';
import { PrismaService } from 'src/prisma/prisma.service';
import { LocationsService } from '../locations/locations.service';
import { WorkAccessService } from '../work-access.service';
import { DEFAULT_SCHEDULE, WorkCalendar, WorkScheduleService } from '../work-schedule';
import { AttendanceService } from './attendance.service';

const user = {} as AccessTokenPayload;

// The caller is "me" in department "mine"; Mary's department varies.
function setup(role: Role, { maryDepartment = 'other', reportsToMe = false } = {}) {
    const db = {
        employee: {
            findUnique: jest.fn().mockResolvedValue({ departmentId: 'mine' }),
            findFirst: jest.fn(({ where }) => Promise.resolve({ id: where.id, departmentId: maryDepartment, dateJoined: null })),
            count: jest.fn().mockResolvedValue(reportsToMe ? 1 : 0),
        },
        attendanceRecord: { findMany: jest.fn().mockResolvedValue([]) },
        leaveRequest: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const access = new WorkAccessService(db as unknown as PrismaService);
    jest.spyOn(access, 'resolveActor').mockResolvedValue({ employeeId: 'me', organizationId: 'org', role, timeZone: 'Africa/Nairobi' });
    const schedules = { calendar: jest.fn().mockResolvedValue(new WorkCalendar(DEFAULT_SCHEDULE, new Map())) };
    return new AttendanceService(
        db as unknown as PrismaService,
        access,
        schedules as unknown as WorkScheduleService,
        {} as LocationsService,
    );
}

describe('attendance calendar range', () => {
    it('covers Sunday to Saturday by default', async () => {
        const view = await setup(Role.EMPLOYEE).week(user, { date: '2026-02-18' });
        expect(view).toMatchObject({ from: '2026-02-15', to: '2026-02-21' });
        expect(view.days).toHaveLength(7);
    });

    it.each([
        ['2026-02-18', '2026-02-01', '2026-02-28', 28],
        ['2026-12-31', '2026-12-01', '2026-12-31', 31],
    ])('covers the whole month around %s', async (date, from, to, length) => {
        const view = await setup(Role.EMPLOYEE).week(user, { date, view: 'month' });
        expect(view).toMatchObject({ from, to });
        expect(view.days).toHaveLength(length);
    });
});

describe('attendance calendar access', () => {
    it.each([
        ['an attendance manager', Role.HR, {}],
        ['the head of their department', Role.HOD, { maryDepartment: 'mine' }],
        ['their reporting manager', Role.EMPLOYEE, { reportsToMe: true }],
    ])('opens for %s', async (_, role, options) => {
        await expect(setup(role, options).week(user, { employeeId: 'mary' })).resolves.toMatchObject({ employeeId: 'mary' });
    });

    it.each([
        ['the head of another department', Role.HOD, {}],
        ['a colleague in the same department', Role.EMPLOYEE, { maryDepartment: 'mine' }],
    ])('is not found for %s', async (_, role, options) => {
        await expect(setup(role, options).week(user, { employeeId: 'mary' })).rejects.toMatchObject({ status: 404 });
    });
});
