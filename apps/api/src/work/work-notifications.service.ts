import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, Prisma } from 'db';
import { PrismaService } from 'src/prisma/prisma.service';
import type { WorkActor } from './work-access.service';
import { EMPLOYEE_SUMMARY_SELECT, toEmployeeSummary } from './work-people';

// In-app alerts (the notification bell) for project membership and task assignment. Call these
// after the change is saved: a failed alert is logged and never fails or undoes the change.
// Nobody is alerted about something they did themselves.
@Injectable()
export class WorkNotificationsService {
    private readonly logger = new Logger(WorkNotificationsService.name);

    constructor(private prisma: PrismaService) {}

    async addedToProject(actor: WorkActor, projectId: string, employeeIds: string[]): Promise<void> {
        const recipients = employeeIds.filter((id) => id !== actor.employeeId);
        if (!recipients.length) return;
        await this.safely(async () => {
            const [by, project] = await Promise.all([
                this.actorName(actor),
                this.prisma.workProject.findUniqueOrThrow({ where: { id: projectId }, select: { name: true } }),
            ]);
            return recipients.map((employeeId) => ({
                employeeId,
                type: NotificationType.INFO,
                module: 'WORK',
                title: 'You were added to a project',
                message: `${by} added you to "${project.name}".`,
                actionUrl: `/work/projects/${projectId}`,
                metadata: { projectId, reason: 'PROJECT_MEMBER_ADDED' },
            }));
        });
    }

    async taskAssigned(
        actor: WorkActor,
        task: { id: string; title: string; dueDate: Date | null; project: { id: string; name: string }; assignee: { id: string } | null },
    ): Promise<void> {
        const employeeId = task.assignee?.id;
        if (!employeeId || employeeId === actor.employeeId) return;
        await this.safely(async () => {
            const by = await this.actorName(actor);
            const due = task.dueDate ? ` It is due on ${formatDate(task.dueDate)}.` : '';
            return [
                {
                    employeeId,
                    type: NotificationType.ACTION_REQUIRED,
                    module: 'WORK',
                    title: 'You were assigned a task',
                    message: `${by} assigned you "${task.title}" in "${task.project.name}".${due}`,
                    actionUrl: `/work/projects/${task.project.id}?task=${task.id}`,
                    metadata: { projectId: task.project.id, taskId: task.id, reason: 'TASK_ASSIGNED' },
                },
            ];
        });
    }

    private async safely(build: () => Promise<Prisma.NotificationCreateManyInput[]>): Promise<void> {
        try {
            await this.prisma.notification.createMany({ data: await build() });
        } catch (error) {
            this.logger.error(`Workspace notification was not saved: ${(error as Error).message}`);
        }
    }

    private async actorName(actor: WorkActor): Promise<string> {
        const employee = await this.prisma.employee.findUniqueOrThrow({ where: { id: actor.employeeId }, select: EMPLOYEE_SUMMARY_SELECT });
        return toEmployeeSummary(employee).name;
    }
}

// Due dates are stored as UTC midnight.
function formatDate(date: Date): string {
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' }).format(date);
}
