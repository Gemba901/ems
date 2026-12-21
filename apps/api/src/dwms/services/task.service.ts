import { resolveTaskProgress } from '../utils/taskProgress';
import { rethrowTaskConflict } from '../utils/taskConflict';
import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityScope,
  AlertType,
  EmployeeActivityStatus,
  NotificationType,
  Priority,
  RecurrenceUnit,
  TaskFrequency,
  TaskStatus,
} from 'db';
import {
  CreateAssignedTaskDto,
  UpdateAssignedTaskDto,
  UpdateProgressDto,
  CompleteAssignedTaskDto,
  CreateTaskInstanceCommentDto,
  TaskApprovalActionDto,
} from '../dto/dwms.dto';
import { getKenyaPublicHolidays } from '../../calendar/kenya-holidays';
import {
  endOfDayInTimeZone,
  getCurrentUtcDateInTimeZone,
  startOfDayInTimeZone,
  parseDateOnly,
  parseTaskFrequency,
  parseStructuredRecurrence,
  recurrenceFrequency,
  isStructuredOccurrenceDate,
  moveOccurrenceToNextOpenDate,
  structuredRecurrenceLabel,
  WEEKDAY_CODES,
  type StructuredRecurrence,
  toIsoDate,
  toUtcDateOnly,
} from '../utils/taskSchedule';
import {
  APPROVAL_PENDING_STATUS,
  completedStatuses,
  DwmsBaseService,
  nonOverdueStatuses,
  nonOverdueStatusValues,
  UserPayload,
} from './base.service';

export const TASK_INSTANCE_GENERATION_DAYS = 31;

export const DWMS_TASK_CATEGORIES = {
  GOOD_PRACTICE: 'GOOD_PRACTICE',
  JOB_RESPONSIBILITY: 'JOB_RESPONSIBILITY',
  ASSIGNED_TASK: 'ASSIGNED_TASK',
} as const;

export type DwmsTaskCategory =
  (typeof DWMS_TASK_CATEGORIES)[keyof typeof DWMS_TASK_CATEGORIES];

export function resolveTaskCategory(task: {
  assignedById?: string | null;
  activity?: { scope?: ActivityScope | null } | null;
}): DwmsTaskCategory {
  if (task.assignedById) return DWMS_TASK_CATEGORIES.ASSIGNED_TASK;

  if (
    task.activity?.scope === ActivityScope.ORGANISATION ||
    task.activity?.scope === ActivityScope.DEPARTMENT
  ) {
    return DWMS_TASK_CATEGORIES.GOOD_PRACTICE;
  }

  if (
    task.activity?.scope === ActivityScope.JOB_TITLE ||
    task.activity?.scope === ActivityScope.EMPLOYEE
  ) {
    return DWMS_TASK_CATEGORIES.JOB_RESPONSIBILITY;
  }

  throw new InternalServerErrorException('Task category cannot be determined');
}

const recurringTaskFrequencies = new Set<TaskFrequency>([
  TaskFrequency.DAILY,
  TaskFrequency.WEEKLY,
  TaskFrequency.MONTHLY,
  TaskFrequency.QUARTERLY,
  TaskFrequency.YEARLY,
]);

type OfficeScheduledTask = {
  frequency: TaskFrequency;
  dueDate?: Date | null;
  createdAt?: Date;
  ownerId?: string | null;
  activityId?: string | null;
  owner?: { organizationId?: string | null } | null;
  recurrenceUnit?: RecurrenceUnit | null;
  recurrenceInterval?: number | null;
  recurrenceWeekdays?: number[];
  recurrenceDayOfMonth?: number | null;
  recurrenceStartsOn?: Date | null;
};

type CreateAssignedTaskInput = CreateAssignedTaskDto & {
  activityId?: string;
};

function isRecurringTaskFrequency(frequency: TaskFrequency) {
  return recurringTaskFrequencies.has(frequency);
}

function isPlannedTaskFrequency(frequency: TaskFrequency) {
  return frequency === TaskFrequency.PLANNED;
}

function getScheduledForTaskDate(
  task: { frequency: TaskFrequency; dueDate?: Date | null },
  referenceDate: Date,
): Date {
  if (isPlannedTaskFrequency(task.frequency) && task.dueDate) {
    return toUtcDateOnly(task.dueDate);
  }

  return referenceDate;
}

function getUtcDayDifference(from: Date, to: Date) {
  const start = toUtcDateOnly(from).getTime();
  const end = toUtcDateOnly(to).getTime();
  return Math.floor((end - start) / 86_400_000);
}

function getUtcMonthDifference(from: Date, to: Date) {
  return (
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth())
  );
}

function getCurrentRoutinePeriodWhere(referenceDate: Date) {
  const nextDay = new Date(referenceDate);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);

  const weekStart = new Date(referenceDate);
  weekStart.setUTCDate(
    weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7),
  );
  const nextWeek = new Date(weekStart);
  nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);

  const monthStart = new Date(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), 1),
  );
  const nextMonth = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth() + 1,
      1,
    ),
  );

  return {
    OR: [
      {
        frequency: TaskFrequency.DAILY,
        scheduledFor: { gte: referenceDate, lt: nextDay },
      },
      {
        frequency: TaskFrequency.WEEKLY,
        scheduledFor: { gte: weekStart, lt: nextWeek },
      },
      {
        frequency: TaskFrequency.MONTHLY,
        scheduledFor: { gte: monthStart, lt: nextMonth },
      },
    ],
  };
}

function isSameUtcDayOfMonth(anchor: Date, value: Date) {
  return anchor.getUTCDate() === value.getUTCDate();
}

function getCompletionWindowStart(
  frequency: TaskFrequency,
  scheduledFor: Date,
  timeZone: string,
): Date | null {
  const date = toUtcDateOnly(scheduledFor);

  switch (frequency) {
    case TaskFrequency.DAILY:
      return startOfDayInTimeZone(date, timeZone);
    case TaskFrequency.WEEKLY: {
      const start = new Date(date);
      const mondayOffset = (start.getUTCDay() + 6) % 7;
      start.setUTCDate(start.getUTCDate() - mondayOffset);
      return startOfDayInTimeZone(start, timeZone);
    }
    case TaskFrequency.MONTHLY:
      return startOfDayInTimeZone(
        new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)),
        timeZone,
      );
    case TaskFrequency.QUARTERLY: {
      const quarterStartMonth = Math.floor(date.getUTCMonth() / 3) * 3;
      return startOfDayInTimeZone(
        new Date(Date.UTC(date.getUTCFullYear(), quarterStartMonth, 1)),
        timeZone,
      );
    }
    case TaskFrequency.YEARLY:
      return startOfDayInTimeZone(
        new Date(Date.UTC(date.getUTCFullYear(), 0, 1)),
        timeZone,
      );
    default:
      return null;
  }
}
function getCompletionWindowLabel(frequency: TaskFrequency) {
  switch (frequency) {
    case TaskFrequency.DAILY:
      return 'day';
    case TaskFrequency.WEEKLY:
      return 'week';
    case TaskFrequency.MONTHLY:
      return 'month';
    case TaskFrequency.QUARTERLY:
      return 'quarter';
    case TaskFrequency.YEARLY:
      return 'year';
    default:
      return 'schedule window';
  }
}

function isScheduledOccurrenceDate(
  task: { frequency: TaskFrequency; createdAt: Date; dueDate?: Date | null },
  scheduledFor: Date,
): boolean {
  const occurrenceDate = toUtcDateOnly(scheduledFor);

  if (isPlannedTaskFrequency(task.frequency)) {
    return (
      !!task.dueDate &&
      toUtcDateOnly(task.dueDate).getTime() === occurrenceDate.getTime()
    );
  }

  const anchor = toUtcDateOnly(task.dueDate ?? task.createdAt);
  if (occurrenceDate.getTime() < anchor.getTime()) {
    return false;
  }

  const dayDiff = getUtcDayDifference(anchor, occurrenceDate);
  const monthDiff = getUtcMonthDifference(anchor, occurrenceDate);

  switch (task.frequency) {
    case TaskFrequency.DAILY:
      return true;
    case TaskFrequency.WEEKLY:
      return dayDiff % 7 === 0;
    case TaskFrequency.MONTHLY:
      return monthDiff >= 0 && isSameUtcDayOfMonth(anchor, occurrenceDate);
    case TaskFrequency.QUARTERLY:
      return (
        monthDiff >= 0 &&
        monthDiff % 3 === 0 &&
        isSameUtcDayOfMonth(anchor, occurrenceDate)
      );
    case TaskFrequency.YEARLY:
      return (
        anchor.getUTCMonth() === occurrenceDate.getUTCMonth() &&
        anchor.getUTCDate() === occurrenceDate.getUTCDate()
      );
    default:
      return false;
  }
}

export abstract class DwmsTaskService extends DwmsBaseService {
  abstract listReportees(
    user: UserPayload,
  ): Promise<{ users: { id: string }[] }>;
  abstract listApproverCandidates(
    user: UserPayload,
    assignedToId: string,
  ): Promise<{ users: { id: string }[] }>;

  private getHolidayName(dateKey: string) {
    return getKenyaPublicHolidays(Number(dateKey.slice(0, 4))).find(
      (h) => h.date === dateKey,
    )?.name;
  }

  private async getWorkingDaySet(organizationId: string) {
    const leaveSettingsDelegate = this.prisma.leaveSettings as unknown as {
      findUnique(args: {
        where: { organizationId: string };
        select: { workingDays: true };
      }): Promise<{ workingDays: number[] } | null>;
    };
    const settings = await leaveSettingsDelegate.findUnique({
      where: { organizationId },
      select: { workingDays: true },
    });
    const configuredWorkingDays = settings?.workingDays ?? [];
    return new Set(
      configuredWorkingDays.length > 0
        ? configuredWorkingDays
        : [1, 2, 3, 4, 5],
    );
  }

  private async isOfficeOpenDate(organizationId: string, date: Date) {
    const dateOnly = toIsoDate(toUtcDateOnly(date));
    if (this.getHolidayName(dateOnly)) return false;
    const workingDays = await this.getWorkingDaySet(organizationId);
    return workingDays.has(date.getUTCDay());
  }

  private async assertDueDateIsOfficeOpen(
    organizationId: string,
    dueDateKey: string,
  ) {
    const holidayName = this.getHolidayName(dueDateKey);
    if (holidayName) {
      throw new BadRequestException(
        `Due date cannot be on a public holiday (${holidayName})`,
      );
    }

    const workingDays = await this.getWorkingDaySet(organizationId);
    const selectedDay = new Date(`${dueDateKey}T00:00:00.000Z`).getUTCDay();
    if (!workingDays.has(selectedDay)) {
      throw new BadRequestException('Due date cannot be on a non-working day');
    }
  }

  private async getLastOfficeOpenDateOfWeek(
    organizationId: string,
    date: Date,
  ) {
    const weekStart = toUtcDateOnly(date);
    const mondayOffset = (weekStart.getUTCDay() + 6) % 7;
    weekStart.setUTCDate(weekStart.getUTCDate() - mondayOffset);

    for (let offset = 6; offset >= 0; offset -= 1) {
      const candidate = new Date(weekStart);
      candidate.setUTCDate(weekStart.getUTCDate() + offset);
      if (await this.isOfficeOpenDate(organizationId, candidate)) {
        return toUtcDateOnly(candidate);
      }
    }

    return null;
  }

  private async getLastOfficeOpenDateOfMonth(
    organizationId: string,
    date: Date,
  ) {
    const candidate = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
    );

    while (candidate.getUTCMonth() === date.getUTCMonth()) {
      if (await this.isOfficeOpenDate(organizationId, candidate)) {
        return toUtcDateOnly(candidate);
      }
      candidate.setUTCDate(candidate.getUTCDate() - 1);
    }

    return null;
  }

  private async getOfficeScheduledForTaskDate(
    task: OfficeScheduledTask,
    referenceDate: Date,
    organizationId: string,
  ) {
    const date = toUtcDateOnly(referenceDate);

    if (
      task.recurrenceUnit &&
      task.recurrenceInterval &&
      task.recurrenceStartsOn &&
      isStructuredOccurrenceDate(
        {
          unit: task.recurrenceUnit,
          interval: task.recurrenceInterval,
          weekdays: task.recurrenceWeekdays ?? [],
          dayOfMonth: task.recurrenceDayOfMonth ?? null,
          startsOn: task.recurrenceStartsOn,
        },
        date,
      )
    ) {
      return moveOccurrenceToNextOpenDate(date, (candidate) =>
        this.isOfficeOpenDate(organizationId, candidate),
      );
    }
    if (task.recurrenceUnit) return null;

    switch (task.frequency) {
      case TaskFrequency.DAILY:
        return (await this.isOfficeOpenDate(organizationId, date))
          ? date
          : null;
      case TaskFrequency.WEEKLY: {
        const lastOpenDate = await this.getLastOfficeOpenDateOfWeek(
          organizationId,
          date,
        );
        return lastOpenDate?.getTime() === date.getTime() ? date : null;
      }
      case TaskFrequency.MONTHLY: {
        const lastOpenDate = await this.getLastOfficeOpenDateOfMonth(
          organizationId,
          date,
        );
        return lastOpenDate?.getTime() === date.getTime() ? date : null;
      }
      default:
        if (!task.createdAt) return null;
        if (
          !isScheduledOccurrenceDate(
            {
              frequency: task.frequency,
              createdAt: task.createdAt,
              dueDate: task.dueDate,
            },
            date,
          )
        ) {
          return null;
        }
        return getScheduledForTaskDate(task, date);
    }
  }

  private async getTaskOrganizationId(task: OfficeScheduledTask) {
    if (task.owner?.organizationId) return task.owner.organizationId;
    if (!task.ownerId) return null;
    const owner = await this.prisma.employee.findUnique({
      where: { id: task.ownerId },
      select: { organizationId: true },
    });
    return owner?.organizationId ?? null;
  }
  private async getNextOfficeScheduledForTaskDate(
    task: OfficeScheduledTask,
    referenceDate: Date,
    organizationId: string,
  ) {
    const cursor = toUtcDateOnly(referenceDate);

    for (let offset = 1; offset <= 370; offset += 1) {
      const candidate = new Date(cursor);
      candidate.setUTCDate(cursor.getUTCDate() + offset);
      const scheduledFor = await this.getOfficeScheduledForTaskDate(
        task,
        candidate,
        organizationId,
      );
      if (scheduledFor) return scheduledFor;
    }

    return null;
  }
  private async canGenerateTaskInstance(task: OfficeScheduledTask) {
    if (
      !task.activityId ||
      !task.ownerId ||
      !isRecurringTaskFrequency(task.frequency)
    ) {
      return true;
    }

    const assignment = await this.prisma.employeeActivityAssignment.findUnique({
      where: {
        employeeId_activityId: {
          employeeId: task.ownerId,
          activityId: task.activityId,
        },
      },
      select: { status: true },
    });

    return assignment?.status === EmployeeActivityStatus.ACTIVE;
  }
  // Ensure task instance exists for a scheduled date
  async ensureTaskInstance(task: any, scheduledFor: Date, timeZone: string) {
    if (!(await this.canGenerateTaskInstance(task))) return null;

    const effectiveScheduledFor =
      isPlannedTaskFrequency(task.frequency) && task.dueDate
        ? toUtcDateOnly(task.dueDate)
        : scheduledFor;
    const dueAt = endOfDayInTimeZone(effectiveScheduledFor, timeZone);
    const initialStatus = isRecurringTaskFrequency(task.frequency)
      ? TaskStatus.PENDING
      : task.status;
    const initialCompletionPercent = isRecurringTaskFrequency(task.frequency)
      ? 0
      : task.completionPercent;

    try {
      return await this.prisma.taskInstance.upsert({
        where: {
          taskId_scheduledFor: {
            taskId: task.id,
            scheduledFor: effectiveScheduledFor,
          },
        },
        update: { dueAt },
        create: {
          taskId: task.id,
          ownerId: task.ownerId,
          frequency: task.frequency,
          scheduledFor: effectiveScheduledFor,
          dueAt,
          titleSnapshot: task.title,
          descriptionSnapshot: task.description,
          requiresDocumentSnapshot: task.requiresCompletionDocument ?? false,
          documentNameSnapshot: task.completionDocumentName ?? null,
          status: initialStatus,
          completionPercent: initialCompletionPercent,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        const existing = await this.prisma.taskInstance.findUnique({
          where: {
            taskId_scheduledFor: {
              taskId: task.id,
              scheduledFor: effectiveScheduledFor,
            },
          },
        });
        if (existing) return existing;
      }
      throw error;
    }
  }
  private async getUnmetParentActivitiesForInstance(instance: any) {
    const activityId = instance.task?.activityId;
    if (!activityId) return [];

    const organizationId =
      instance.owner?.organizationId ??
      instance.task?.owner?.organizationId ??
      (instance.ownerId
        ? (
            await this.prisma.employee.findUnique({
              where: { id: instance.ownerId },
              select: { organizationId: true },
            })
          )?.organizationId
        : null);
    if (!organizationId) return [];

    const activity = await this.prisma.activity.findFirst({
      where: { id: activityId, organizationId },
      select: {
        parentActivityId: true,
        parentActivity: { select: { id: true, name: true, code: true } },
      },
    });
    if (!activity?.parentActivityId || !activity.parentActivity) return [];

    const completedParentInstance = await this.prisma.taskInstance.findFirst({
      where: {
        scheduledFor: instance.scheduledFor,
        status: TaskStatus.DONE,
        task: {
          activityId: activity.parentActivityId,
          frequency: instance.frequency,
          owner: { organizationId },
        },
      },
      select: { id: true },
    });

    return completedParentInstance ? [] : [activity.parentActivity];
  }

  private async assertParentActivitiesDoneBeforeStatusChange(
    instance: any,
    nextStatus: TaskStatus,
  ) {
    if (nextStatus === TaskStatus.PENDING) return;

    const unmetParents =
      await this.getUnmetParentActivitiesForInstance(instance);
    if (unmetParents.length === 0) return;

    throw new BadRequestException(
      `Complete parent activity first: ${unmetParents.map((activity) => activity.name).join(', ')}`,
    );
  }
  private serializeTaskInstanceEvent(event: any) {
    return {
      id: event.id,
      type: event.type,
      fromStatus: event.fromStatus ?? null,
      toStatus: event.toStatus ?? null,
      note: event.note ?? null,
      attachmentUrl: event.attachmentUrl ?? null,
      attachmentName: event.attachmentName ?? null,
      createdAt: event.createdAt.toISOString(),
      actor: event.actor
        ? {
            id: event.actor.id,
            name: (event.actor.firstName + ' ' + event.actor.lastName).trim(),
            email: event.actor.email,
          }
        : null,
    };
  }

  private async recordTaskInstanceEvent(data: {
    taskInstanceId: string;
    actorId?: string | null;
    type: string;
    fromStatus?: TaskStatus | null;
    toStatus?: TaskStatus | null;
    note?: string | null;
    attachmentUrl?: string | null;
    attachmentName?: string | null;
  }) {
    const event = await this.prisma.taskInstanceEvent.create({
      data: {
        taskInstanceId: data.taskInstanceId,
        actorId: data.actorId ?? null,
        type: data.type,
        fromStatus: data.fromStatus ?? null,
        toStatus: data.toStatus ?? null,
        note: data.note?.trim() || null,
        attachmentUrl: data.attachmentUrl ?? null,
        attachmentName: data.attachmentName ?? null,
      },
    });
    if (data.toStatus && data.toStatus !== data.fromStatus) {
      await this.publishSourceStatusChange({ ...data, toStatus: data.toStatus });
    }
    return event;
  }

  // Every user-driven status change is recorded through recordTaskInstanceEvent, so this is the one
  // place a source-linked task (Kaizen, SGA, 5S) tells its source module what happened.
  private async publishSourceStatusChange(data: {
    taskInstanceId: string;
    actorId?: string | null;
    fromStatus?: TaskStatus | null;
    toStatus: TaskStatus;
    note?: string | null;
  }) {
    if (!this.taskEvents) return;
    const instance = await this.prisma.taskInstance.findUnique({
      where: { id: data.taskInstanceId },
      select: {
        taskId: true,
        ownerId: true,
        scheduledFor: true,
        task: { select: { sourceModule: true, sourceId: true, sourceParentId: true } },
      },
    });
    if (!instance?.task.sourceModule || !instance.task.sourceId) return;
    await this.taskEvents.publish({
      taskInstanceId: data.taskInstanceId,
      taskId: instance.taskId,
      sourceModule: instance.task.sourceModule,
      sourceId: instance.task.sourceId,
      sourceParentId: instance.task.sourceParentId,
      ownerId: instance.ownerId,
      scheduledFor: instance.scheduledFor,
      fromStatus: data.fromStatus ?? null,
      toStatus: data.toStatus,
      actorId: data.actorId ?? null,
      note: data.note?.trim() || null,
    });
  }

  private isInstanceOverdue(instance: { dueAt: Date; status: TaskStatus }) {
    return (
      instance.dueAt.getTime() < Date.now() &&
      !completedStatuses.has(instance.status)
    );
  }

  private resolveCompletionApprovalRecipientId(params: {
    task: { approvedById?: string | null; assignedById?: string | null };
    ownerReportingManagerId?: string | null;
    isOverdue: boolean;
  }) {
    const { task, ownerReportingManagerId, isOverdue } = params;
    if (!isOverdue) return task.approvedById ?? null;

    return (
      task.approvedById ?? task.assignedById ?? ownerReportingManagerId ?? null
    );
  }

  private approvalAccessWhere(employeeId: string) {
    const overdue = { lt: new Date() };
    return [
      { task: { approvedById: employeeId } },
      {
        dueAt: overdue,
        task: { approvedById: null, assignedById: employeeId },
      },
      {
        dueAt: overdue,
        task: {
          approvedById: null,
          assignedById: null,
          owner: { reportingManagerId: employeeId },
        },
      },
    ];
  }
  private serializeTaskInstanceComment(comment: any) {
    return {
      id: comment.id,
      comment: comment.comment,
      createdAt: comment.createdAt.toISOString(),
      updatedAt: comment.updatedAt.toISOString(),
      author: comment.author
        ? {
            id: comment.author.id,
            name: (
              comment.author.firstName +
              ' ' +
              comment.author.lastName
            ).trim(),
            email: comment.author.email,
          }
        : null,
    };
  }
  private serializeTaskInstanceHistory(instance: any) {
    const serializedEvents = (instance.events ?? []).map((event: any) =>
      this.serializeTaskInstanceEvent(event),
    );
    const hasCommentEvents = new Set(
      (instance.events ?? [])
        .filter((event: any) => event.type === 'COMMENT_ADDED')
        .map((event: any) => (event.actorId ?? '') + '|' + (event.note ?? '')),
    );
    const legacyCommentEvents = (instance.comments ?? [])
      .filter(
        (comment: any) =>
          !hasCommentEvents.has(
            (comment.authorId ?? '') + '|' + (comment.comment ?? ''),
          ),
      )
      .map((comment: any) => ({
        id: 'comment-' + comment.id,
        type: 'COMMENT_ADDED',
        fromStatus: null,
        toStatus: null,
        note: comment.comment,
        attachmentUrl: null,
        attachmentName: null,
        createdAt: comment.createdAt.toISOString(),
        actor: comment.author
          ? {
              id: comment.author.id,
              name: (
                comment.author.firstName +
                ' ' +
                comment.author.lastName
              ).trim(),
              email: comment.author.email,
            }
          : null,
      }));

    return [...serializedEvents, ...legacyCommentEvents].sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  }

  serializeTaskInstance(task: any, instance: any) {
    const ownerName =
      task.ownerName ||
      (task.owner
        ? `${task.owner.firstName} ${task.owner.lastName}`.trim()
        : '');
    const assignedByName =
      task.assignedByName ||
      (task.assignedBy
        ? `${task.assignedBy.firstName} ${task.assignedBy.lastName}`.trim()
        : '');
    const approvedByName = task.approvedBy
      ? `${task.approvedBy.firstName} ${task.approvedBy.lastName}`.trim()
      : '';
    const events = this.serializeTaskInstanceHistory(instance);
    const wasOverdue =
      instance.status === TaskStatus.OVERDUE ||
      (!!instance.completedAt &&
        instance.completedAt.getTime() > instance.dueAt.getTime()) ||
      events.some((event: any) => event.type === 'MARKED_OVERDUE') ||
      (instance.alerts ?? []).some(
        (alert: any) => alert.type === AlertType.DELAY,
      );
    const structuredRecurrence = task.recurrenceUnit
      ? {
          unit: task.recurrenceUnit,
          interval: task.recurrenceInterval,
          weekdays: task.recurrenceWeekdays ?? [],
          dayOfMonth: task.recurrenceDayOfMonth ?? null,
          startsOn: task.recurrenceStartsOn,
        }
      : null;

    return {
      id: instance.id,
      instanceId: instance.id,
      taskId: task.id,
      title: instance.titleSnapshot ?? task.title,
      description:
        instance.descriptionSnapshot === undefined
          ? task.description
          : instance.descriptionSnapshot,
      frequency: task.frequency,
      schedule: structuredRecurrence
        ? {
            kind: 'RECURRING',
            startsOn: structuredRecurrence.startsOn.toISOString().slice(0, 10),
            unit: structuredRecurrence.unit,
            interval: structuredRecurrence.interval,
            weekdays: structuredRecurrence.weekdays.map(
              (day: number) => WEEKDAY_CODES[day],
            ),
            dayOfMonth: structuredRecurrence.dayOfMonth ?? undefined,
          }
        : undefined,
      scheduleLabel: structuredRecurrence
        ? structuredRecurrenceLabel(structuredRecurrence)
        : undefined,
      organizationTimeZone:
        task.organizationTimeZone ?? task.owner?.organization?.timeZone,
      ownerName,
      assignedByName,
      approvedByName,
      owner: task.ownerId
        ? {
            id: task.ownerId,
            name: ownerName,
            email: task.owner?.email || '',
          }
        : null,
      assignedBy: task.assignedById
        ? {
            id: task.assignedById,
            name: assignedByName,
            email: task.assignedBy?.email || '',
          }
        : null,
      approvedBy: task.approvedById
        ? {
            id: task.approvedById,
            name: approvedByName,
            email: task.approvedBy?.email || '',
          }
        : null,
      status: instance.status,
      completionPercent: instance.completionPercent,
      scheduledFor: instance.scheduledFor.toISOString(),
      dueAt: instance.dueAt.toISOString(),
      dueDate: instance.dueAt.toISOString(),
      completedAt: instance.completedAt
        ? instance.completedAt.toISOString()
        : null,
      completionNote: instance.completionNote ?? task.completionNote ?? null,
      completionAttachmentUrl:
        instance.completionAttachmentUrl ??
        task.completionAttachmentUrl ??
        null,
      completionAttachmentName:
        instance.completionAttachmentName ??
        task.completionAttachmentName ??
        null,
      comments: (instance.comments ?? []).map((comment: any) =>
        this.serializeTaskInstanceComment(comment),
      ),
      events,
      requiresCompletionDocument:
        instance.requiresDocumentSnapshot ??
        task.requiresCompletionDocument ??
        false,
      completionDocumentName:
        instance.documentNameSnapshot === undefined
          ? (task.completionDocumentName ?? null)
          : instance.documentNameSnapshot,
      wasOverdue,
      isOverdue:
        instance.dueAt.getTime() < Date.now() &&
        (!nonOverdueStatuses.has(instance.status) ||
          instance.status === APPROVAL_PENDING_STATUS),
      taskCreatedAt: task.createdAt.toISOString(),
      taskUpdatedAt: task.updatedAt.toISOString(),
      instanceCreatedAt: instance.createdAt.toISOString(),
      instanceUpdatedAt: instance.updatedAt.toISOString(),
      isAdhoc: task.isAdhoc,
      taskCategory: resolveTaskCategory(task),
      acknowledgedAt: task.acknowledgedAt
        ? task.acknowledgedAt.toISOString()
        : null,
      priority: task.priority,
      department: task.department
        ? {
            id: task.department.id,
            name: task.department.name,
          }
        : null,
      activity: task.activity
        ? {
            id: task.activity.id,
            name: task.activity.name,
            code: task.activity.code,
            frequency: task.activity.frequency,
            status: task.activity.status,
            parentActivities: task.activity.parentActivity
              ? [
                  {
                    id: task.activity.parentActivity.id,
                    name: task.activity.parentActivity.name,
                    code: task.activity.parentActivity.code,
                    frequency: task.activity.parentActivity.frequency,
                    status: task.activity.parentActivity.status,
                  },
                ]
              : [],
            parentActivityIds: task.activity.parentActivityId
              ? [task.activity.parentActivityId]
              : [],
          }
        : null,
    };
  }
  async getTaskDefinitionDetail(
    user: UserPayload,
    taskId: string,
    rawPage?: string,
    rawStatus?: string,
    rawDate?: string,
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, owner: { organizationId: user.organizationId } },
      include: {
        owner: true,
        assignedBy: true,
        approvedBy: true,
        activity: true,
      },
    });
    if (!task) throw new NotFoundException('Task not found');
    const allowed =
      this.getDwmsRole(user.roleLevel) === 'MANAGEMENT' ||
      [task.ownerId, task.assignedById, task.approvedById].includes(
        employee.id,
      ) ||
      (await this.isSuperior(employee.id, task.ownerId, user.organizationId));
    if (!allowed) throw new NotFoundException('Task not found');
    const status = rawStatus?.trim().toUpperCase();
    if (status && !Object.values(TaskStatus).includes(status as TaskStatus))
      throw new BadRequestException('Invalid task status');
    const pageNumber = Number(rawPage) || 1;
    const page = Number.isFinite(pageNumber)
      ? Math.max(1, Math.floor(pageNumber))
      : 1;
    const limit = 20;
    const organizationTimeZone = await this.getOrganizationTimeZone(
      user.organizationId,
    );
    const selectedDate = parseDateOnly(rawDate);
    if (rawDate && !selectedDate)
      throw new BadRequestException('Invalid instance date');
    const where = {
      taskId,
      ...(status ? { status: status as TaskStatus } : {}),
      ...(selectedDate
        ? {
            scheduledFor: {
              gte: startOfDayInTimeZone(selectedDate, organizationTimeZone),
              lte: endOfDayInTimeZone(selectedDate, organizationTimeZone),
            },
          }
        : {}),
    };
    const [instances, total] = await Promise.all([
      this.prisma.taskInstance.findMany({
        where,
        orderBy: [{ scheduledFor: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.taskInstance.count({ where }),
    ]);
    const person = (value: typeof task.owner | null) =>
      value
        ? { id: value.id, name: `${value.firstName} ${value.lastName}`.trim() }
        : null;
    return {
      task: {
        taskId: task.id,
        title: task.title,
        description: task.description,
        frequency: task.frequency,
        isActive: task.isActive,
        owner: person(task.owner),
        assignedBy: person(task.assignedBy),
        approvedBy: person(task.approvedBy),
        activity: task.activity ? { code: task.activity.code } : null,
      },
      organizationTimeZone,
      instances: instances.map((instance) => ({
        instanceId: instance.id,
        title: instance.titleSnapshot,
        scheduledFor: instance.scheduledFor.toISOString(),
        dueAt: instance.dueAt.toISOString(),
        status: instance.status,
        completionPercent: instance.completionPercent,
        completedAt: instance.completedAt?.toISOString() ?? null,
        isOverdue:
          ![TaskStatus.DONE, TaskStatus.NOT_APPLICABLE].includes(
            instance.status as 'DONE' | 'NOT_APPLICABLE',
          ) && instance.dueAt < new Date(),
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getMyDwmsTaskInstanceDetail(user: UserPayload, instanceId: string) {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const instance = await this.prisma.taskInstance.findFirst({
      where: {
        id: instanceId,
        task: {
          owner: { organizationId: user.organizationId },
        },
      },
      include: {
        owner: true,
        task: {
          include: {
            owner: true,
            assignedBy: true,
            approvedBy: true,
            department: true,
            activity: {
              include: {
                parentActivity: true,
              },
            },
          },
        },
        comments: {
          include: {
            author: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        events: {
          include: {
            actor: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        alerts: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!instance) {
      throw new NotFoundException('Task instance not found');
    }

    const relatedTaskInstances = await this.prisma.taskInstance.findMany({
      where: {
        scheduledFor: instance.scheduledFor,
        frequency: instance.frequency,
        task: {
          activityId: { not: null },
          frequency: instance.frequency,
          owner: { organizationId: user.organizationId },
        },
      },
      select: {
        id: true,
        status: true,
        task: {
          select: {
            activityId: true,
          },
        },
      },
    });

    const hasFullTaskAccess =
      this.getDwmsRole(user.roleLevel) === 'MANAGEMENT' ||
      instance.task.ownerId === employee.id ||
      instance.task.assignedById === employee.id ||
      instance.task.approvedById === employee.id ||
      (await this.isSuperior(
        employee.id,
        instance.ownerId ?? instance.task.ownerId,
        user.organizationId,
      ));
    const organizationTimeZone = await this.getOrganizationTimeZone(
      user.organizationId,
    );
    const serializedTask = {
      ...this.serializeTaskInstance(instance.task, instance),
      organizationTimeZone,
    };
    const visibleTask = hasFullTaskAccess
      ? serializedTask
      : {
          ...serializedTask,
          description: null,
          completionNote: null,
          completionAttachmentUrl: null,
          completionAttachmentName: null,
          comments: [],
          events: [],
          requiresCompletionDocument: false,
          completionDocumentName: null,
        };

    return {
      access: hasFullTaskAccess ? 'full' : 'relation',
      task: visibleTask,
      relatedTaskInstances: relatedTaskInstances
        .filter((item) => item.task.activityId)
        .map((item) => ({
          activityId: item.task.activityId,
          instanceId: item.id,
          status: item.status,
        })),
      instance: {
        id: instance.id,
        status: instance.status,
        completionPercent: instance.completionPercent,
        scheduledFor: instance.scheduledFor.toISOString(),
        dueAt: instance.dueAt.toISOString(),
        completedAt: instance.completedAt
          ? instance.completedAt.toISOString()
          : null,
      },
      comments: hasFullTaskAccess
        ? instance.comments.map((comment) =>
            this.serializeTaskInstanceComment(comment),
          )
        : [],
      events: hasFullTaskAccess
        ? this.serializeTaskInstanceHistory(instance)
        : [],
      alerts: hasFullTaskAccess
        ? instance.alerts.map((alert) => ({
            id: alert.id,
            title: alert.title,
            description: alert.description,
            isAbnormality: alert.isAbnormality,
            raiseCount: alert.raiseCount,
            severity: alert.severity,
            createdAt: alert.createdAt.toISOString(),
          }))
        : [],
    };
  }
  private async assertTaskCanBeCompletedNow(
    instance: {
      taskId: string;
      frequency: TaskFrequency;
      scheduledFor: Date;
      dueAt: Date;
    },
    organizationId: string,
  ) {
    const timeZone = await this.getOrganizationTimeZone(organizationId);
    const definition = await this.prisma.task.findUnique({
      where: { id: instance.taskId },
      select: { recurrenceUnit: true },
    });
    const windowStart = definition?.recurrenceUnit
      ? startOfDayInTimeZone(instance.scheduledFor, timeZone)
      : getCompletionWindowStart(
          instance.frequency,
          instance.scheduledFor,
          timeZone,
        );

    if (!windowStart) return;

    const now = new Date();
    if (now >= windowStart && now <= instance.dueAt) return;

    const windowLabel = definition?.recurrenceUnit
      ? 'day'
      : getCompletionWindowLabel(instance.frequency);
    throw new BadRequestException(
      `This ${instance.frequency.toLowerCase()} task can only be completed in its scheduled ${windowLabel}, from ${windowStart.toISOString()} until ${instance.dueAt.toISOString()}.`,
    );
  }
  async getMyDwmsTasks(
    user: UserPayload,
    rawFrequency?: string,
    rawDate?: string,
    rawScope?: string,
    rawPage?: string,
    rawLimit?: string,
    rawSource?: string,
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);

    const frequency = parseTaskFrequency(rawFrequency);
    if (rawFrequency && !frequency) {
      throw new BadRequestException('Invalid frequency');
    }

    const timeZone = await this.getOrganizationTimeZone(user.organizationId);
    if (rawDate && !parseDateOnly(rawDate)) {
      throw new BadRequestException('Invalid date');
    }
    const referenceDate =
      parseDateOnly(rawDate) ?? getCurrentUtcDateInTimeZone(timeZone);
    const scope = rawScope?.trim().toLowerCase() ?? null;
    const source = rawSource?.trim().toLowerCase() ?? null;
    if (source && !['routine', 'assigned'].includes(source)) {
      throw new BadRequestException('Invalid task source');
    }
    const sourceTaskWhere =
      source === 'routine'
        ? { activityId: { not: null }, assignedById: null }
        : source === 'assigned'
          ? { assignedById: { not: null } }
          : null;
    const sourceWhere = sourceTaskWhere ? { task: sourceTaskWhere } : {};
    if (
      scope &&
      ![
        'scheduled',
        'future',
        'not_acknowledged',
        'pending',
        'overdue',
        'approval_pending',
        'completed',
      ].includes(scope)
    ) {
      throw new BadRequestException('Invalid task scope');
    }
    const parsedPage = Number(rawPage ?? 1);
    const parsedLimit = Number(rawLimit ?? 20);
    const page = Number.isFinite(parsedPage)
      ? Math.max(1, Math.trunc(parsedPage))
      : 1;
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(100, Math.max(1, Math.trunc(parsedLimit)))
      : 20;

    const taskInclude = {
      owner: true,
      assignedBy: true,
      department: true,
      approvedBy: true,
      activity: {
        include: {
          parentActivity: true,
        },
      },
    };
    const instanceListInclude = {
      task: {
        include: taskInclude,
      },
      events: {
        where: { type: 'MARKED_OVERDUE' },
        select: { id: true, type: true, createdAt: true },
      },
      alerts: {
        where: { type: AlertType.DELAY },
        select: { id: true, type: true },
      },
    };

    let allTaskInstances: Array<{ task: any; instance: any }>;
    let total = 0;

    const terminalStatusExclusions = [
      TaskStatus.DONE,
      TaskStatus.NOT_APPLICABLE,
      APPROVAL_PENDING_STATUS,
    ];
    const futureStatusExclusions = [
      ...terminalStatusExclusions,
      TaskStatus.OVERDUE,
    ];
    const pagedScope =
      scope === 'future' ||
      scope === 'not_acknowledged' ||
      scope === 'pending' ||
      scope === 'overdue' ||
      scope === 'approval_pending' ||
      scope === 'completed';

    if (scope === 'scheduled') {
      const scheduledThrough = new Date(referenceDate);
      scheduledThrough.setUTCDate(
        scheduledThrough.getUTCDate() + TASK_INSTANCE_GENERATION_DAYS,
      );
      const instances = await this.prisma.taskInstance.findMany({
        where: {
          ownerId: employee.id,
          scheduledFor: { gte: referenceDate, lt: scheduledThrough },
          ...sourceWhere,
          ...(frequency ? { frequency } : {}),
        },
        include: instanceListInclude,
        orderBy: [
          { scheduledFor: 'asc' },
          { dueAt: 'asc' },
          { createdAt: 'asc' },
        ],
      });
      allTaskInstances = instances.map((instance) => ({
        task: instance.task,
        instance,
      }));
      total = instances.length;
    } else if (
      scope === 'future' ||
      scope === 'not_acknowledged' ||
      scope === 'pending'
    ) {
      const routinePending = source === 'routine' && scope === 'pending';
      const futureWhere = {
        ownerId: employee.id,
        ...(routinePending
          ? getCurrentRoutinePeriodWhere(referenceDate)
          : { scheduledFor: { gte: referenceDate } }),
        ...sourceWhere,
        dueAt: { gte: new Date() },
        status: { notIn: futureStatusExclusions },
        ...(frequency ? { frequency } : {}),
        ...(scope === 'not_acknowledged'
          ? { task: { ...sourceTaskWhere, acknowledgedAt: null } }
          : scope === 'pending' && !routinePending
            ? { task: { ...sourceTaskWhere, acknowledgedAt: { not: null } } }
            : {}),
      };
      const [instances, futureTotal] = await Promise.all([
        this.prisma.taskInstance.findMany({
          where: futureWhere,
          include: instanceListInclude,
          orderBy: [
            { scheduledFor: 'asc' },
            { dueAt: 'asc' },
            { createdAt: 'asc' },
          ],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.taskInstance.count({ where: futureWhere }),
      ]);
      allTaskInstances = instances.map((instance) => ({
        task: instance.task,
        instance,
      }));
      total = futureTotal;
    } else if (scope === 'overdue') {
      const overdueWhere = {
        ownerId: employee.id,
        dueAt: { lt: new Date() },
        ...sourceWhere,
        status: { notIn: [TaskStatus.DONE, TaskStatus.NOT_APPLICABLE] },
        ...(frequency ? { frequency } : {}),
      };
      const [instances, overdueTotal] = await Promise.all([
        this.prisma.taskInstance.findMany({
          where: overdueWhere,
          include: instanceListInclude,
          orderBy: [{ dueAt: 'desc' }, { createdAt: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.taskInstance.count({ where: overdueWhere }),
      ]);
      allTaskInstances = instances.map((instance) => ({
        task: instance.task,
        instance,
      }));
      total = overdueTotal;
    } else if (scope === 'approval_pending') {
      const approvalPendingWhere = {
        ownerId: employee.id,
        status: APPROVAL_PENDING_STATUS,
        ...sourceWhere,
        ...(frequency ? { frequency } : {}),
      };
      const [instances, approvalPendingTotal] = await Promise.all([
        this.prisma.taskInstance.findMany({
          where: approvalPendingWhere,
          include: instanceListInclude,
          orderBy: [
            { completedAt: 'desc' },
            { dueAt: 'desc' },
            { createdAt: 'desc' },
          ],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.taskInstance.count({ where: approvalPendingWhere }),
      ]);
      allTaskInstances = instances.map((instance) => ({
        task: instance.task,
        instance,
      }));
      total = approvalPendingTotal;
    } else if (scope === 'completed') {
      const completedThrough = endOfDayInTimeZone(referenceDate, timeZone);
      const completedWhere = {
        ownerId: employee.id,
        status: TaskStatus.DONE,
        ...sourceWhere,
        completedAt: { lte: completedThrough },
        ...(frequency ? { frequency } : {}),
      };
      const [completedInstances, completedTotal] = await Promise.all([
        this.prisma.taskInstance.findMany({
          where: completedWhere,
          include: instanceListInclude,
          orderBy: [
            { completedAt: 'desc' },
            { dueAt: 'desc' },
            { createdAt: 'desc' },
          ],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.taskInstance.count({ where: completedWhere }),
      ]);

      allTaskInstances = completedInstances.map((instance) => ({
        task: instance.task,
        instance,
      }));
      total = completedTotal;
    } else {
      const instances = await this.prisma.taskInstance.findMany({
        where: {
          ownerId: employee.id,
          scheduledFor: referenceDate,
          ...sourceWhere,
          ...(frequency ? { frequency } : {}),
        },
        include: instanceListInclude,
        orderBy: [
          { scheduledFor: 'asc' },
          { dueAt: 'asc' },
          { createdAt: 'asc' },
        ],
      });
      allTaskInstances = instances.map((instance) => ({
        task: instance.task,
        instance,
      }));
      total = instances.length;
    }

    const parentActivityIds = [
      ...new Set(
        allTaskInstances
          .map(({ task }) => task.activity?.parentActivityId as string | null)
          .filter((id): id is string => !!id),
      ),
    ];
    const scheduledDates = [
      ...new Set(
        allTaskInstances.map(({ instance }) =>
          instance.scheduledFor.toISOString(),
        ),
      ),
    ].map((value) => new Date(value));
    const completedParentInstances =
      parentActivityIds.length > 0 && scheduledDates.length > 0
        ? await this.prisma.taskInstance.findMany({
            where: {
              scheduledFor: { in: scheduledDates },
              status: TaskStatus.DONE,
              task: {
                activityId: { in: parentActivityIds },
                owner: { organizationId: user.organizationId },
              },
            },
            select: {
              scheduledFor: true,
              frequency: true,
              task: { select: { activityId: true } },
            },
          })
        : [];
    const completedParentKeys = new Set(
      completedParentInstances.map(
        (instance) =>
          `${instance.task.activityId}|${instance.frequency}|${instance.scheduledFor.toISOString()}`,
      ),
    );

    const serializedTaskInstances = allTaskInstances.map(
      ({ task, instance }) => {
        const parentActivity = task.activity?.parentActivity;
        const parentKey = parentActivity
          ? `${parentActivity.id}|${instance.frequency}|${instance.scheduledFor.toISOString()}`
          : null;
        const prerequisiteBlocked =
          !!parentActivity &&
          !!parentKey &&
          !completedParentKeys.has(parentKey);

        return {
          ...this.serializeTaskInstance(task, instance),
          organizationTimeZone: timeZone,
          prerequisiteBlocked,
          prerequisiteActivityNames: prerequisiteBlocked
            ? [parentActivity.name]
            : [],
        };
      },
    );

    return {
      date: toIsoDate(referenceDate),
      organizationTimeZone: timeZone,
      frequency: frequency ?? null,
      scope: scope ?? null,
      source,
      count: total,
      tasks: serializedTaskInstances,
      pagination: {
        page: pagedScope ? page : 1,
        limit: pagedScope ? limit : total,
        total,
        pages: pagedScope ? Math.ceil(total / limit) : total > 0 ? 1 : 0,
      },
    };
  }

  async getMyDwmsTaskSummary(
    user: UserPayload,
    rawDate?: string,
    rawSource?: string,
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);

    const timeZone = await this.getOrganizationTimeZone(user.organizationId);
    if (rawDate && !parseDateOnly(rawDate)) {
      throw new BadRequestException('Invalid date');
    }
    const referenceDate =
      parseDateOnly(rawDate) ?? getCurrentUtcDateInTimeZone(timeZone);
    const source = rawSource?.trim().toLowerCase() ?? null;
    if (source && !['routine', 'assigned'].includes(source)) {
      throw new BadRequestException('Invalid task source');
    }
    const sourceTaskWhere =
      source === 'routine'
        ? { activityId: { not: null }, assignedById: null }
        : source === 'assigned'
          ? { assignedById: { not: null } }
          : null;
    const sourceWhere = sourceTaskWhere ? { task: sourceTaskWhere } : {};

    const now = new Date();
    const terminalStatusExclusions = [
      TaskStatus.DONE,
      TaskStatus.NOT_APPLICABLE,
      APPROVAL_PENDING_STATUS,
    ];
    const futureStatusExclusions = [
      ...terminalStatusExclusions,
      TaskStatus.OVERDUE,
    ];
    const futureWhere = {
      ownerId: employee.id,
      scheduledFor: { gte: referenceDate },
      ...sourceWhere,
      dueAt: { gte: now },
      status: { notIn: futureStatusExclusions },
    };
    const [all, overdue, approvalPending, completed, notAcknowledged, pending] =
      await Promise.all([
        this.prisma.taskInstance.count({ where: futureWhere }),
        this.prisma.taskInstance.count({
          where: {
            ownerId: employee.id,
            dueAt: { lt: now },
            ...sourceWhere,
            status: { notIn: [TaskStatus.DONE, TaskStatus.NOT_APPLICABLE] },
          },
        }),
        this.prisma.taskInstance.count({
          where: {
            ownerId: employee.id,
            status: APPROVAL_PENDING_STATUS,
            ...sourceWhere,
          },
        }),
        this.prisma.taskInstance.count({
          where: {
            ownerId: employee.id,
            status: TaskStatus.DONE,
            ...sourceWhere,
          },
        }),
        this.prisma.taskInstance.count({
          where: {
            ...futureWhere,
            task: { ...sourceTaskWhere, acknowledgedAt: null },
          },
        }),
        this.prisma.taskInstance.count({
          where:
            source === 'routine'
              ? {
                  ownerId: employee.id,
                  ...sourceWhere,
                  dueAt: { gte: now },
                  status: { notIn: futureStatusExclusions },
                  ...getCurrentRoutinePeriodWhere(referenceDate),
                }
              : {
                  ...futureWhere,
                  task: { ...sourceTaskWhere, acknowledgedAt: { not: null } },
                },
        }),
      ]);

    return {
      date: toIsoDate(referenceDate),
      total: all,
      done: completed,
      pending,
      overdue,
      upcoming: all,
      tabs: {
        all,
        overdue,
        approvalPending,
        completed,
        notAcknowledged,
        pending,
      },
    };
  }

  async updateMyDwmsTaskStatus(
    user: UserPayload,
    instanceId: string,
    dto: UpdateProgressDto,
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const { status, completionPercent } = dto;

    const existingInstance = await this.prisma.taskInstance.findFirst({
      where: {
        id: instanceId,
        ownerId: employee.id,
      },
      include: {
        task: true,
      },
    });

    if (!existingInstance) {
      throw new NotFoundException('Task instance not found');
    }

    const task = await this.prisma.task.findUnique({
      where: { id: existingInstance.taskId },
      select: {
        id: true,
        title: true,
        frequency: true,
        approvedById: true,
        assignedById: true,
        requiresCompletionDocument: true,
        completionDocumentName: true,
        approvedBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        assignedBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const resolvedCompletionPercent = resolveTaskProgress(
      existingInstance.status,
      status,
      completionPercent,
    );

    const isOverdue = this.isInstanceOverdue(existingInstance);
    const approvalRecipientId = this.resolveCompletionApprovalRecipientId({
      task,
      ownerReportingManagerId: employee.reportingManagerId,
      isOverdue,
    });
    const effectiveStatus =
      status === TaskStatus.DONE && approvalRecipientId
        ? APPROVAL_PENDING_STATUS
        : status;

    if (
      existingInstance.status === TaskStatus.OVERDUE &&
      effectiveStatus !== TaskStatus.DONE &&
      effectiveStatus !== APPROVAL_PENDING_STATUS
    ) {
      throw new BadRequestException(
        'Overdue tasks can only be completed or submitted for approval',
      );
    }

    if (completedStatuses.has(effectiveStatus) && !isOverdue) {
      await this.assertTaskCanBeCompletedNow(
        existingInstance,
        user.organizationId,
      );
    }

    await this.assertParentActivitiesDoneBeforeStatusChange(
      existingInstance,
      effectiveStatus,
    );

    const completedAt = completedStatuses.has(effectiveStatus)
      ? new Date()
      : null;
    const shouldCaptureAttachment =
      status === TaskStatus.DONE || effectiveStatus === APPROVAL_PENDING_STATUS;

    if (
      shouldCaptureAttachment &&
      (existingInstance.requiresDocumentSnapshot ??
        task.requiresCompletionDocument) &&
      !dto.completionAttachmentUrl?.trim()
    ) {
      throw new BadRequestException(
        'Completion document is required for this task',
      );
    }
    const updatedInstance = await this.prisma.taskInstance
      .update({
        where: {
          id: existingInstance.id,
          status: existingInstance.status,
          updatedAt: existingInstance.updatedAt,
        },
        data: {
          status: effectiveStatus,
          completionPercent: resolvedCompletionPercent,
          completionNote: shouldCaptureAttachment
            ? (dto.completionNote ?? null)
            : existingInstance.completionNote,
          completionAttachmentUrl: shouldCaptureAttachment
            ? (dto.completionAttachmentUrl ?? null)
            : existingInstance.completionAttachmentUrl,
          completionAttachmentName: shouldCaptureAttachment
            ? (dto.completionAttachmentName ?? null)
            : existingInstance.completionAttachmentName,
          completedAt,
        },
      })
      .catch(rethrowTaskConflict);

    await this.recordTaskInstanceEvent({
      taskInstanceId: updatedInstance.id,
      actorId: employee.id,
      type:
        effectiveStatus === APPROVAL_PENDING_STATUS
          ? 'SUBMITTED_FOR_APPROVAL'
          : 'STATUS_CHANGED',
      fromStatus: existingInstance.status,
      toStatus: effectiveStatus,
      note: dto.completionNote ?? null,
      attachmentUrl: dto.completionAttachmentUrl ?? null,
      attachmentName: dto.completionAttachmentName ?? null,
    });

    if (effectiveStatus === APPROVAL_PENDING_STATUS && approvalRecipientId) {
      await this.notifications.create({
        employeeId: approvalRecipientId,
        type: NotificationType.ACTION_REQUIRED,
        module: 'DWMS',
        title: 'Task Approval Pending',
        message: `${employee.firstName} ${employee.lastName} submitted "${task.title}" for your approval.`,
        actionUrl: '/dwms/approvalTasks',
      });
    }

    return {
      message: 'Task status updated',
      task,
      instance: {
        id: updatedInstance.id,
        status: updatedInstance.status,
        completionPercent: updatedInstance.completionPercent,
        completedAt: updatedInstance.completedAt
          ? updatedInstance.completedAt.toISOString()
          : null,
        scheduledFor: updatedInstance.scheduledFor.toISOString(),
        dueAt: updatedInstance.dueAt.toISOString(),
      },
    };
  }

  private getGenerationDates(startDate: Date, days: number) {
    return Array.from({ length: Math.max(1, days) }, (_, index) => {
      const date = new Date(startDate);
      date.setUTCDate(date.getUTCDate() + index);
      return toUtcDateOnly(date);
    });
  }

  private async generateInstancesForTask(
    task: OfficeScheduledTask,
    startDate: Date,
    days: number,
    timeZone: string,
    organizationId?: string | null,
  ) {
    const dates = this.getGenerationDates(startDate, days);
    const resolvedOrganizationId =
      organizationId ?? (await this.getTaskOrganizationId(task));
    if (!resolvedOrganizationId) return 0;

    let createdOrEnsured = 0;
    for (const date of dates) {
      const scheduledFor = await this.getOfficeScheduledForTaskDate(
        task,
        date,
        resolvedOrganizationId,
      );
      if (!scheduledFor) continue;

      const instance = await this.ensureTaskInstance(
        task,
        scheduledFor,
        timeZone,
      );
      if (!instance) continue;
      createdOrEnsured += 1;
    }

    return createdOrEnsured;
  }

  protected async generateUpcomingInstancesForTaskId(
    taskId: string,
    organizationId: string,
  ) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task || !task.isActive) return 0;
    const timeZone = await this.getOrganizationTimeZone(organizationId);
    return this.generateInstancesForTask(
      task,
      getCurrentUtcDateInTimeZone(timeZone),
      TASK_INSTANCE_GENERATION_DAYS,
      timeZone,
      organizationId,
    );
  }

  // Used by DwmsTaskBridge so a source-linked task reaches the owner's list immediately. A planned
  // task's single instance is ensured on its due date even when that is past or beyond the
  // generation window, so an overdue Kaizen/SGA item still shows up.
  async refreshTaskInstances(taskId: string, organizationId: string) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task || !task.isActive) return 0;
    if (!isPlannedTaskFrequency(task.frequency)) {
      return this.generateUpcomingInstancesForTaskId(taskId, organizationId);
    }
    if (!task.dueDate) return 0;
    const timeZone = await this.getOrganizationTimeZone(organizationId);
    const instance = await this.ensureTaskInstance(
      task,
      toUtcDateOnly(task.dueDate),
      timeZone,
    );
    return instance ? 1 : 0;
  }

  async generateUpcomingTaskInstances(days = TASK_INSTANCE_GENERATION_DAYS) {
    const tasks = await this.prisma.task.findMany({
      where: {
        isActive: true,
        owner: { organization: { status: 'ACTIVE', modules: { has: 'DWMS' } } },
        status: { notIn: nonOverdueStatusValues },
      },
      include: { owner: { select: { organizationId: true } } },
    });

    let total = 0;
    for (const task of tasks) {
      const timeZone = await this.getOrganizationTimeZone(
        task.owner.organizationId,
      );
      total += await this.generateInstancesForTask(
        task,
        getCurrentUtcDateInTimeZone(timeZone),
        days,
        timeZone,
        task.owner.organizationId,
      );
    }

    return { tasks: tasks.length, instances: total };
  }

  async getTaskInstanceWithComments(instanceId: string) {
    return this.prisma.taskInstance.findUniqueOrThrow({
      where: { id: instanceId },
      include: {
        comments: {
          include: {
            author: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        events: {
          include: {
            actor: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        alerts: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  async addMyDwmsTaskComment(
    user: UserPayload,
    instanceId: string,
    dto: CreateTaskInstanceCommentDto,
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const comment = dto.comment.trim();

    if (!comment) {
      throw new BadRequestException('Comment is required');
    }

    const reporteeIds = await this.listReporteeIdsRecursive(
      employee.id,
      user.organizationId,
    );
    const instance = await this.prisma.taskInstance.findFirst({
      where: {
        id: instanceId,
        ...(this.getDwmsRole(user.roleLevel) === 'MANAGEMENT'
          ? {}
          : {
              OR: [
                { ownerId: { in: reporteeIds } },
                {
                  task: {
                    OR: [
                      { ownerId: employee.id },
                      { assignedById: employee.id },
                      { approvedById: employee.id },
                    ],
                  },
                },
              ],
            }),
        task: {
          owner: { organizationId: user.organizationId },
        },
      },
    });

    if (!instance) {
      throw new NotFoundException('Task instance not found');
    }

    const created = await this.prisma.taskInstanceComment.create({
      data: {
        taskInstanceId: instance.id,
        authorId: employee.id,
        comment,
      },
      include: {
        author: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    await this.recordTaskInstanceEvent({
      taskInstanceId: instance.id,
      actorId: employee.id,
      type: 'COMMENT_ADDED',
      note: comment,
    });

    return {
      message: 'Comment added',
      comment: {
        id: created.id,
        comment: created.comment,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
        author: {
          id: created.author.id,
          name: `${created.author.firstName} ${created.author.lastName}`.trim(),
          email: created.author.email,
        },
      },
    };
  }

  // Checks shared by creating and editing an assigned task. When editing, `previous` holds the
  // task's current values: a due date or start date that is unchanged may already be in the past,
  // and the assignee, approver and backup owner are only re-checked when they change.
  private async validateAssignedTaskInput(
    user: UserPayload,
    dto: CreateAssignedTaskDto,
    options: {
      systemGenerated?: boolean;
      previous?: {
        dueDate: Date | null;
        ownerId: string | null;
        approvedById: string | null;
        backupOwnerId: string | null;
      };
    } = {},
  ) {
    const previous = options.previous;
    const title = dto.title?.trim();
    if (!title) throw new BadRequestException('Task title is required');

    if (dto.priority === Priority.LOW) {
      throw new BadRequestException('RTW tasks cannot have low priority');
    }

    let structuredRecurrence: StructuredRecurrence | null = null;
    if (dto.schedule) {
      try {
        structuredRecurrence = parseStructuredRecurrence(dto.schedule);
      } catch (error) {
        throw new BadRequestException((error as Error).message);
      }
    }
    const frequency = structuredRecurrence
      ? recurrenceFrequency(
          structuredRecurrence.unit,
          structuredRecurrence.interval,
        )
      : (dto.frequency ?? TaskFrequency.PLANNED);
    if (String(frequency) === 'EVERY_5_MINUTES') {
      throw new BadRequestException(
        'Every 5 minutes task frequency is no longer supported',
      );
    }
    const isPlanned = frequency === TaskFrequency.PLANNED;
    let dueDate: Date | null = null;

    if (isPlanned) {
      if (!dto.dueDate) {
        throw new BadRequestException('Due date is required for planned tasks');
      }

      const selectedDate = parseDateOnly(dto.dueDate.slice(0, 10));
      if (!selectedDate) {
        throw new BadRequestException('Due date must be a valid date');
      }

      const unchanged =
        !!previous?.dueDate &&
        toUtcDateOnly(previous.dueDate).getTime() === selectedDate.getTime();
      if (!unchanged) {
        const timeZone = await this.getOrganizationTimeZone(
          user.organizationId,
        );
        const today = getCurrentUtcDateInTimeZone(timeZone);
        if (selectedDate < today) {
          throw new BadRequestException('Due date cannot be in the past');
        }
        await this.assertDueDateIsOfficeOpen(
          user.organizationId,
          dto.dueDate.slice(0, 10),
        );
      }
      dueDate = selectedDate;
    }

    const ownerEmployee = await this.prisma.employee.findFirst({
      where: { id: dto.assignedToId, organizationId: user.organizationId },
    });
    if (!ownerEmployee) {
      throw new BadRequestException('Assignee not found');
    }

    const isDailyOrWeekly =
      frequency === TaskFrequency.DAILY || frequency === TaskFrequency.WEEKLY;
    const backupOwnerId = isDailyOrWeekly ? (dto.backupOwnerId ?? null) : null;
    const ownerChanged = !previous || previous.ownerId !== dto.assignedToId;
    const backupChanged =
      !!backupOwnerId && (!previous || previous.backupOwnerId !== backupOwnerId);

    let assignees: { id: string }[] = [];
    if (ownerChanged || backupChanged) {
      ({ users: assignees } = options.systemGenerated
        ? { users: [{ id: dto.assignedToId }] }
        : await this.listReportees(user));
    }
    if (
      ownerChanged &&
      !assignees.some((candidate) => candidate.id === dto.assignedToId)
    ) {
      throw new ForbiddenException('You cannot assign tasks to this employee');
    }

    const approvedById = dto.approvedById ?? null;
    if (
      approvedById &&
      (ownerChanged || !previous || previous.approvedById !== approvedById)
    ) {
      await this.validateDwmsEmployee(
        approvedById,
        user.organizationId,
        'Approver must belong to the current organization',
      );
      const { users: approvers } = await this.listApproverCandidates(
        user,
        dto.assignedToId,
      );
      if (!approvers.some((candidate) => candidate.id === approvedById)) {
        throw new BadRequestException(
          'Select an eligible approver for this assignee',
        );
      }
    }

    if (backupChanged) {
      await this.validateDwmsEmployee(
        backupOwnerId,
        user.organizationId,
        'Backup owner must belong to the current organization',
      );
      if (!assignees.some((candidate) => candidate.id === backupOwnerId)) {
        throw new ForbiddenException(
          'You cannot assign tasks to this backup owner',
        );
      }
    }
    const requiresCompletionDocument = dto.requiresCompletionDocument ?? false;
    const completionDocumentName = dto.completionDocumentName?.trim() ?? '';

    if (requiresCompletionDocument && !completionDocumentName) {
      throw new BadRequestException(
        'Document name is required when completion document is required',
      );
    }

    return {
      title,
      frequency,
      structuredRecurrence,
      dueDate,
      ownerEmployee,
      approvedById,
      backupOwnerId,
      requiresCompletionDocument,
      completionDocumentName,
    };
  }

  async createAssignedTask(
    user: UserPayload,
    dto: CreateAssignedTaskInput,
    options: { notifyAssignee?: boolean; systemGenerated?: boolean } = {},
  ) {
    const employee = options.systemGenerated
      ? null
      : await this.getEmployee(user.userId, user.organizationId);

    const {
      title,
      frequency,
      structuredRecurrence,
      dueDate,
      ownerEmployee,
      backupOwnerId,
      requiresCompletionDocument,
      completionDocumentName,
    } = await this.validateAssignedTaskInput(user, dto, {
      systemGenerated: options.systemGenerated,
    });

    const activity = dto.activityId
      ? await this.prisma.activity.findFirst({
          where: { id: dto.activityId, organizationId: user.organizationId },
          select: { id: true, frequency: true, mainDepartmentId: true },
        })
      : null;
    if (dto.activityId && !activity) {
      throw new BadRequestException(
        'Activity must belong to the current organization',
      );
    }

    const ownerName =
      `${ownerEmployee.firstName} ${ownerEmployee.lastName}`.trim();
    const assignedByName = options.systemGenerated
      ? null
      : `${employee!.firstName} ${employee!.lastName}`.trim();

    const task = await this.prisma.task.create({
      data: {
        title,
        description: dto.description ?? null,
        ownerId: dto.assignedToId,
        assignedById: options.systemGenerated ? null : employee!.id,
        ownerName,
        assignedByName,
        frequency,
        recurrenceUnit: structuredRecurrence?.unit ?? null,
        recurrenceInterval: structuredRecurrence?.interval ?? null,
        recurrenceWeekdays: structuredRecurrence?.weekdays ?? [],
        recurrenceDayOfMonth: structuredRecurrence?.dayOfMonth ?? null,
        recurrenceStartsOn: structuredRecurrence?.startsOn ?? null,
        dueDate,
        priority: dto.priority ?? Priority.MEDIUM,
        isAdhoc: dto.isAdhoc ?? true,
        acknowledgedAt: dto.acknowledgeOnCreate ? new Date() : null,
        approvedById: dto.approvedById ?? null,
        backupOwnerId,
        activityId: activity?.id ?? null,
        requiresCompletionDocument,
        completionDocumentName: requiresCompletionDocument
          ? completionDocumentName
          : null,
        departmentId:
          activity?.mainDepartmentId ?? ownerEmployee.departmentId ?? null,
      },
    });

    if (activity && isRecurringTaskFrequency(frequency)) {
      await this.prisma.employeeActivityAssignment.upsert({
        where: {
          employeeId_activityId: {
            employeeId: dto.assignedToId,
            activityId: activity.id,
          },
        },
        update: {
          status: EmployeeActivityStatus.ACTIVE,
          activatedAt: new Date(),
          deactivatedAt: null,
        },
        create: {
          organizationId: user.organizationId,
          employeeId: dto.assignedToId,
          activityId: activity.id,
          status: EmployeeActivityStatus.ACTIVE,
          activatedAt: new Date(),
        },
      });
    }
    const timeZone = await this.getOrganizationTimeZone(user.organizationId);
    await this.generateInstancesForTask(
      task,
      getCurrentUtcDateInTimeZone(timeZone),
      TASK_INSTANCE_GENERATION_DAYS,
      timeZone,
      user.organizationId,
    );

    if (options.notifyAssignee !== false) {
      await this.notifications.create({
        employeeId: dto.assignedToId,
        type: NotificationType.ACTION_REQUIRED,
        module: 'DWMS',
        title: 'New Task Assigned',
        message: `You have been assigned a new task: "${dto.title}".`,
        actionUrl: '/dwms/tasks',
      });
    }

    return { message: 'Assigned task created', task };
  }

  // Only the person who assigned a task edits it, and only until it is completed. Tasks created by
  // other modules (Kaizen, SGA, 5S) are edited at their source.
  private async findAssignedTaskForEditing(
    user: UserPayload,
    taskId: string,
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const task = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        assignedById: employee.id,
        isAdhoc: true,
        sourceModule: null,
        owner: { organizationId: user.organizationId },
      },
    });
    if (!task) throw new NotFoundException('Task not found');
    return { employee, task };
  }

  private assignedTaskLockReason(task: {
    isActive: boolean;
    status: TaskStatus;
  }): string | null {
    if (!task.isActive) return 'This task is no longer active.';
    if (task.status === TaskStatus.DONE) return "Completed tasks can't be edited.";
    if (task.status === APPROVAL_PENDING_STATUS) {
      return "Tasks waiting for approval can't be edited.";
    }
    if (task.status === TaskStatus.NOT_APPLICABLE) {
      return "Tasks marked not applicable can't be edited.";
    }
    return null;
  }

  async getAssignedTaskForEdit(user: UserPayload, taskId: string) {
    const { task } = await this.findAssignedTaskForEditing(user, taskId);
    const lockedReason = this.assignedTaskLockReason(task);
    return {
      id: task.id,
      title: task.title,
      description: task.description ?? '',
      assignedToId: task.ownerId,
      frequency: task.frequency,
      dueDate: task.dueDate ? toIsoDate(toUtcDateOnly(task.dueDate)) : null,
      schedule:
        task.recurrenceUnit && task.recurrenceStartsOn
          ? {
              kind: 'RECURRING' as const,
              startsOn: toIsoDate(toUtcDateOnly(task.recurrenceStartsOn)),
              unit: task.recurrenceUnit,
              interval: task.recurrenceInterval ?? 1,
              weekdays: (task.recurrenceWeekdays ?? []).map(
                (day) => WEEKDAY_CODES[day],
              ),
              dayOfMonth: task.recurrenceDayOfMonth ?? undefined,
            }
          : null,
      priority: task.priority,
      approvedById: task.approvedById,
      backupOwnerId: task.backupOwnerId,
      requiresCompletionDocument: task.requiresCompletionDocument,
      completionDocumentName: task.completionDocumentName ?? '',
      status: task.status,
      canEdit: lockedReason === null,
      lockedReason,
    };
  }

  async updateAssignedTask(
    user: UserPayload,
    taskId: string,
    dto: UpdateAssignedTaskDto,
  ) {
    const { employee, task } = await this.findAssignedTaskForEditing(
      user,
      taskId,
    );
    const lockedReason = this.assignedTaskLockReason(task);
    if (lockedReason) throw new BadRequestException(lockedReason);

    const {
      title,
      frequency,
      structuredRecurrence,
      dueDate,
      ownerEmployee,
      approvedById,
      backupOwnerId,
      requiresCompletionDocument,
      completionDocumentName,
    } = await this.validateAssignedTaskInput(user, dto, {
      previous: {
        dueDate: task.dueDate,
        ownerId: task.ownerId,
        approvedById: task.approvedById,
        backupOwnerId: task.backupOwnerId,
      },
    });

    const description = dto.description?.trim() || null;
    const ownerChanged = task.ownerId !== dto.assignedToId;
    const wasPlanned = isPlannedTaskFrequency(task.frequency);
    const isPlanned = isPlannedTaskFrequency(frequency);
    const priority = dto.priority ?? task.priority;
    const timeZone = await this.getOrganizationTimeZone(user.organizationId);
    const today = getCurrentUtcDateInTimeZone(timeZone);
    const sameDate = (a: Date | null, b: Date | null) =>
      (a ? toUtcDateOnly(a).getTime() : null) ===
      (b ? toUtcDateOnly(b).getTime() : null);
    const sameSchedule =
      task.frequency === frequency &&
      sameDate(task.dueDate, dueDate) &&
      task.recurrenceUnit === (structuredRecurrence?.unit ?? null) &&
      task.recurrenceInterval === (structuredRecurrence?.interval ?? null) &&
      (task.recurrenceWeekdays ?? []).join(',') ===
        (structuredRecurrence?.weekdays ?? []).join(',') &&
      task.recurrenceDayOfMonth ===
        (structuredRecurrence?.dayOfMonth ?? null) &&
      sameDate(
        task.recurrenceStartsOn,
        structuredRecurrence?.startsOn ?? null,
      );

    const changes: string[] = [];
    if (task.title !== title || (task.description ?? null) !== description) {
      changes.push('details');
    }
    if (!sameSchedule) changes.push(isPlanned ? 'due date' : 'schedule');
    if (task.priority !== priority) changes.push('priority');
    if (ownerChanged) changes.push('assignee');
    if (
      (task.approvedById ?? null) !== approvedById ||
      (task.backupOwnerId ?? null) !== backupOwnerId ||
      task.requiresCompletionDocument !== requiresCompletionDocument ||
      (task.completionDocumentName ?? '') !==
        (requiresCompletionDocument ? completionDocumentName : '')
    ) {
      changes.push('completion settings');
    }
    if (changes.length === 0) {
      return { message: 'No changes to save', task };
    }

    // A planned task whose new due date is ahead of today is no longer overdue
    const clearsOverdue =
      isPlanned &&
      task.status === TaskStatus.OVERDUE &&
      !!dueDate &&
      dueDate >= today;
    const reopenedStatus =
      task.completionPercent > 0 ? TaskStatus.IN_PROGRESS : TaskStatus.PENDING;

    const updated = await this.prisma.task.update({
      where: { id: task.id },
      data: {
        title,
        description,
        ownerId: dto.assignedToId,
        ownerName: `${ownerEmployee.firstName} ${ownerEmployee.lastName}`.trim(),
        frequency,
        recurrenceUnit: structuredRecurrence?.unit ?? null,
        recurrenceInterval: structuredRecurrence?.interval ?? null,
        recurrenceWeekdays: structuredRecurrence?.weekdays ?? [],
        recurrenceDayOfMonth: structuredRecurrence?.dayOfMonth ?? null,
        recurrenceStartsOn: structuredRecurrence?.startsOn ?? null,
        dueDate,
        priority,
        approvedById,
        backupOwnerId,
        requiresCompletionDocument,
        completionDocumentName: requiresCompletionDocument
          ? completionDocumentName
          : null,
        ...(clearsOverdue && { status: reopenedStatus }),
        ...(!wasPlanned &&
          isPlanned && { status: TaskStatus.PENDING, completionPercent: 0 }),
        ...(ownerChanged && {
          acknowledgedAt: null,
          ...(!task.activityId && {
            departmentId: ownerEmployee.departmentId ?? null,
          }),
        }),
      },
    });

    if (ownerChanged && task.activityId && !isPlanned) {
      await this.prisma.employeeActivityAssignment.upsert({
        where: {
          employeeId_activityId: {
            employeeId: dto.assignedToId,
            activityId: task.activityId,
          },
        },
        update: {
          status: EmployeeActivityStatus.ACTIVE,
          activatedAt: new Date(),
          deactivatedAt: null,
        },
        create: {
          organizationId: user.organizationId,
          employeeId: dto.assignedToId,
          activityId: task.activityId,
          status: EmployeeActivityStatus.ACTIVE,
          activatedAt: new Date(),
        },
      });
    }

    // Occurrences nobody has started are dropped and regenerated from the edited task. For a
    // recurring task only today's and later ones go: past occurrences stay as history.
    await this.prisma.taskInstance.deleteMany({
      where: {
        taskId: task.id,
        status: TaskStatus.PENDING,
        completionPercent: 0,
        completedAt: null,
        comments: { none: {} },
        events: { none: {} },
        ...(!wasPlanned && { scheduledFor: { gte: today } }),
      },
    });

    // Occurrences already started keep their progress and take the new details and owner
    const openInstances = await this.prisma.taskInstance.findMany({
      where: {
        taskId: task.id,
        status: {
          notIn: [
            TaskStatus.DONE,
            TaskStatus.NOT_APPLICABLE,
            APPROVAL_PENDING_STATUS,
          ],
        },
        ...(!wasPlanned && { scheduledFor: { gte: today } }),
      },
      select: { id: true, status: true, scheduledFor: true },
    });

    for (const instance of openInstances) {
      const moveDate =
        wasPlanned && isPlanned && dueDate && !sameDate(instance.scheduledFor, dueDate);
      const reopen = instance.status === TaskStatus.OVERDUE && clearsOverdue;
      await this.prisma.taskInstance.update({
        where: { id: instance.id },
        data: {
          ownerId: dto.assignedToId,
          titleSnapshot: title,
          descriptionSnapshot: description,
          requiresDocumentSnapshot: requiresCompletionDocument,
          documentNameSnapshot: requiresCompletionDocument
            ? completionDocumentName
            : null,
          ...(moveDate && {
            scheduledFor: dueDate,
            dueAt: endOfDayInTimeZone(dueDate, timeZone),
          }),
          ...(reopen && { status: reopenedStatus }),
        },
      });
    }

    const note = `Changed ${changes.join(', ')}.`;
    const touched = await this.prisma.taskInstance.findMany({
      where: { id: { in: openInstances.map((instance) => instance.id) } },
      select: { id: true, status: true },
    });
    if (touched.length > 0) {
      await this.prisma.taskInstanceEvent.createMany({
        data: touched.map((instance) => ({
          taskInstanceId: instance.id,
          actorId: employee.id,
          type: 'TASK_EDITED',
          note,
          ...(clearsOverdue && {
            fromStatus: TaskStatus.OVERDUE,
            toStatus: instance.status,
          }),
        })),
      });
    }

    await this.refreshTaskInstances(task.id, user.organizationId);

    if (ownerChanged) {
      await this.notifications.create({
        employeeId: dto.assignedToId,
        type: NotificationType.ACTION_REQUIRED,
        module: 'DWMS',
        title: 'New Task Assigned',
        message: `You have been assigned a new task: "${title}".`,
        actionUrl: '/dwms/tasks',
      });
      if (task.ownerId) {
        await this.notifications.create({
          employeeId: task.ownerId,
          type: NotificationType.INFO,
          module: 'DWMS',
          title: 'Task reassigned',
          message: `"${task.title}" has been reassigned to ${updated.ownerName}.`,
          actionUrl: '/dwms/tasks',
        });
      }
    } else if (dto.assignedToId) {
      await this.notifications.create({
        employeeId: dto.assignedToId,
        type: NotificationType.INFO,
        module: 'DWMS',
        title: 'Task updated',
        message: `"${title}" was updated. ${note}`,
        actionUrl: '/dwms/tasks',
      });
    }

    return { message: 'Task updated', task: updated };
  }

  async getAssignedTasksForMe(user: UserPayload) {
    const employee = await this.getEmployee(user.userId, user.organizationId);

    const instances = await this.prisma.taskInstance.findMany({
      where: {
        ownerId: employee.id,
        task: { isAdhoc: true },
      },
      include: {
        comments: {
          include: {
            author: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        events: {
          include: {
            actor: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        task: {
          include: {
            owner: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            assignedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            approvedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            department: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
    });

    const organizationTimeZone = await this.getOrganizationTimeZone(
      user.organizationId,
    );

    return {
      count: instances.length,
      tasks: instances.map((instance) => ({
        ...this.serializeTaskInstance(instance.task, instance),
        organizationTimeZone,
      })),
    };
  }

  async getAssignedTasksByMe(user: UserPayload) {
    const employee = await this.getEmployee(user.userId, user.organizationId);

    const instances = await this.prisma.taskInstance.findMany({
      where: {
        task: { assignedById: employee.id, isAdhoc: true },
      },
      include: {
        comments: {
          include: {
            author: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        events: {
          include: {
            actor: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        task: {
          include: {
            owner: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            assignedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            approvedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            department: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
    });

    const organizationTimeZone = await this.getOrganizationTimeZone(
      user.organizationId,
    );

    return {
      count: instances.length,
      tasks: instances.map((instance) => ({
        ...this.serializeTaskInstance(instance.task, instance),
        organizationTimeZone,
      })),
    };
  }
  async getApprovalPendingTasks(user: UserPayload, status = 'pending') {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const normalizedStatus =
      status === 'approved' || status === 'rejected' ? status : 'pending';
    const approvalAccess = this.approvalAccessWhere(employee.id);
    const instanceWhere =
      normalizedStatus === 'approved'
        ? { status: TaskStatus.DONE, OR: approvalAccess }
        : normalizedStatus === 'rejected'
          ? {
              status: { in: [TaskStatus.PENDING, TaskStatus.IN_PROGRESS] },
              OR: approvalAccess,
              events: { some: { type: 'DISAPPROVED' } },
            }
          : {
              status: APPROVAL_PENDING_STATUS,
              OR: approvalAccess,
            };

    const instances = await this.prisma.taskInstance.findMany({
      where: instanceWhere,
      include: {
        task: {
          include: {
            owner: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            assignedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            approvedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            activity: { select: { scope: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const organizationTimeZone = await this.getOrganizationTimeZone(
      user.organizationId,
    );

    return {
      count: instances.length,
      tasks: instances.map((instance) => {
        const task = instance.task;
        const ownerName =
          task.ownerName ??
          (task.owner.firstName + ' ' + task.owner.lastName).trim();

        return {
          ...task,
          id: instance.id,
          instanceId: instance.id,
          taskId: task.id,
          taskCategory: resolveTaskCategory(task),
          status: instance.status,
          completionPercent: instance.completionPercent,
          organizationTimeZone,
          completionNote:
            instance.completionNote ?? task.completionNote ?? null,
          completionAttachmentUrl:
            instance.completionAttachmentUrl ??
            task.completionAttachmentUrl ??
            null,
          completionAttachmentName:
            instance.completionAttachmentName ??
            task.completionAttachmentName ??
            null,
          scheduledFor: instance.scheduledFor.toISOString(),
          dueAt: instance.dueAt.toISOString(),
          dueDate: instance.dueAt.toISOString(),
          completedAt: instance.completedAt
            ? instance.completedAt.toISOString()
            : null,
          ownerName,
          owner: {
            id: task.owner.id,
            name: ownerName,
            email: task.owner.email,
          },
          assignedBy: task.assignedBy
            ? {
                id: task.assignedBy.id,
                name: (
                  task.assignedBy.firstName +
                  ' ' +
                  task.assignedBy.lastName
                ).trim(),
                email: task.assignedBy.email,
              }
            : null,
          approvedBy: task.approvedBy
            ? {
                id: task.approvedBy.id,
                name: (
                  task.approvedBy.firstName +
                  ' ' +
                  task.approvedBy.lastName
                ).trim(),
                email: task.approvedBy.email,
              }
            : null,
        };
      }),
    };
  }

  async approveTask(
    user: UserPayload,
    instanceId: string,
    dto: TaskApprovalActionDto = {},
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);

    const instance = await this.prisma.taskInstance.findFirst({
      where: {
        id: instanceId,
        status: APPROVAL_PENDING_STATUS,
        OR: this.approvalAccessWhere(employee.id),
      },
      include: {
        task: {
          include: {
            owner: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    if (!instance) {
      throw new NotFoundException(
        'Task instance not found or not pending your approval',
      );
    }

    const approvalComment = dto.comment?.trim() ?? '';
    if (!approvalComment) {
      throw new BadRequestException('Approval comment is required');
    }

    const updated = await this.prisma.taskInstance
      .update({
        where: {
          id: instance.id,
          status: instance.status,
          updatedAt: instance.updatedAt,
        },
        data: {
          status: TaskStatus.DONE,
          completionPercent: 100,
          completedAt: new Date(),
        },
      })
      .catch(rethrowTaskConflict);

    if (approvalComment) {
      await this.prisma.taskInstanceComment.create({
        data: {
          taskInstanceId: instance.id,
          authorId: employee.id,
          comment: approvalComment,
        },
      });
    }

    await this.recordTaskInstanceEvent({
      taskInstanceId: instance.id,
      actorId: employee.id,
      type: 'APPROVED',
      fromStatus: instance.status,
      toStatus: TaskStatus.DONE,
      note: approvalComment || null,
    });

    const task = instance.task;
    const notificationTargets = new Set<string>([task.ownerId]);
    if (task.assignedById) notificationTargets.add(task.assignedById);
    notificationTargets.delete(employee.id);

    await Promise.all(
      Array.from(notificationTargets).map((employeeId) =>
        this.notifications.create({
          employeeId,
          type: NotificationType.INFO,
          module: 'DWMS',
          title: 'Task Approved',
          message:
            employee.firstName +
            ' ' +
            employee.lastName +
            ' approved the task: "' +
            task.title +
            '".',
          actionUrl: '/dwms/tasks',
        }),
      ),
    );

    return { message: 'Task approved successfully', instance: updated };
  }

  async rejectTask(
    user: UserPayload,
    instanceId: string,
    dto: TaskApprovalActionDto = {},
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);

    const instance = await this.prisma.taskInstance.findFirst({
      where: {
        id: instanceId,
        status: APPROVAL_PENDING_STATUS,
        OR: this.approvalAccessWhere(employee.id),
      },
      include: {
        task: {
          include: {
            owner: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    if (!instance) {
      throw new NotFoundException(
        'Task instance not found or not pending your approval',
      );
    }

    const rejectionComment = dto.comment?.trim() ?? '';
    if (!rejectionComment) {
      throw new BadRequestException('Rejection comment is required');
    }

    const updated = await this.prisma.taskInstance
      .update({
        where: {
          id: instance.id,
          status: instance.status,
          updatedAt: instance.updatedAt,
        },
        data: {
          status: TaskStatus.IN_PROGRESS,
          completionPercent: 0,
          completedAt: null,
          completionNote: null,
          completionAttachmentUrl: null,
          completionAttachmentName: null,
        },
      })
      .catch(rethrowTaskConflict);

    if (rejectionComment) {
      await this.prisma.taskInstanceComment.create({
        data: {
          taskInstanceId: instance.id,
          authorId: employee.id,
          comment: rejectionComment,
        },
      });
    }

    await this.recordTaskInstanceEvent({
      taskInstanceId: instance.id,
      actorId: employee.id,
      type: 'DISAPPROVED',
      fromStatus: instance.status,
      toStatus: TaskStatus.PENDING,
      note: rejectionComment || null,
    });

    const task = instance.task;
    const notificationTargets = new Set<string>([task.ownerId]);
    if (task.assignedById) notificationTargets.add(task.assignedById);
    notificationTargets.delete(employee.id);

    await Promise.all(
      Array.from(notificationTargets).map((employeeId) =>
        this.notifications.create({
          employeeId,
          type: NotificationType.ALERT,
          module: 'DWMS',
          title: 'Task Rejected',
          message:
            employee.firstName +
            ' ' +
            employee.lastName +
            ' rejected the task: "' +
            task.title +
            '". The occurrence has been reset to Pending for resubmission.',
          actionUrl: '/dwms/tasks',
        }),
      ),
    );

    return { message: 'Task rejected successfully', instance: updated };
  }
  private async getAssignedTaskInstanceForUser(
    employee: any,
    assignedTaskInstanceId: string,
  ) {
    const instance = await this.prisma.taskInstance.findFirst({
      where: {
        id: assignedTaskInstanceId,
        ownerId: employee.id,
        task: { isAdhoc: true },
      },
      include: { task: true },
    });

    if (instance) {
      return instance;
    }

    const task = await this.prisma.task.findFirst({
      where: {
        id: assignedTaskInstanceId,
        ownerId: employee.id,
        isAdhoc: true,
      },
    });

    if (!task) {
      throw new NotFoundException(
        'Task instance not found or not assigned to you',
      );
    }

    const currentInstance = await this.getCurrentInstanceForTask(task);
    return { ...currentInstance, task };
  }

  async acknowledgeAssignedTask(user: UserPayload, taskId: string) {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const task = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        ownerId: employee.id,
        isAdhoc: true,
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found or not assigned to you');
    }

    if (task.acknowledgedAt) {
      return { message: 'Task already acknowledged', task };
    }

    const updatedTask = await this.prisma.task
      .update({
        where: { id: task.id, status: task.status, updatedAt: task.updatedAt },
        data: { acknowledgedAt: new Date() },
      })
      .catch(rethrowTaskConflict);

    if (task.assignedById) {
      await this.notifications.create({
        employeeId: task.assignedById,
        type: NotificationType.INFO,
        module: 'DWMS',
        title: 'Task Acknowledged',
        message: `${employee.firstName} ${employee.lastName} acknowledged your assigned task: "${task.title}".`,
        actionUrl: '/dwms/assignedTasks',
      });
    }

    return {
      message: 'Task acknowledged successfully',
      task: updatedTask,
    };
  }

  private async getCurrentInstanceForTask(task: any) {
    const organizationId = await this.getTaskOrganizationId(task);
    if (!organizationId) {
      throw new NotFoundException('Task organization not found');
    }
    const timeZone = await this.getOrganizationTimeZone(organizationId);
    const referenceDate = getCurrentUtcDateInTimeZone(timeZone);
    const existingForToday = await this.prisma.taskInstance.findUnique({
      where: {
        taskId_scheduledFor: {
          taskId: task.id,
          scheduledFor: referenceDate,
        },
      },
    });
    if (existingForToday) return existingForToday;
    const scheduledFor = await this.getOfficeScheduledForTaskDate(
      task,
      referenceDate,
      organizationId,
    );
    if (!scheduledFor) {
      throw new NotFoundException('No task instance is scheduled for today');
    }
    const instance = await this.ensureTaskInstance(
      task,
      scheduledFor,
      timeZone,
    );
    if (!instance) {
      throw new NotFoundException(
        'No active task instance is scheduled for today',
      );
    }
    return instance;
  }

  async updateAssignedTaskProgress(
    user: UserPayload,
    instanceId: string,
    dto: UpdateProgressDto,
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const instance = await this.getAssignedTaskInstanceForUser(
      employee,
      instanceId,
    );
    const task = instance.task;

    const resolvedCompletionPercent = resolveTaskProgress(
      instance.status,
      dto.status,
      dto.completionPercent,
    );

    const isOverdue = this.isInstanceOverdue(instance);
    const approvalRecipientId = this.resolveCompletionApprovalRecipientId({
      task,
      ownerReportingManagerId: employee.reportingManagerId,
      isOverdue,
    });
    const effectiveStatus =
      dto.status === TaskStatus.DONE && approvalRecipientId
        ? APPROVAL_PENDING_STATUS
        : dto.status;

    if (
      instance.status === TaskStatus.OVERDUE &&
      effectiveStatus !== TaskStatus.DONE &&
      effectiveStatus !== APPROVAL_PENDING_STATUS
    ) {
      throw new BadRequestException(
        'Overdue tasks can only be completed or submitted for approval',
      );
    }

    await this.assertParentActivitiesDoneBeforeStatusChange(
      instance,
      effectiveStatus,
    );

    const shouldCaptureAttachment =
      dto.status === TaskStatus.DONE ||
      effectiveStatus === APPROVAL_PENDING_STATUS;

    if (
      shouldCaptureAttachment &&
      (instance.requiresDocumentSnapshot ?? task.requiresCompletionDocument) &&
      !dto.completionAttachmentUrl?.trim()
    ) {
      throw new BadRequestException(
        'Completion document is required for this task',
      );
    }

    const updated = await this.prisma.taskInstance
      .update({
        where: {
          id: instance.id,
          status: instance.status,
          updatedAt: instance.updatedAt,
        },
        data: {
          status: effectiveStatus,
          completionPercent: resolvedCompletionPercent,
          completionNote: shouldCaptureAttachment
            ? (dto.completionNote ?? null)
            : instance.completionNote,
          completionAttachmentUrl: shouldCaptureAttachment
            ? (dto.completionAttachmentUrl ?? null)
            : instance.completionAttachmentUrl,
          completionAttachmentName: shouldCaptureAttachment
            ? (dto.completionAttachmentName ?? null)
            : instance.completionAttachmentName,
          completedAt: completedStatuses.has(effectiveStatus)
            ? new Date()
            : null,
        },
      })
      .catch(rethrowTaskConflict);

    await this.recordTaskInstanceEvent({
      taskInstanceId: instance.id,
      actorId: employee.id,
      type:
        effectiveStatus === APPROVAL_PENDING_STATUS
          ? 'SUBMITTED_FOR_APPROVAL'
          : 'STATUS_CHANGED',
      fromStatus: instance.status,
      toStatus: effectiveStatus,
      note: dto.completionNote ?? null,
      attachmentUrl: dto.completionAttachmentUrl ?? null,
      attachmentName: dto.completionAttachmentName ?? null,
    });

    if (effectiveStatus === APPROVAL_PENDING_STATUS && approvalRecipientId) {
      await this.notifications.create({
        employeeId: approvalRecipientId,
        type: NotificationType.ACTION_REQUIRED,
        module: 'DWMS',
        title: 'Task Approval Pending',
        message: `${employee.firstName} ${employee.lastName} submitted "${task.title}" for your approval.`,
        actionUrl: '/dwms/approvalTasks',
      });
    }

    return { message: 'Task progress updated', task, instance: updated };
  }

  async completeAssignedTask(
    user: UserPayload,
    instanceId: string,
    dto: CompleteAssignedTaskDto,
  ) {
    const employee = await this.getEmployee(user.userId, user.organizationId);
    const instance = await this.getAssignedTaskInstanceForUser(
      employee,
      instanceId,
    );
    const task = instance.task;

    resolveTaskProgress(instance.status, TaskStatus.DONE);

    const isOverdue = this.isInstanceOverdue(instance);
    const approvalRecipientId = this.resolveCompletionApprovalRecipientId({
      task,
      ownerReportingManagerId: employee.reportingManagerId,
      isOverdue,
    });
    const effectiveStatus = approvalRecipientId
      ? APPROVAL_PENDING_STATUS
      : TaskStatus.DONE;

    await this.assertParentActivitiesDoneBeforeStatusChange(
      instance,
      effectiveStatus,
    );

    if (
      (instance.requiresDocumentSnapshot ?? task.requiresCompletionDocument) &&
      !dto.completionAttachmentUrl?.trim()
    ) {
      throw new BadRequestException(
        'Completion document is required for this task',
      );
    }

    const updated = await this.prisma.taskInstance
      .update({
        where: {
          id: instance.id,
          status: instance.status,
          updatedAt: instance.updatedAt,
        },
        data: {
          status: effectiveStatus,
          completionPercent: 100,
          completionNote: dto.completionNote ?? null,
          completionAttachmentUrl: dto.completionAttachmentUrl ?? null,
          completionAttachmentName: dto.completionAttachmentName ?? null,
          completedAt: completedStatuses.has(effectiveStatus)
            ? new Date()
            : null,
        },
      })
      .catch(rethrowTaskConflict);

    await this.recordTaskInstanceEvent({
      taskInstanceId: instance.id,
      actorId: employee.id,
      type:
        effectiveStatus === APPROVAL_PENDING_STATUS
          ? 'SUBMITTED_FOR_APPROVAL'
          : 'STATUS_CHANGED',
      fromStatus: instance.status,
      toStatus: effectiveStatus,
      note: dto.completionNote ?? null,
      attachmentUrl: dto.completionAttachmentUrl ?? null,
      attachmentName: dto.completionAttachmentName ?? null,
    });

    if (effectiveStatus === APPROVAL_PENDING_STATUS && approvalRecipientId) {
      await this.notifications.create({
        employeeId: approvalRecipientId,
        type: NotificationType.ACTION_REQUIRED,
        module: 'DWMS',
        title: 'Task Approval Pending',
        message: `${employee.firstName} ${employee.lastName} submitted "${task.title}" for your approval.`,
        actionUrl: '/dwms/approvalTasks',
      });
    } else if (task.assignedById) {
      await this.notifications.create({
        employeeId: task.assignedById,
        type: NotificationType.INFO,
        module: 'DWMS',
        title: 'Task Completed',
        message: `${employee.firstName} ${employee.lastName} completed the task: "${task.title}".`,
        actionUrl: '/dwms/assignedTasks',
      });
    }

    return { message: 'Task completed successfully', task, instance: updated };
  }
}
