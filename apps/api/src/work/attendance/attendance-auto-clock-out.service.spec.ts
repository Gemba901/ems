import { Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AttendanceAutoClockOutService } from './attendance-auto-clock-out.service';

const end = new Date('2026-10-21T14:00:00Z'); // 17:00 in Nairobi
const cutoff = new Date('2026-10-21T14:30:00Z');
const now = new Date('2026-10-21T14:45:00Z');
const record = {
    id: 'attendance',
    employeeId: 'employee',
    organizationId: 'org',
    version: 2,
    workDate: new Date('2026-10-21T00:00:00Z'),
    scheduledEndAt: end,
    clockInAt: new Date('2026-10-21T06:00:00Z'),
    timezoneAtClockIn: 'Africa/Nairobi',
};

// Friday 2026-10-23, clocked in again at 18:00; Saturday 2026-10-24, clocked in at 09:00 on a day off.
const fridayEvening = { ...record, id: 'friday-evening', workDate: new Date('2026-10-23T00:00:00Z'), clockInAt: new Date('2026-10-23T15:00:00Z'), scheduledEndAt: new Date('2026-10-23T14:00:00Z') };
const saturday = { ...record, id: 'saturday', workDate: new Date('2026-10-24T00:00:00Z'), clockInAt: new Date('2026-10-24T06:00:00Z'), scheduledEndAt: null };

// `scheduled` answers the ordinary scan, `others` the one for days off and after-hours sessions.
function setup({ count = 1, scheduled = [record] as unknown[], others = [] as unknown[], workEndTime = '17:00' } = {}) {
    const tx = {
        attendanceRecord: { updateMany: jest.fn().mockResolvedValue({ count }) },
        notification: { create: jest.fn().mockResolvedValue({}) },
    };
    const db = {
        attendanceRecord: { findMany: jest.fn(({ where }) => Promise.resolve(where.OR ? others : scheduled)), fields: { scheduledEndAt: 'scheduledEndAt-ref' } },
        workSettings: { findMany: jest.fn().mockResolvedValue([{ organizationId: 'org', workEndTime }]) },
        $transaction: jest.fn((fn: (client: unknown) => unknown) => fn(tx)),
    };
    return { service: new AttendanceAutoClockOutService(db as unknown as PrismaService), db, tx };
}

describe('automatic clock-out', () => {
    beforeEach(() => jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined));
    afterEach(() => jest.restoreAllMocks());

    it('scans open sessions in enabled organizations, leaving none without a cutoff', async () => {
        const { service, db } = setup({ scheduled: [] });
        expect(await service.processDue(cutoff)).toBe(0);
        expect(db.attendanceRecord.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    clockOutAt: null,
                    scheduledEndAt: { lte: end },
                    clockInAt: { lt: 'scheduledEndAt-ref' },
                    organization: { modules: { has: 'WORK' } },
                },
                take: 100,
            }),
        );
        expect(db.attendanceRecord.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    clockOutAt: null,
                    OR: [{ scheduledEndAt: null }, { clockInAt: { gte: 'scheduledEndAt-ref' } }],
                    organization: { modules: { has: 'WORK' } },
                },
            }),
        );
    });

    it('uses the snapshotted cutoff even when the worker catches up later and creates an in-app notification', async () => {
        const { service, tx } = setup();
        expect(await service.processDue(now)).toBe(1);
        expect(tx.attendanceRecord.updateMany).toHaveBeenCalledWith({
            where: { id: record.id, organizationId: record.organizationId, clockOutAt: null, version: 2 },
            data: { clockOutAt: cutoff, autoClockedOutAt: now, version: { increment: 1 } },
        });
        expect(tx.notification.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                employeeId: record.employeeId,
                module: 'WORK',
                type: 'INFO',
                actionUrl: '/work/attendance',
                message: expect.stringContaining('17:30'),
                metadata: expect.objectContaining({ attendanceRecordId: record.id, clockOutAt: cutoff.toISOString() }),
            }),
        });
    });

    it('closes a session from after work on Friday at midnight instead of leaving it until Monday', async () => {
        const { service, tx } = setup({ scheduled: [], others: [fridayEvening] });
        const midnight = new Date('2026-10-23T21:00:00Z');
        expect(await service.processDue(new Date(midnight.getTime() - 1))).toBe(0);
        expect(await service.processDue(midnight)).toBe(1);
        expect(tx.attendanceRecord.updateMany.mock.calls[0][0].data.clockOutAt).toEqual(midnight);
        expect(tx.notification.create.mock.calls[0][0].data.message).toContain('at the end of the day');
    });

    it('closes a day-off session 30 minutes after the organization finish, even when caught up on Monday', async () => {
        const { service, tx } = setup({ scheduled: [], others: [saturday], workEndTime: '16:00' });
        const cutoffAt = new Date('2026-10-24T13:30:00Z');
        expect(await service.processDue(new Date(cutoffAt.getTime() - 1))).toBe(0);
        expect(await service.processDue(new Date('2026-10-26T05:00:00Z'))).toBe(1);
        expect(tx.attendanceRecord.updateMany.mock.calls[0][0].data.clockOutAt).toEqual(cutoffAt);
        expect(tx.notification.create.mock.calls[0][0].data.message).toContain('usual finish time');
    });

    it('does not notify when a manual clock-out, correction or another worker wins', async () => {
        const { service, tx } = setup({ count: 0 });
        expect(await service.processDue(now)).toBe(0);
        expect(tx.notification.create).not.toHaveBeenCalled();
    });

    it('keeps the notification write inside the transaction and retries a failed record on the next scan', async () => {
        const { service, db, tx } = setup();
        tx.notification.create.mockRejectedValueOnce(new Error('storage unavailable'));
        expect(await service.processDue(now)).toBe(0);
        expect(await service.processDue(now)).toBe(1);
        expect(db.$transaction).toHaveBeenCalledTimes(2);
    });

    it('does not run overlapping scans within one instance and releases its lock after failure', async () => {
        const { service } = setup();
        let reject!: (error: Error) => void;
        const process = jest
            .spyOn(service, 'processDue')
            .mockImplementationOnce(
                () =>
                    new Promise((_, fail) => {
                        reject = fail;
                    }),
            )
            .mockResolvedValue(0);
        const first = service.tick();
        await service.tick();
        expect(process).toHaveBeenCalledTimes(1);
        reject(new Error('scan failed'));
        await first;
        await service.tick();
        expect(process).toHaveBeenCalledTimes(2);
    });
});
