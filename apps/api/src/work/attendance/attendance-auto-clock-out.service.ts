import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ModuleType, NotificationType, Prisma } from 'db';
import { PrismaService } from 'src/prisma/prisma.service';
import { AUTO_CLOCK_OUT_GRACE_MS, AutoClockOutReason, DEFAULT_SCHEDULE, autoClockOut } from '../work-schedule';

const DUE_SELECT = {
    id: true,
    employeeId: true,
    organizationId: true,
    version: true,
    workDate: true,
    scheduledEndAt: true,
    clockInAt: true,
    timezoneAtClockIn: true,
} satisfies Prisma.AttendanceRecordSelect;

type DueRecord = Prisma.AttendanceRecordGetPayload<{ select: typeof DUE_SELECT }> & { clockOutAt: Date; reason: AutoClockOutReason };

const WHY: Record<AutoClockOutReason, string> = {
    SCHEDULED_FINISH: 'it was still open 30 minutes after your scheduled finish',
    USUAL_FINISH: 'it was still open 30 minutes after the usual finish time',
    END_OF_DAY: 'it was still open at the end of the day',
};

@Injectable()
export class AttendanceAutoClockOutService {
    private readonly logger = new Logger(AttendanceAutoClockOutService.name);
    private running = false;

    constructor(private readonly prisma: PrismaService) {}

    @Cron(CronExpression.EVERY_MINUTE)
    async tick() {
        if (this.running) return;
        this.running = true;
        try {
            await this.processDue();
        } catch {
            this.logger.error('Automatic attendance clock-out scan failed; will retry next minute');
        } finally {
            this.running = false;
        }
    }

    async processDue(now = new Date()): Promise<number> {
        const records = [...(await this.dueAfterScheduledFinish(now)), ...(await this.dueWithoutScheduledFinish(now))];
        let closed = 0;
        for (const record of records) {
            const { clockOutAt } = record;
            try {
                const changed = await this.prisma.$transaction(async (tx) => {
                    // Manual clock-out/corrections and other API replicas may win first.
                    const result = await tx.attendanceRecord.updateMany({
                        where: { id: record.id, organizationId: record.organizationId, clockOutAt: null, version: record.version },
                        data: { clockOutAt, autoClockedOutAt: now, version: { increment: 1 } },
                    });
                    if (!result.count) return false;
                    const time = new Intl.DateTimeFormat('en-GB', {
                        timeZone: record.timezoneAtClockIn,
                        dateStyle: 'medium',
                        timeStyle: 'short',
                    }).format(clockOutAt);
                    // Store the notification atomically: a failed write rolls back the
                    // clock-out, and a retry cannot create a duplicate notification.
                    await tx.notification.create({
                        data: {
                            employeeId: record.employeeId,
                            type: NotificationType.INFO,
                            module: 'WORK',
                            title: 'You were automatically clocked out',
                            message: `Your attendance session was automatically closed at ${time} (${record.timezoneAtClockIn}) because ${WHY[record.reason]}. Contact HR if the recorded time needs correcting.`,
                            actionUrl: '/work/attendance',
                            metadata: { attendanceRecordId: record.id, clockOutAt: clockOutAt.toISOString(), reason: record.reason },
                        },
                    });
                    return true;
                });
                if (changed) closed++;
            } catch {
                this.logger.error('Automatic attendance clock-out failed for a record; will retry next minute');
            }
        }
        return closed;
    }

    // The ordinary case: a working day, clocked in before the finish saved on the record.
    private async dueAfterScheduledFinish(now: Date): Promise<DueRecord[]> {
        const records = await this.prisma.attendanceRecord.findMany({
            where: {
                clockOutAt: null,
                scheduledEndAt: { lte: new Date(now.getTime() - AUTO_CLOCK_OUT_GRACE_MS) },
                clockInAt: { lt: this.prisma.attendanceRecord.fields.scheduledEndAt },
                organization: { modules: { has: ModuleType.WORK } },
            },
            select: DUE_SELECT,
            orderBy: [{ scheduledEndAt: 'asc' }, { id: 'asc' }],
            take: 100,
        });
        return this.withCutoff(records, new Map());
    }

    // Days off, holidays, and sessions begun at or after the finish. Their cutoff depends on the
    // time zone and current work hours, so it is worked out here rather than in the query. There is
    // no batch limit: sessions that are not due yet must not crowd out the ones that are. An
    // employee has at most one open session, which keeps this small.
    private async dueWithoutScheduledFinish(now: Date): Promise<DueRecord[]> {
        const records = await this.prisma.attendanceRecord.findMany({
            where: {
                clockOutAt: null,
                OR: [{ scheduledEndAt: null }, { clockInAt: { gte: this.prisma.attendanceRecord.fields.scheduledEndAt } }],
                organization: { modules: { has: ModuleType.WORK } },
            },
            select: DUE_SELECT,
            orderBy: [{ clockInAt: 'asc' }, { id: 'asc' }],
        });
        if (!records.length) return [];
        const settings = await this.prisma.workSettings.findMany({
            where: { organizationId: { in: [...new Set(records.map((r) => r.organizationId))] } },
            select: { organizationId: true, workEndTime: true },
        });
        const endTimes = new Map(settings.map((s) => [s.organizationId, s.workEndTime]));
        return this.withCutoff(records, endTimes).filter((r) => r.clockOutAt <= now);
    }

    private withCutoff(records: Omit<DueRecord, 'clockOutAt' | 'reason'>[], endTimes: Map<string, string>): DueRecord[] {
        return records.map((record) => {
            const { at, reason } = autoClockOut(record, endTimes.get(record.organizationId) ?? DEFAULT_SCHEDULE.workEndTime);
            return { ...record, clockOutAt: at, reason };
        });
    }
}
