"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  UserRoundX,
} from "lucide-react";
import {
  DwmsService,
  getDwmsErrorMessage,
  type DwmsAssignedTaskForEdit,
  type DwmsEmployeeOption,
  type DwmsFrequency,
  type DwmsPriority,
  type DwmsRecurringSchedule,
} from "@/services/dwms.service";
import { LeaveService } from "@/services/leave.service";
import { useAuthStore } from "@/store/auth.store";
import { getOrganizationTodayKey } from "../../utils/organizationDate";
import { Role } from "@/types/role";
import DwmsSelectDropdown from "../../components/DwmsSelectDropdown";
import FormHelp, { type FormHelpContent } from "./FormHelp";
import RecurrenceBuilder, { recurrenceSummary } from "./RecurrenceBuilder";
import {
  GuidedForm,
  GuidedFormSection,
  GuidedFormReview,
  isRecurringScheduleReady,
} from "./GuidedForm";

const PRIORITY_OPTIONS: Array<{ val: DwmsPriority; label: string }> = [
  { val: "MEDIUM", label: "Medium" },
  { val: "HIGH", label: "High" },
  { val: "CRITICAL", label: "Critical" },
];

const TASK_CONTROL_CLASS =
  "h-auto min-h-12 rounded-md border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:border-info hover:bg-muted focus:border-info focus:ring-1 focus:ring-info/20";

const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const TASK_STAGE_HELP: Record<string, FormHelpContent> = {
  details: {
    title: "What to do",
    options: [
      {
        label: "Title",
        description:
          "Describe one clear action, such as Inspect packing line 2.",
      },
      {
        label: "Description",
        description:
          "Add useful steps, a checklist or the expected result. This is optional.",
      },
      {
        label: "Assign to",
        description: "Choose the person responsible for completing this work.",
      },
    ],
  },
  schedule: {
    title: "When to do",
    options: [
      {
        label: "Once",
        description: "Create a single task and choose when it is due.",
      },
      {
        label: "Days",
        description: "Repeat at a fixed interval, such as every 2 days.",
      },
      {
        label: "Weeks",
        description: "Choose the weekdays and how many weeks between repeats.",
      },
      {
        label: "Months",
        description:
          "Choose a day of the month and how many months between repeats.",
      },
      {
        label: "Starts on",
        description:
          "Choose the date from which the repeating schedule begins.",
      },
      {
        label: "Priority",
        description:
          "Medium: routine. High: urgent. Critical: safety or stoppage.",
      },
    ],
  },
  completion: {
    title: "Who approves",
    options: [
      {
        label: "Approver",
        description:
          "Choose who checks the completed work. Leave blank if approval is not needed.",
      },
      {
        label: "Document required",
        description:
          "Turn this on when the owner must upload evidence before completing the task.",
      },
      {
        label: "Document name",
        description:
          "Describe the evidence expected, such as a signed checklist or inspection photo.",
      },
    ],
  },
  review: {
    title: "Review",
    options: [
      {
        label: "Check",
        description:
          "Confirm the owner, schedule, priority, approver and evidence requirements.",
      },
      {
        label: "Back",
        description:
          "Return to an earlier section to make changes; your entries are kept.",
      },
      {
        label: "Assign task",
        description:
          "Create the task for the selected owner using these settings.",
      },
    ],
  },
};

const EDIT_REVIEW_HELP: FormHelpContent = {
  title: "Review",
  options: [
    {
      label: "Check",
      description:
        "Confirm the owner, schedule, priority, approver and evidence requirements.",
    },
    {
      label: "Progress",
      description:
        "Work already recorded on the task is kept. Occurrences nobody has started are rebuilt from the new schedule.",
    },
    {
      label: "Save changes",
      description:
        "Update the task. The assignee gets a notification. If you change the assignee, both people are told.",
    },
  ],
};

function formatDesignationLabel(designation?: string | null) {
  if (!designation) return "Employee";
  return designation;
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthLabel(date: Date) {
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function getCalendarCells(month: Date) {
  const first = startOfMonth(month);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}
type PublicHoliday = { date: string; name: string };

const ISLAMIC_HOLIDAYS: Record<
  number,
  { eidAlFitr: string; eidAlAdha: string }
> = {
  2024: { eidAlFitr: "2024-04-10", eidAlAdha: "2024-06-17" },
  2025: { eidAlFitr: "2025-03-31", eidAlAdha: "2025-06-07" },
  2026: { eidAlFitr: "2026-03-20", eidAlAdha: "2026-05-27" },
  2027: { eidAlFitr: "2027-03-10", eidAlAdha: "2027-05-17" },
  2028: { eidAlFitr: "2028-02-27", eidAlAdha: "2028-05-05" },
};

function withSundayRollover(year: number, month: number, day: number) {
  const date = new Date(year, month - 1, day);
  if (date.getDay() === 0) date.setDate(date.getDate() + 1);
  return toDateKey(date);
}

function easterSunday(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function getKenyaPublicHolidays(year: number): PublicHoliday[] {
  const holidays: PublicHoliday[] = [
    { date: withSundayRollover(year, 1, 1), name: "New Year's Day" },
    { date: withSundayRollover(year, 5, 1), name: "Labour Day" },
    { date: withSundayRollover(year, 6, 1), name: "Madaraka Day" },
    { date: withSundayRollover(year, 10, 20), name: "Mashujaa Day" },
    { date: withSundayRollover(year, 12, 12), name: "Jamhuri Day" },
    { date: withSundayRollover(year, 12, 25), name: "Christmas Day" },
    { date: withSundayRollover(year, 12, 26), name: "Boxing Day" },
  ];

  const easter = easterSunday(year);
  const goodFriday = new Date(easter);
  goodFriday.setDate(easter.getDate() - 2);
  const easterMonday = new Date(easter);
  easterMonday.setDate(easter.getDate() + 1);
  holidays.push({ date: toDateKey(goodFriday), name: "Good Friday" });
  holidays.push({ date: toDateKey(easterMonday), name: "Easter Monday" });

  const islamic = ISLAMIC_HOLIDAYS[year];
  if (islamic) {
    holidays.push({ date: islamic.eidAlFitr, name: "Eid al-Fitr" });
    holidays.push({ date: islamic.eidAlAdha, name: "Eid al-Adha" });
  }

  return holidays;
}

function getHolidayName(dateKey: string) {
  const year = Number(dateKey.slice(0, 4));
  return getKenyaPublicHolidays(year).find(
    (holiday) => holiday.date === dateKey,
  )?.name;
}
type CreateTaskActionProps = {
  // When set, the form edits this task instead of assigning a new one
  editTask?: DwmsAssignedTaskForEdit;
  // Where to go after saving an edit
  returnTo?: string;
};

export default function CreateTaskAction({
  editTask,
  returnTo,
}: CreateTaskActionProps = {}) {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();
  const organizationToday = getOrganizationTodayKey(user?.organizationTimeZone);
  const isEditing = Boolean(editTask);
  // An edited task may already be past its original due or start date. Keeping that date is
  // allowed; moving to another past date is not.
  const originalDueDate = editTask?.dueDate ?? null;
  const scheduleToday =
    editTask?.schedule && editTask.schedule.startsOn < organizationToday
      ? editTask.schedule.startsOn
      : organizationToday;
  const [title, setTitle] = useState(editTask?.title ?? "");
  const [description, setDescription] = useState(editTask?.description ?? "");
  const [assignedToId, setAssignedToId] = useState(
    editTask?.assignedToId ?? "",
  );
  const [users, setUsers] = useState<DwmsEmployeeOption[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [approverCandidates, setApproverCandidates] = useState<
    DwmsEmployeeOption[]
  >([]);
  const [dueDate, setDueDate] = useState(originalDueDate ?? organizationToday);
  const [isDueDateCalendarOpen, setIsDueDateCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() =>
    startOfMonth(
      new Date(`${originalDueDate ?? organizationToday}T00:00:00`),
    ),
  );
  const [workingDays, setWorkingDays] =
    useState<number[]>(DEFAULT_WORKING_DAYS);
  const [priority, setPriority] = useState<DwmsPriority>(
    editTask?.priority ?? "MEDIUM",
  );
  const [frequency, setFrequency] = useState<DwmsFrequency>(
    editTask?.frequency ?? "PLANNED",
  );
  const [schedule, setSchedule] = useState<DwmsRecurringSchedule | null>(
    editTask?.schedule ?? null,
  );
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const dueDateCalendarRef = useRef<HTMLDivElement | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState("details");

  const [approvedById, setApprovedById] = useState(
    editTask?.approvedById ?? "",
  );
  const [backupOwnerId, setBackupOwnerId] = useState(
    editTask?.backupOwnerId ?? "",
  );
  const [requiresCompletionDocument, setRequiresCompletionDocument] = useState(
    editTask?.requiresCompletionDocument ?? false,
  );
  const [completionDocumentName, setCompletionDocumentName] = useState(
    editTask?.completionDocumentName ?? "",
  );
  const canAssignToAnyone = user
    ? [Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.MANAGEMENT].includes(
        user.roleLevel,
      )
    : false;

  const workingDaySet = useMemo(() => new Set(workingDays), [workingDays]);
  const todayDateStr = organizationToday;
  const calendarCells = useMemo(
    () => getCalendarCells(calendarMonth),
    [calendarMonth],
  );

  function getDueDateBlockReason(date: Date) {
    const dateKey = toDateKey(date);
    if (dateKey === originalDueDate) return null;
    if (dateKey < todayDateStr) return "Past date";
    const holidayName = getHolidayName(dateKey);
    if (holidayName) return holidayName;
    if (!workingDaySet.has(date.getDay())) return "Non-working day";
    return null;
  }

  const dueDateBlockReason = dueDate
    ? getDueDateBlockReason(new Date(`${dueDate}T00:00:00`))
    : "Select a due date";
  const activeHelp =
    isEditing && activeStage === "review"
      ? EDIT_REVIEW_HELP
      : TASK_STAGE_HELP[activeStage];
  const detailsReady = Boolean(title.trim() && assignedToId);
  const scheduleReady = schedule
    ? isRecurringScheduleReady(schedule, scheduleToday)
    : Boolean(dueDate && !dueDateBlockReason);
  const completionReady =
    !requiresCompletionDocument || Boolean(completionDocumentName.trim());
  const taskReady = detailsReady && scheduleReady && completionReady;
  const formSteps = [
    { id: "details", title: "What to do", complete: detailsReady },
    { id: "schedule", title: "When to do", complete: scheduleReady },
    {
      id: "completion",
      title: "Who approves",
      complete: completionReady,
      optional: !requiresCompletionDocument,
    },
    { id: "review", title: "Review", complete: taskReady },
  ];

  const employeeOptions = useMemo(
    () =>
      users.map((employee) => ({
        value: employee.id,
        label: employee.name,
        secondaryLabel: formatDesignationLabel(employee.designation),
        description: employee.email,
        imageUrl: employee.avatarUrl ?? null,
        variant: "employee" as const,
      })),
    [users],
  );

  const approverOptions = useMemo(
    () =>
      approverCandidates.map((employee) => ({
        value: employee.id,
        label: employee.name,
        secondaryLabel: formatDesignationLabel(employee.designation),
        description: employee.email,
        imageUrl: employee.avatarUrl ?? null,
        variant: "employee" as const,
      })),
    [approverCandidates],
  );

  useEffect(() => {
    let mounted = true;

    (async () => {
      setLoadingUsers(true);
      try {
        if (!accessToken) {
          if (mounted) setUsers([]);
          return;
        }

        const res = canAssignToAnyone
          ? await DwmsService.listUsers(accessToken)
          : ((await DwmsService.getReportees(accessToken))?.users ?? []);

        if (mounted) {
          setUsers(Array.isArray(res) ? res : (res ?? []));
        }
      } catch (error) {
        if (mounted)
          setMessage(
            getDwmsErrorMessage(
              error,
              "Unable to load team members. Please reload and try again.",
            ),
          );
      } finally {
        if (mounted) setLoadingUsers(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [accessToken, canAssignToAnyone]);

  useEffect(() => {
    let mounted = true;

    async function loadWorkingDays() {
      try {
        if (!accessToken) {
          if (mounted) setWorkingDays(DEFAULT_WORKING_DAYS);
          return;
        }

        const settings = await LeaveService.getSettings(accessToken);
        if (!mounted) return;
        setWorkingDays(
          settings.workingDays.length > 0
            ? settings.workingDays
            : DEFAULT_WORKING_DAYS,
        );
      } catch {
        if (mounted) setWorkingDays(DEFAULT_WORKING_DAYS);
      }
    }

    void loadWorkingDays();

    return () => {
      mounted = false;
    };
  }, [accessToken]);

  useEffect(() => {
    let mounted = true;

    async function loadApproverCandidates() {
      if (!assignedToId) {
        setApproverCandidates([]);
        setApprovedById("");
        return;
      }

      try {
        if (!accessToken) {
          if (mounted) {
            setApproverCandidates([]);
            setApprovedById("");
          }
          return;
        }

        const res = await DwmsService.getApprovers(accessToken, assignedToId);
        if (!mounted) return;
        const nextCandidates = res?.users ?? [];
        setApproverCandidates(nextCandidates);
        setApprovedById((current) =>
          nextCandidates.some((candidate) => candidate.id === current)
            ? current
            : "",
        );
      } catch {
        if (!mounted) return;
        setApproverCandidates([]);
        setApprovedById("");
      }
    }

    void loadApproverCandidates();

    return () => {
      mounted = false;
    };
  }, [accessToken, assignedToId]);

  useEffect(() => {
    if (!isDueDateCalendarOpen) return;

    function closeCalendarOnOutsideClick(event: MouseEvent) {
      if (
        dueDateCalendarRef.current &&
        !dueDateCalendarRef.current.contains(event.target as Node)
      ) {
        setIsDueDateCalendarOpen(false);
      }
    }

    function closeCalendarOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsDueDateCalendarOpen(false);
    }

    document.addEventListener("mousedown", closeCalendarOnOutsideClick);
    document.addEventListener("keydown", closeCalendarOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeCalendarOnOutsideClick);
      document.removeEventListener("keydown", closeCalendarOnEscape);
    };
  }, [isDueDateCalendarOpen]);

  const validBackupOwnerId = users.some((user) => user.id === backupOwnerId)
    ? backupOwnerId
    : "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    setLoading(true);
    setMessage(null);

    if (!assignedToId) {
      setMessage("Please select a team member to assign the task to.");
      setLoading(false);
      return;
    }

    if (!title.trim()) {
      setMessage("Please enter a task title.");
      setLoading(false);
      return;
    }

    if (schedule && !isRecurringScheduleReady(schedule, scheduleToday)) {
      setMessage(
        "Check the repeat interval, start date, and selected days in When to do.",
      );
      setLoading(false);
      return;
    }

    const isPlanned = frequency === "PLANNED";
    const isDailyOrWeekly = frequency === "DAILY" || frequency === "WEEKLY";

    if (requiresCompletionDocument && !completionDocumentName.trim()) {
      setMessage("Please enter the required document name.");
      setLoading(false);
      return;
    }

    if (isPlanned) {
      if (dueDate < todayDateStr && dueDate !== originalDueDate) {
        setMessage("Due date cannot be in the past");
        setLoading(false);
        return;
      }

      if (dueDateBlockReason) {
        setMessage(`Due date is unavailable: ${dueDateBlockReason}`);
        setLoading(false);
        return;
      }
    }

    submittingRef.current = true;
    try {
      const token = useAuthStore.getState().accessToken ?? "";
      const payload = {
        title: title.trim(),
        description,
        assignedToId,
        dueDate: isPlanned ? dueDate : undefined,
        priority,
        frequency,
        schedule: schedule ?? undefined,
        approvedById: approvedById || undefined,
        backupOwnerId: isDailyOrWeekly
          ? validBackupOwnerId || undefined
          : undefined,
        requiresCompletionDocument,
        completionDocumentName: requiresCompletionDocument
          ? completionDocumentName.trim()
          : undefined,
      };
      if (editTask) {
        await DwmsService.updateAssignedTask(token, editTask.id, payload);
        setMessage("Task updated successfully!");
        router.push(returnTo ?? "/dwms/tasks?view=by-me");
        return;
      }
      await DwmsService.createAssignedTask(token, payload);
      setTitle("");
      setDescription("");
      setAssignedToId("");
      setApprovedById("");
      setBackupOwnerId("");
      setRequiresCompletionDocument(false);
      setCompletionDocumentName("");
      setDueDate(organizationToday);
      setPriority("MEDIUM");
      setFrequency("PLANNED");
      setSchedule(null);
      setMessage("Task assigned successfully!");

      router.push("/dwms/tasks?view=by-me");
    } catch (err: unknown) {
      setMessage(
        getDwmsErrorMessage(
          err,
          editTask ? "Failed to save the task" : "Failed to create assigned task",
        ),
      );
      submittingRef.current = false;
      setLoading(false);
    }
  }

  if (loadingUsers) {
    return (
      <section
        aria-live="polite"
        aria-label="Loading task assignment options"
        className="flex min-h-72 items-center justify-center rounded-2xl border border-border bg-card px-6 py-12 shadow-sm"
      >
        <div className="flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary">
            <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
          </span>
          <p className="mt-4 text-sm font-semibold text-foreground">
            Checking available team members
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            This should only take a moment.
          </p>
        </div>
      </section>
    );
  }

  if (employeeOptions.length === 0) {
    return (
      <section
        role="status"
        className="relative flex min-h-80 items-center justify-center overflow-hidden rounded-2xl border border-border bg-card px-6 py-12 text-center shadow-sm"
      >
        <div className="relative mx-auto max-w-md">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary bg-primary text-primary shadow-sm">
            <UserRoundX
              className="h-6 w-6"
              strokeWidth={1.7}
              aria-hidden="true"
            />
          </span>
          <h2 className="mt-5 text-xl font-bold tracking-tight text-foreground">
            No team members available
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            There is currently no one present who you can assign a task to. When
            an employee is added to your reporting scope, they will appear here
            automatically.
          </p>
          <div className="mx-auto mt-6 h-px w-16 bg-muted" />
          <p className="mt-4 text-xs text-muted-foreground">
            You can still use the other actions from the tabs above.
          </p>
        </div>
      </section>
    );
  }

  return (
    <div className="w-full space-y-6 pb-8 transition-all duration-200">
      {message && (
        <div
          className={`rounded-md border p-4 text-xs ${
            message.includes("successfully")
              ? "border-success bg-success-subtle text-success dark:border-success/30 dark:bg-success/20 dark:text-success"
              : "border-danger bg-danger-subtle text-danger dark:border-danger/30 dark:bg-danger/20 dark:text-danger"
          }`}
        >
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div className="min-w-0 w-full rounded-2xl border border-border bg-card p-4 sm:p-6 lg:col-span-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            <GuidedForm
              title={isEditing ? "Edit task" : "Assign a task"}
              description={
                isEditing
                  ? "Change what is needed, then save from Review. The assignee is notified of your changes."
                  : "Start with the work and its owner, then continue one section at a time. You can go back to change your entries."
              }
              steps={formSteps}
              onStepChange={setActiveStage}
            >
              <GuidedFormSection
                id="details"
                description="Describe one clear outcome and choose the person responsible for it."
              >
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-foreground">
                    Title <span className="ml-0.5 text-danger">*</span>
                  </label>
                  <Input
                    type="text"
                    required
                    placeholder="e.g. Inspect the packing line"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground outline-none transition focus:border-info focus:ring-1 focus:ring-info/20"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-foreground">
                    Description (optional)
                  </label>
                  <Textarea
                    placeholder="Add instructions or a checklist"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={4}
                    className="w-full resize-none rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground outline-none transition focus:border-info focus:ring-1 focus:ring-info/20"
                  />
                </div>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">
                      Assign to <span className="ml-0.5 text-danger">*</span>
                    </label>
                    <DwmsSelectDropdown
                      value={assignedToId}
                      options={employeeOptions}
                      onChange={setAssignedToId}
                      placeholder="Choose a team member..."
                      variant="employee"
                      showTriggerDescription={false}
                      allowClear
                      clearLabel="Clear selection"
                      emptyMessage="No matching team members found."
                      triggerClassName={TASK_CONTROL_CLASS}
                    />
                  </div>
                </div>
              </GuidedFormSection>
              <GuidedFormSection
                id="schedule"
                description="Choose Once for a single task, or set a repeating schedule. Medium priority is suitable for normal work."
              >
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-foreground">
                    Frequency <span className="ml-0.5 text-danger">*</span>
                  </label>
                  <RecurrenceBuilder
                    value={schedule}
                    today={scheduleToday}
                    allowOnce
                    workingDays={workingDays}
                    isClosedDate={(dateKey) => Boolean(getHolidayName(dateKey))}
                    onChange={(nextSchedule) => {
                      setSchedule(nextSchedule);
                      setFrequency(
                        !nextSchedule
                          ? "PLANNED"
                          : nextSchedule.unit === "DAY"
                            ? "DAILY"
                            : nextSchedule.unit === "WEEK"
                              ? "WEEKLY"
                              : nextSchedule.interval === 3
                                ? "QUARTERLY"
                                : "MONTHLY",
                      );
                      setIsDueDateCalendarOpen(false);
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {frequency === "PLANNED" ? (
                    <div ref={dueDateCalendarRef} className="relative">
                      <label className="mb-1.5 block text-sm font-medium text-foreground">
                        Due date <span className="ml-0.5 text-danger">*</span>
                      </label>
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={() => {
                          setIsDueDateCalendarOpen((open) => !open);
                        }}
                        className={`flex w-full items-center justify-between border text-left outline-none transition ${TASK_CONTROL_CLASS}`}
                      >
                        <span>{dueDate}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-muted-foreground transition ${
                            isDueDateCalendarOpen ? "rotate-180" : ""
                          }`}
                          strokeWidth={1.5}
                        />
                      </Button>
                      {dueDateBlockReason && (
                        <p className="mt-1.5 text-xs font-semibold text-danger">
                          Unavailable: {dueDateBlockReason}
                        </p>
                      )}
                      {isDueDateCalendarOpen && (
                        <div className="absolute left-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-card p-3 shadow-xl">
                          <div className="mb-2 flex items-center justify-between gap-3">
                            <Button
                              variant="ghost"
                              type="button"
                              onClick={() =>
                                setCalendarMonth((current) =>
                                  addMonths(current, -1),
                                )
                              }
                              className="grid h-7 w-7 place-items-center rounded-lg border border-border text-muted-foreground transition hover:bg-muted"
                              aria-label="Previous month"
                            >
                              <ChevronLeft
                                className="h-4 w-4"
                                strokeWidth={1.5}
                              />
                            </Button>
                            <span className="text-xs font-bold text-foreground">
                              {monthLabel(calendarMonth)}
                            </span>
                            <Button
                              variant="ghost"
                              type="button"
                              onClick={() =>
                                setCalendarMonth((current) =>
                                  addMonths(current, 1),
                                )
                              }
                              className="grid h-7 w-7 place-items-center rounded-lg border border-border text-muted-foreground transition hover:bg-muted"
                              aria-label="Next month"
                            >
                              <ChevronRight
                                className="h-4 w-4"
                                strokeWidth={1.5}
                              />
                            </Button>
                          </div>

                          <div className="grid grid-cols-7 gap-1 text-center text-[9px] font-bold uppercase text-muted-foreground">
                            {WEEKDAY_LABELS.map((day) => (
                              <span key={day} className="py-1">
                                {day}
                              </span>
                            ))}
                          </div>

                          <div className="mt-1 grid grid-cols-7 gap-1">
                            {calendarCells.map((date) => {
                              const dateKey = toDateKey(date);
                              const blockReason = getDueDateBlockReason(date);
                              const isCurrentMonth =
                                date.getMonth() === calendarMonth.getMonth();
                              const isSelected = dueDate === dateKey;

                              return (
                                <Button
                                  variant="ghost"
                                  key={dateKey}
                                  type="button"
                                  disabled={!!blockReason}
                                  title={blockReason ?? "Available"}
                                  onClick={() => {
                                    setDueDate(dateKey);
                                    setIsDueDateCalendarOpen(false);
                                  }}
                                  className={`aspect-square rounded-md border text-[11px] font-semibold transition ${
                                    isSelected
                                      ? "border-info bg-info text-info-foreground"
                                      : blockReason
                                        ? "cursor-not-allowed border-border bg-muted text-muted-foreground line-through"
                                        : "border-border bg-card text-foreground hover:border-info hover:bg-info-subtle"
                                  } ${isCurrentMonth ? "" : "opacity-40"}`}
                                >
                                  {date.getDate()}
                                </Button>
                              );
                            })}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                            <span>Selected: {dueDate}</span>
                            {dueDateBlockReason && (
                              <span className="font-semibold text-danger">
                                Unavailable: {dueDateBlockReason}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-foreground">
                        Schedule Target
                      </label>
                      <Input
                        type="text"
                        disabled
                        value="Runs on automated schedule"
                        className="w-full cursor-not-allowed rounded-md border border-border bg-muted px-4 py-3 text-sm font-semibold italic text-muted-foreground/60 outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">
                      Priority <span className="ml-0.5 text-danger">*</span>
                    </label>
                    <DwmsSelectDropdown
                      value={priority}
                      options={PRIORITY_OPTIONS.map((option) => ({
                        value: option.val,
                        label: option.label,
                      }))}
                      onChange={(value) => setPriority(value as DwmsPriority)}
                      placeholder="Select priority"
                      triggerClassName={TASK_CONTROL_CLASS}
                    />
                  </div>
                </div>
              </GuidedFormSection>
              <GuidedFormSection
                id="completion"
                description="Leave these options unchanged unless someone must approve the work or a file must be uploaded."
              >
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">
                      Approver{" "}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                    </label>
                    <DwmsSelectDropdown
                      value={approvedById}
                      options={approverOptions}
                      onChange={setApprovedById}
                      placeholder="None (No approval required)"
                      variant="employee"
                      showTriggerDescription={false}
                      allowClear
                      clearLabel="Clear Selection (No Approver)"
                      emptyMessage="No matching approvers found."
                      triggerClassName={TASK_CONTROL_CLASS}
                    />
                  </div>
                </div>
                <label className="flex items-start gap-3 rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground transition hover:bg-muted">
                  <Checkbox
                    checked={requiresCompletionDocument}
                    onCheckedChange={(checked) => {
                      setRequiresCompletionDocument(checked);
                      if (!checked) setCompletionDocumentName("");
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block text-sm font-medium text-foreground">
                      Document required for completion
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                      Assignee must upload a file before marking this task done.
                    </span>
                  </span>
                </label>

                {requiresCompletionDocument && (
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">
                      Document Name{" "}
                      <span className="ml-0.5 text-danger">*</span>
                    </label>
                    <Input
                      type="text"
                      required
                      value={completionDocumentName}
                      onChange={(event) =>
                        setCompletionDocumentName(event.target.value)
                      }
                      placeholder="e.g. Signed inspection checklist"
                      className="w-full rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground outline-none transition focus:border-info focus:ring-1 focus:ring-info/20"
                    />
                  </div>
                )}
              </GuidedFormSection>
              <GuidedFormSection
                id="review"
                description={
                  isEditing
                    ? "Check the changes before saving. Work already done on the task is kept."
                    : "Check who will receive the task and what they need to do before assigning it."
                }
              >
                <GuidedFormReview
                  ready={taskReady}
                  entries={[
                    { label: "Task", value: title.trim() },
                    {
                      label: "Assigned to",
                      value:
                        employeeOptions.find(
                          (option) => option.value === assignedToId,
                        )?.label ?? "",
                    },
                    {
                      label: "Schedule",
                      value: schedule
                        ? `${recurrenceSummary(schedule)} · starts ${schedule.startsOn}`
                        : `Once · due ${dueDate}`,
                    },
                    {
                      label: "Priority",
                      value:
                        PRIORITY_OPTIONS.find(
                          (option) => option.val === priority,
                        )?.label ?? priority,
                    },
                    {
                      label: "Approval",
                      value:
                        approverOptions.find(
                          (option) => option.value === approvedById,
                        )?.label ?? "No approval required",
                    },
                    {
                      label: "Completion document",
                      value: requiresCompletionDocument
                        ? completionDocumentName.trim()
                        : "No document required",
                    },
                  ]}
                />
                <Button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex w-full cursor-pointer select-none items-center justify-center gap-2 rounded-md border border-border bg-primary py-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
                >
                  <span>
                    {isEditing
                      ? loading
                        ? "Saving..."
                        : "Save changes"
                      : loading
                        ? "Assigning..."
                        : "Assign task"}
                  </span>
                </Button>
              </GuidedFormSection>
            </GuidedForm>
          </form>
        </div>

        <aside
          aria-label="Help for the current stage"
          className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5 lg:sticky lg:top-6 lg:col-span-4"
        >
          <FormHelp {...activeHelp} />
        </aside>
      </div>
    </div>
  );
}
