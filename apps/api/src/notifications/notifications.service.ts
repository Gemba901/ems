import { Injectable } from '@nestjs/common';
import { NotificationType, Prisma } from 'db';
import { PrismaService } from 'src/prisma/prisma.service';
import { ChannelDispatcherService } from './channels/channel-dispatcher.service';
import { EmsIdentityExpiryReminderJob, IDENTITY_EXPIRY_NOTICE_PREFIX } from '../ems/identity/identity-expiry-reminder.job';
import { ACTIVE_EMPLOYMENT_STATUSES } from '../ems/employment-status';

interface CreateNotificationInput {
    employeeId: string;
    type: NotificationType;
    module: string;
    title: string;
    message: string;
    actionUrl?: string;
    metadata?: Prisma.InputJsonValue;
}

export interface NotificationPreferences {
    email: boolean;
    sms: boolean;
    whatsapp: boolean;
}

@Injectable()
export class NotificationsService {
    constructor(
        private prisma: PrismaService,
        private dispatcher: ChannelDispatcherService,
        private expiryReminders: EmsIdentityExpiryReminderJob,
    ) {}

    async create(input: CreateNotificationInput) {
        const [notification, employee] = await Promise.all([
            this.prisma.notification.create({ data: input }),
            this.prisma.employee.findUnique({
                where: { id: input.employeeId },
                select: { email: true, phone: true, whatsappNumber: true, notificationPreferences: true },
            }),
        ]);

        if (employee) {
            // fire-and-forget, channel failures must not break the main flow
            void this.dispatcher.dispatch(employee, {
                title: input.title,
                message: input.message,
                actionUrl: input.actionUrl,
            });
        }

        return notification;
    }

    async createMany(inputs: CreateNotificationInput[]) {
        if (inputs.length === 0) return this.prisma.notification.createMany({ data: [] });

        const [result, employees] = await Promise.all([
            this.prisma.notification.createMany({ data: inputs }),
            this.prisma.employee.findMany({
                where: { id: { in: inputs.map((i) => i.employeeId) } },
                select: { id: true, email: true, phone: true, whatsappNumber: true, notificationPreferences: true },
            }),
        ]);

        const employeeById = new Map(employees.map((e) => [e.id, e]));
        // fire-and-forget, channel failures must not break the main flow
        void Promise.allSettled(
            inputs.map((input) => {
                const employee = employeeById.get(input.employeeId);
                if (!employee) return Promise.resolve();
                return this.dispatcher.dispatch(employee, {
                    title: input.title,
                    message: input.message,
                    actionUrl: input.actionUrl,
                });
            }),
        );

        return result;
    }

    private inboxFilter(employeeId: string, hrOrganizationId?: string): Prisma.NotificationWhereInput {
        const ordinary = { NOT: { id: { startsWith: IDENTITY_EXPIRY_NOTICE_PREFIX } } };
        if (!hrOrganizationId) return { employeeId, ...ordinary };
        return { employeeId, OR: [ordinary, { employee: {
            organizationId: hrOrganizationId, employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES },
            organization: { status: 'ACTIVE', OR: [{ isAdminOrg: true }, { modules: { has: 'EMS' } }] },
        } }] };
    }

    async getNotificationsForEmployee(employeeId: string, page = 1, limit = 20, hrOrganizationId?: string) {
        if (hrOrganizationId && page === 1) await this.expiryReminders.catchUp(hrOrganizationId, employeeId);
        const skip = (page - 1) * limit;
        const where = this.inboxFilter(employeeId, hrOrganizationId);
        const [notifications, total, unreadCount] = await Promise.all([
            this.prisma.notification.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
            this.prisma.notification.count({ where }),
            this.prisma.notification.count({ where: { ...where, isRead: false } }),
        ]);
        return { notifications, total, unreadCount, page, limit };
    }

    async markRead(id: string, employeeId: string) {
        return this.prisma.notification.updateMany({
            where: { id, employeeId },
            data: { isRead: true },
        });
    }

    async markAllRead(employeeId: string) {
        return this.prisma.notification.updateMany({
            where: { employeeId, isRead: false },
            data: { isRead: true },
        });
    }

    async getUnreadCount(employeeId: string, hrOrganizationId?: string) {
        if (hrOrganizationId) await this.expiryReminders.catchUp(hrOrganizationId, employeeId);
        return this.prisma.notification.count({ where: { ...this.inboxFilter(employeeId, hrOrganizationId), isRead: false } });
    }

    async broadcast(organizationId: string, input: Omit<CreateNotificationInput, 'employeeId'>) {
        const employees = await this.prisma.employee.findMany({
            where: { organizationId },
            select: { id: true, email: true, phone: true, whatsappNumber: true, notificationPreferences: true },
        });

        await this.prisma.notification.createMany({
            data: employees.map((e) => ({ ...input, employeeId: e.id })),
        });

        void this.dispatcher.dispatchBulk(employees, {
            title: input.title,
            message: input.message,
            actionUrl: input.actionUrl,
        });
    }

    async getPreferences(employeeId: string): Promise<NotificationPreferences> {
        const employee = await this.prisma.employee.findUnique({
            where: { id: employeeId },
            select: { notificationPreferences: true },
        });
        const raw = employee?.notificationPreferences;
        if (!raw || typeof raw !== 'object') {
            return { email: true, sms: false, whatsapp: false };
        }
        const p = raw as Record<string, unknown>;
        return {
            email: p['email'] !== false,
            sms: p['sms'] === true,
            whatsapp: p['whatsapp'] === true,
        };
    }

    async updatePreferences(employeeId: string, prefs: Partial<NotificationPreferences>) {
        const current = await this.getPreferences(employeeId);
        const updated = { ...current, ...prefs };
        await this.prisma.employee.update({
            where: { id: employeeId },
            data: { notificationPreferences: updated },
        });
        return updated;
    }
}
