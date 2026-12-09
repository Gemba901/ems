"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Info } from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import { calendarPeriodLabel } from "@/services/leadership-excellence/calendar-display";
import {
  PerformancePlanningService,
  PlanningApiError,
  type ItemKind,
  type PlanningDocument,
  type SourceLink,
  type TargetPeriod,
  type Frequency,
  type PlanningCalendar,
  type Pillar,
} from "@/services/leadership-excellence/performance-planning.service";
import { usePlanning } from "./PlanningProvider";
import type { ActionMilestone } from "@/services/leadership-excellence/performance-planning/types";
import { ActionMilestoneFields, usePlannedMilestones } from "./ActionMilestoneFields";
import { calendarDateBounds, calendarDateIssue, calendarFrequencyChoices, savedPlanningCalendar } from "@/services/leadership-excellence/performance-planning/calendar-options";
import { PlanningCalendarFields, PlanningPeriodDeadlines } from "./PlanningCalendarFields";
import { PlanningEvidence } from "./PlanningEvidence";
import { QcdsmtGuidance } from "./QcdsmtGuidance";
import { FindingWeightage } from "./FindingWeightage";
import { PlanningFindingEditor } from "./PlanningFindingEditor";
import { PlanningTemplateLibrary } from "./PlanningTemplateLibrary";
import {
  templateDraftFields,
  type PlanningLibraryTemplate,
  type PlanningTemplateKind,
} from "@/services/leadership-excellence/performance-planning/library-templates";
import {
  objectiveAllocation,
  objectiveWeightLimit,
  objectiveWeightageMessage,
  validObjectivePriority,
  validObjectiveWeightage,
} from "@/services/leadership-excellence/performance-planning/objective-weightage";
import {
  compareFindingWeightage,
  findingPriority,
  findingWeightageText,
  validFindingWeightage,
} from "@/services/leadership-excellence/performance-planning/finding-weightage";
import { planningToday } from "./PlanningLinks";
import {
  planningPeriodBounds,
  planningPeriodLabel,
} from "@/services/leadership-excellence/performance-planning/planning-period";
import {
  approvedParentAvailability,
  planningDocumentFingerprint,
} from "./PlanningParents";
import {
  objectiveHasReviewedSource,
  resolvedObjectiveSources,
  reviewedSwotSources,
  sourceKey,
} from "./PlanningSources";
import {
  Button,
  Modal,
  Field,
  control,
  ErrorList,
  categories,
  responseLabels,
  frequencies,
  goalDirections,
} from "./PlanningUi";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Button as UiButton } from "@/components/ui/button";
import { discardChanges, useConfirm } from "@/components/patterns/ConfirmProvider";

type Fields = Record<string, unknown>;
const assignmentScheduleKey = (values: Fields) => JSON.stringify([
  values.startDate, values.endDate, values.updateFrequency, values.calendar, values.useCurrentCalendar,
]);
const weightageInputMessage =
  "Enter a whole-number weightage from 1 to 10, or leave it blank for a draft.";
const formError = (cause: unknown) =>
  cause instanceof PlanningApiError && cause.status === 409
    ? "This form is based on an older planning version. Your entries are still here. Copy any changes you need, then close and reopen the form before saving."
    : cause instanceof Error
      ? cause.message
      : "Could not save.";
export function MultiSelect({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; name: string }[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium text-foreground">{label}</legend>
      <div className="mt-2 flex max-h-40 flex-wrap gap-2 overflow-auto rounded-lg border border-border p-3">
        {options.length ? (
          options.map((o) => (
            <label
              key={o.id}
              className="flex max-w-full items-center gap-2 rounded-lg bg-muted px-2.5 py-2 text-xs text-foreground"
            >
              <Checkbox
                checked={value.includes(o.id)}
                onCheckedChange={() =>
                  onChange(
                    value.includes(o.id)
                      ? value.filter((v) => v !== o.id)
                      : [...value, o.id],
                  )
                }
              />
              {o.name}
            </label>
          ))
        ) : (
          <p className="text-xs text-muted-foreground">No records available in EMS.</p>
        )}
      </div>
    </fieldset>
  );
}

export function SourcePicker({
  cycle,
  value,
  onChange,
}: {
  cycle: string;
  value: SourceLink[];
  onChange: (value: SourceLink[]) => void;
}) {
  const { data } = usePlanning();
  const [search, setSearch] = useState("");
  const key = sourceKey;
  const rows = reviewedSwotSources(data.documents, cycle).sort((a, b) =>
    compareFindingWeightage(a.finding, b.finding),
  );
  const filtered = rows.filter((s) =>
    `${s.finding.code} ${s.finding.title} ${s.finding.pillar}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const hidden = value.filter(
    (s) => !filtered.some((r) => key(r) === key(s)),
  ).length;
  const unavailable = value.filter(
    (source) => !rows.some((row) => key(row) === key(source)),
  );
  return (
    <fieldset className="space-y-2 rounded-xl border border-border p-4">
      <legend className="px-1 text-sm font-medium">
        Reviewed SWOT sources
      </legend>
      <Input
        aria-label="Search reviewed SWOT sources"
        className={control}
        placeholder="Search finding, code or pillar"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <p className="text-xs text-muted-foreground">
        {value.length} selected
        {hidden ? ` · ${hidden} outside this search` : ""}. References retain
        their reviewed version.
      </p>
      {unavailable.length > 0 && (
        <div className="space-y-2 rounded-lg bg-warning-subtle p-3 text-xs text-warning">
          <p>
            Some saved sources are unavailable or not eligible for this planning
            period. Replace them with a reviewed finding below.
          </p>
          {unavailable.map((source, index) => (
            <div
              key={key(source)}
              className="flex items-center justify-between gap-3"
            >
              <span>Unavailable source {index + 1}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange(value.filter((item) => key(item) !== key(source)))
                }
              >
                Remove source
              </Button>
            </div>
          ))}
        </div>
      )}
      <div className="max-h-56 space-y-2 overflow-auto">
        {filtered.map((s) => (
          <label
            key={key(s)}
            className="flex items-start gap-3 rounded-lg bg-muted p-3 text-sm"
          >
            <Checkbox
              className="mt-1"
              checked={value.some((v) => key(v) === key(s))}
              onCheckedChange={() =>
                onChange(
                  value.some((v) => key(v) === key(s))
                    ? value.filter((v) => key(v) !== key(s))
                    : [
                        ...value,
                        {
                          documentId: s.documentId,
                          findingId: s.findingId,
                          version: s.version,
                        },
                      ],
                )
              }
            />
            <span>
              <span className="block text-xs text-muted-foreground">
                {s.finding.pillar} · {s.finding.code} · v{s.version}
              </span>
              {s.finding.title}
              <span className="mt-2 block">
                <FindingWeightage weightage={s.finding.weightage} />
              </span>
            </span>
          </label>
        ))}
        {!filtered.length && (
          <p className="py-3 text-sm text-muted-foreground">
            No reviewed sources yet. Review a finding in Review &amp; decide
            first; findings needing evidence cannot support approval.
          </p>
        )}
      </div>
    </fieldset>
  );
}

type ItemEditorProps = {
  document: PlanningDocument;
  kind: ItemKind;
  initial?: Fields;
  onClose: () => void;
  onSaved?: (id: string, continueToGoal: boolean) => void;
};

export function ItemEditor(props: ItemEditorProps) {
  // Older callers can still request a new company goal. Open its objective
  // instead; existing saved goal records remain editable through their own IDs.
  if (
    props.kind === "goal" &&
    props.document.kind === "COMPANY" &&
    !props.initial?.id
  ) {
    const objective = props.document.data.objectives.find(
      (item) => item.id === props.initial?.objectiveId,
    );
    return (
      <PlanningItemEditor
        {...props}
        kind="objective"
        initial={objective ? { ...objective } : {}}
      />
    );
  }
  return props.kind === "finding" ? (
    <PlanningFindingEditor {...props} />
  ) : (
    <PlanningItemEditor {...props} />
  );
}

function PlanningItemEditor({
  document,
  kind,
  initial = {},
  onClose,
  onSaved,
}: ItemEditorProps) {
  const confirm = useConfirm();
  const { data, run, busy, refresh } = usePlanning();
  const token = useAuthStore((s) => s.accessToken);
  const [formRevision, setFormRevision] = useState(data.revision);
  const milestones = usePlannedMilestones(initial.milestones as ActionMilestone[] | undefined);
  const [openingDocument] = useState(() =>
    planningDocumentFingerprint(document),
  );
  const legacyLinkedGoals =
    kind === "objective" && initial.id
      ? document.data.goals.filter((goal) => goal.objectiveId === initial.id)
      : [];
  const [initialForm] = useState(() => {
    const values: Fields = { ...initial };
    const prefilledFields: string[] = [];
    if (legacyLinkedGoals.length === 1) {
      const goal = legacyLinkedGoals[0];
      for (const key of [
        "title",
        "measure",
        "baseline",
        "baselineReason",
        "target",
        "unit",
        "ownerId",
        "startDate",
        "endDate",
        "departmentIds",
        "approach",
      ] as const) {
        const oldValue = values[key],
          linkedValue = goal[key];
        const blank =
          oldValue == null ||
          (typeof oldValue === "string" && !oldValue.trim()) ||
          (Array.isArray(oldValue) && oldValue.length === 0);
        const available =
          linkedValue != null &&
          linkedValue !== "" &&
          (!Array.isArray(linkedValue) || linkedValue.length > 0);
        if (blank && available) {
          values[key] = Array.isArray(linkedValue)
            ? [...linkedValue]
            : linkedValue;
          prefilledFields.push(key);
        }
      }
    }
    return { values, prefilledFields };
  });
  const [form, setForm] = useState<Fields>({
    startDate:
      document.data.startDate ||
      planningPeriodBounds(document.cycle)?.startDate ||
      "",
    endDate:
      document.data.endDate ||
      planningPeriodBounds(document.cycle)?.endDate ||
      "",
    ownerId:
      document.kind === "INDIVIDUAL"
        ? document.scopeId
        : document.data.ownerId || data.actor.employeeId,
    relatedPillars: [],
    sources: [],
    alignments: [],
    departmentIds: [],
    basis: "MANAGEMENT",
    category: "W",
    ...(kind === "finding" ? { weightage: null } : {}),
    updateFrequency: "MONTHLY",
    reviewFrequency: "MONTHLY",
    targetMode: "SAME",
    targets: [],
    calendar: kind === "assignment" && initial.id && !initial.calendar
      ? undefined
      : savedPlanningCalendar(document, data.references),
    ...initialForm.values,
  });
  const [step, setStep] = useState(0);
  const latestForm = useRef(form);
  useEffect(() => { latestForm.current = form; }, [form]);
  const [generatingPeriods, setGeneratingPeriods] = useState(false);
  // Keep the preview's single form: sources, direction and ownership are visible
  // together, and Save Draft is available before the approval checks are met.
  const compactForm = true;
  const [objectivePriorityInput, setObjectivePriorityInput] = useState(
    initial.priority == null ? "" : String(initial.priority),
  );
  const [objectiveWeightInput, setObjectiveWeightInput] = useState(
    initial.weightage == null ? "" : String(initial.weightage),
  );
  const [objectiveBadInput, setObjectiveBadInput] = useState({
    priority: false,
    weightage: false,
  });
  const [objectiveMeasures, setObjectiveMeasures] = useState({
    baseline:
      initialForm.values.baseline == null
        ? ""
        : String(initialForm.values.baseline),
    target:
      initialForm.values.target == null
        ? ""
        : String(initialForm.values.target),
  });
  const [objectiveMeasureBadInput, setObjectiveMeasureBadInput] = useState({
    baseline: false,
    target: false,
  });
  const objectiveLimit = objectiveWeightLimit(String(form.pillar || ""));
  const objectivePriorityInvalid =
    objectiveBadInput.priority ||
    (objectivePriorityInput !== "" &&
      !validObjectivePriority(Number(objectivePriorityInput)));
  const objectiveWeightInvalid =
    objectiveBadInput.weightage ||
    (objectiveWeightInput !== "" &&
      !validObjectiveWeightage(
        Number(objectiveWeightInput),
        String(form.pillar || ""),
      ));
  const allocation =
    kind === "objective" && objectiveLimit !== null
      ? objectiveAllocation(
          [
            ...document.data.objectives.filter(
              (objective) => objective.id !== initial.id,
            ),
            {
              id: String(initial.id || "new-objective"),
              pillar: String(form.pillar),
              weightage:
                objectiveWeightInput === ""
                  ? null
                  : Number(objectiveWeightInput),
            },
          ],
          String(form.pillar) as Pillar,
        )
      : null;
  const [invalidWeightageInput, setInvalidWeightageInput] = useState(false);
  const invalidWeightage =
    kind === "finding" &&
    (invalidWeightageInput ||
      (form.weightage != null && !validFindingWeightage(form.weightage)));
  const [dirty, setDirty] = useState(false),
    [error, setError] = useState("");
  const set = (key: string, value: unknown) => {
    setDirty(true);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const text = (key: string) => String(form[key] ?? "");
  const ids = (key: string) => (form[key] || []) as string[];
  const calendar = form.calendar as
    | PlanningCalendar
    | undefined;
  const setCalendar = (key: string, value: string | number) =>
    set("calendar", { ...calendar, [key]: value });
  const dateBounds = calendarDateBounds(
    kind === "assignment" ? calendar : undefined,
    document.data.startDate,
    document.data.endDate,
  );
  const close = async () => {
    if (!dirty || (await confirm(discardChanges("Your changes haven't been saved."))))
      onClose();
  };
  const input = (key: string, label: string, type = "text", hint?: string) => (
    <Field label={label} hint={hint}>
      <Input
        className={control}
        type={type}
        placeholder={
          type !== "text"
            ? undefined
            : key === "title"
              ? kind === "objective"
                ? "e.g. Reduce unplanned downtime from 40 to 20 hours per month by 31 March 2028"
                : kind === "action"
                  ? "e.g. Introduce weekly machine inspections"
                  : undefined
              : key === "measure"
                ? "e.g. Monthly unplanned downtime"
                : key === "unit"
                  ? "e.g. hours / month"
                  : undefined
        }
        maxLength={key === "title" ? 350 : 4000}
        step={type === "number" ? "any" : undefined}
        min={type === "date" ? dateBounds.startDate || undefined : undefined}
        max={type === "date" ? dateBounds.endDate || undefined : undefined}
        value={text(key)}
        onChange={(e) =>
          set(
            key,
            type === "number"
              ? e.target.value === ""
                ? null
                : Number(e.target.value)
              : e.target.value,
          )
        }
      />
    </Field>
  );
  const area = (key: string, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <Textarea
        className={control}
        rows={3}
        maxLength={4000}
        value={text(key)}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );
  const select = (
    key: string,
    label: string,
    options: { id: string; name: string }[],
  ) => (
    <Field label={label}>
      <NativeSelect
        className={control}
        value={text(key)}
        onChange={(e) => set(key, e.target.value)}
      >
        <option value="">Select...</option>
        {text(key) && !options.some((option) => option.id === text(key)) && (
          <option value={text(key)} disabled>Saved selection · currently unavailable</option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
  const person = (key: string, label: string) =>
    select(
      key,
      label,
      data.references.people
        .filter(
          (p) =>
            kind !== "goal" ||
            document.kind !== "DEPARTMENT" ||
            key !== "ownerId" ||
            ["ADMIN", "SUPER_ADMIN", "MANAGEMENT"].includes(p.role) ||
            (p.role === "HOD" && p.departmentId === document.departmentId),
        )
        .map((p) => ({
          id: p.id,
          name: `${p.name} · ${p.position}`,
        })),
    );
  const dates = (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {input("startDate", "Start date", "date")}
      {input(
        "endDate",
        kind === "goal" && document.kind === "DEPARTMENT"
          ? "T — Time-bound deadline"
          : kind === "objective"
            ? "Deadline"
            : "End date",
        "date",
      )}
    </div>
  );
  const parentAvailability = approvedParentAvailability(
    data,
    document,
    planningToday(data.references.timeZone),
    typeof initial.id === "string" ? initial.id : undefined,
  );
  const parentOptions = parentAvailability.options;
  const currentDocument = data.documents.find(
    (item) => item.id === document.id,
  );
  const templateKind: PlanningTemplateKind | null =
    !initial.id &&
    currentDocument?.permissions.canEdit &&
    document.status !== "APPROVED"
      ? kind === "objective" && document.kind === "COMPANY"
        ? "objective"
        : kind === "goal" && document.kind === "DEPARTMENT"
          ? "department-goal"
          : null
      : null;
  const applyTemplate = (template: PlanningLibraryTemplate) => {
    if (!templateKind || busy || template.kind !== templateKind) return;
    const fields = templateDraftFields(template);
    // Template content never supplies an organisation's record IDs, owners,
    // approved sources or parent links. Keep the planner's current selections.
    setForm((current) => ({ ...current, ...fields }));
    if (kind === "objective") {
      setObjectiveMeasures((current) => ({
        baseline:
          "baseline" in fields
            ? fields.baseline == null
              ? ""
              : String(fields.baseline)
            : current.baseline,
        target:
          "target" in fields
            ? fields.target == null
              ? ""
              : String(fields.target)
            : current.target,
      }));
      setObjectiveMeasureBadInput((current) => ({
        baseline: "baseline" in fields ? false : current.baseline,
        target: "target" in fields ? false : current.target,
      }));
    }
    setDirty(true);
    setError("");
  };
  // Approval of a parent can refresh an open contribution form safely when
  // the contribution's own persisted plan has not changed. Keep its inputs;
  // a concurrent edit of this plan must still fail the revision check.
  const saveRevision =
    kind === "goal" &&
    document.kind !== "COMPANY" &&
    currentDocument &&
    planningDocumentFingerprint(currentDocument) === openingDocument
      ? data.revision
      : formRevision;
  async function save() {
    setError("");
    if (kind === "action" && form.goalId && milestones.error) {
      setError(milestones.error);
      return;
    }
    if (
      kind === "objective" &&
      (["baseline", "target"] as const).some(
        (key) =>
          objectiveMeasureBadInput[key] ||
          (objectiveMeasures[key] !== "" &&
            !Number.isFinite(Number(objectiveMeasures[key]))),
      )
    ) {
      setError(
        "Enter a valid numeric baseline and target, or leave them blank while drafting. Missing values are not zero.",
      );
      return;
    }
    if (
      kind === "objective" &&
      (objectivePriorityInvalid || objectiveWeightInvalid)
    ) {
      setError(
        [
          ...(objectivePriorityInvalid
            ? [
                "Enter a whole-number priority from 1 to 10, or leave it blank while drafting.",
              ]
            : []),
          ...(objectiveWeightInvalid
            ? [objectiveWeightageMessage(String(form.pillar || ""))]
            : []),
        ].join("\n"),
      );
      return;
    }
    if (invalidWeightage) {
      setError(weightageInputMessage);
      return;
    }
    try {
      const savedId = await run(
        "SAVE_ITEM",
        {
          kind,
          id: initial.id || "",
          data:
            kind === "finding"
              ? {
                  ...form,
                  weightage: form.weightage ?? null,
                  priority: findingPriority(form.weightage),
                }
              : kind === "objective"
                ? {
                    ...form,
                    baseline:
                      objectiveMeasures.baseline === ""
                        ? null
                        : Number(objectiveMeasures.baseline),
                    target:
                      objectiveMeasures.target === ""
                        ? null
                        : Number(objectiveMeasures.target),
                    priority:
                      objectivePriorityInput === ""
                        ? null
                        : Number(objectivePriorityInput),
                    weightage:
                      objectiveWeightInput === ""
                        ? null
                        : Number(objectiveWeightInput),
                  }
                : kind === "action" && form.goalId
                  ? { ...form, milestones: milestones.values }
                  : kind === "assignment" && calendar?.source === "AREA_02"
                    ? { ...form, calendar: { id: calendar.id, version: calendar.version } }
                    : form,
        },
        document.id,
        saveRevision,
      );
      onClose();
      onSaved?.(savedId, false);
    } catch (cause) {
      setError(formError(cause));
    }
  }
  async function generatePeriods() {
    if (generatingPeriods) return;
    if (!calendar && data.references.calendars !== undefined) {
      setError("Select an approved reporting calendar before generating periods.");
      return;
    }
    const requestedSchedule = assignmentScheduleKey(form);
    setGeneratingPeriods(true);
    try {
      const issue = calendarDateIssue(calendar, text("startDate"), text("endDate"));
      if (issue) throw new Error(issue);
      const rows = await PerformancePlanningService.periods(
        token!,
        text("startDate"),
        text("endDate"),
        text("updateFrequency") as Frequency,
        {
          weekStart: calendar?.weekStart,
          fortnightAnchor: calendar?.fortnightAnchor,
          twiceMonthlySplit: calendar?.twiceMonthlySplit,
          submissionDueDays: calendar?.submissionDueDays,
          documentId: document.id,
          calendarId: calendar?.source === "AREA_02" ? calendar.id : undefined,
          calendarVersion: calendar?.source === "AREA_02" ? calendar.version : undefined,
          ownerId: text("ownerId"),
          assignmentId: typeof initial.id === "string" ? initial.id : undefined,
          useCurrentCalendar: form.useCurrentCalendar === true,
        },
      );
      if (requestedSchedule !== assignmentScheduleKey(latestForm.current)) {
        throw new Error("The dates, frequency or calendar changed. Generate periods again for the updated schedule.");
      }
      const previous = (latestForm.current.targets || []) as TargetPeriod[];
      set(
        "targets",
        rows.map((period) => {
          const saved = previous.find((old) =>
            old.id === period.id && old.start === period.start && old.end === period.end
          );
          return {
            ...period,
            target: period.scheduled === false ? null : saved?.target ?? null,
            upper: period.scheduled === false ? null : saved?.upper ?? null,
          };
        }),
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not create periods.",
      );
    } finally {
      setGeneratingPeriods(false);
    }
  }
  const definition = data.definitions.find((d) => d.id === form.definitionId);
  const selectedSources = (form.sources || []) as SourceLink[];
  const resolvedSources = resolvedObjectiveSources(
    selectedSources,
    document.cycle,
    data.documents,
  );
  const existingObjective =
    kind === "objective" && initial.id
      ? document.data.objectives.find(
          (objective) => objective.id === initial.id,
        )
      : undefined;
  const retainedRestrictedSource =
    !!existingObjective &&
    selectedSources.length === 0 &&
    objectiveHasReviewedSource(existingObjective, document, data.documents);
  const hasObjectiveSource =
    (selectedSources.length > 0 &&
      resolvedSources.length === selectedSources.length) ||
    retainedRestrictedSource;
  const selectedObjective = document.data.objectives.find(
    (objective) => objective.id === form.objectiveId,
  );
  const linkedObjectiveSources = selectedObjective
    ? resolvedObjectiveSources(
        selectedObjective.sources,
        document.cycle,
        data.documents,
      )
    : [];
  const eligibleObjectives = document.data.objectives.filter((objective) =>
    objectiveHasReviewedSource(objective, document, data.documents),
  );
  const hasGoalSource = eligibleObjectives.some(
    (objective) => objective.id === form.objectiveId,
  );
  const sourceStepBlocked =
    (kind === "objective" && !hasObjectiveSource) ||
    (kind === "goal" && document.kind === "COMPANY" && !hasGoalSource);
  const goToStep = (next: number) => {
    if (next > 0 && sourceStepBlocked) {
      setError(
        kind === "objective"
          ? "Select a reviewed SWOT finding first. You can still save an incomplete draft."
          : "Choose an objective linked to reviewed SWOT findings before continuing.",
      );
      setStep(0);
      return;
    }
    setError("");
    setStep(next);
  };
  const titles = {
    finding: "SWOT finding",
    objective: "company objective",
    goal: document.kind === "COMPANY" ? "linked goal" : "contribution",
    assignment: "KPI assignment",
    action: "delivery action",
  };
  const steps: Record<ItemKind, string[]> = {
    finding: ["Finding", "Evidence & response", "Review"],
    objective: ["Reviewed SWOT", "Measurable objective", "Ownership", "Review"],
    goal: [
      document.kind === "COMPANY" ? "Measurable result" : "Contribution",
      "Responsibility",
      "Review",
    ],
    assignment: ["Measure & owner", "Reporting", "Targets", "Review"],
    action: ["Delivery action", "Responsibility", "Review"],
  };
  const lastStep = steps[kind].length - 1;
  const isReview = step === lastStep;
  const personName = (id: string) =>
    data.references.people.find((p) => p.id === id)?.name || "Not assigned";
  const value = (key: string) => text(key).trim() || "Not set";
  const frequencyName = (key: string) =>
    frequencies.find(([id]) => id === text(key))?.[1] || "Not set";
  const reviewRows: [string, string][] =
    kind === "objective"
      ? [
          ["Objective", value("title")],
          ["Meaning", value("meaning")],
          ["Measure", value("measure")],
          [
            "Baseline",
            objectiveMeasures.baseline === ""
              ? "Not set"
              : objectiveMeasures.baseline,
          ],
          [
            "Target",
            objectiveMeasures.target === ""
              ? "Not set"
              : `${objectiveMeasures.target} ${text("unit")}`,
          ],
          ["Selection reason", value("selectionReason")],
          ["Achievability", value("approach")],
          [
            "Contributing departments",
            data.references.departments
              .filter((department) =>
                ids("departmentIds").includes(department.id),
              )
              .map((department) => department.name)
              .join(", ") || "Not selected",
          ],
          [
            "Primary pillar",
            data.references.pillars.find((p) => p.code === form.pillar)?.name ||
              "Not set",
          ],
          ["Owner", personName(text("ownerId"))],
          ["Priority", objectivePriorityInput || "Not set"],
          [
            "Objective weightage",
            objectiveWeightInput === ""
              ? "Not set"
              : `${objectiveWeightInput}%`,
          ],
          ["Planning dates", value("startDate") + " / " + value("endDate")],
          [
            "Reviewed sources",
            retainedRestrictedSource
              ? "Previously reviewed source retained; details restricted"
              : String(((form.sources || []) as SourceLink[]).length) +
                " selected",
          ],
        ]
      : kind === "goal"
        ? [
            ["Result", value("title")],
            ["Owner", personName(text("ownerId"))],
            ...(document.kind === "COMPANY"
              ? [
                  [
                    "Objective",
                    document.data.objectives.find(
                      (o) => o.id === form.objectiveId,
                    )?.title || "Not selected",
                  ] as [string, string],
                  [
                    "Contributing departments",
                    data.references.departments
                      .filter((department) =>
                        ids("departmentIds").includes(department.id),
                      )
                      .map((department) => department.name)
                      .join(", ") || "Not selected",
                  ] as [string, string],
                ]
              : []),
            ...(["COMPANY", "DEPARTMENT", "INDIVIDUAL"].includes(document.kind)
              ? ([
                  ["Measure", value("measure")],
                  [
                    "Baseline to target",
                    value("baseline") +
                      " / " +
                      value("target") +
                      " " +
                      text("unit"),
                  ],
                ] as [string, string][])
              : []),
            ["Planning dates", value("startDate") + " / " + value("endDate")],
            ["Practical approach", value("approach")],
            ...(document.kind === "DEPARTMENT"
              ? [
                  [
                    "Relevance to the company objective",
                    value("relevance"),
                  ] as [string, string],
                ]
              : []),
          ]
        : kind === "assignment"
          ? [
              ["KPI", definition?.name || "Not selected"],
              ["Owner", personName(text("ownerId"))],
              [
                "Provider / verifier",
                personName(text("providerId")) +
                  " / " +
                  personName(text("verifierId")),
              ],
              [
                "Update / review",
                frequencyName("updateFrequency") +
                  " / " +
                  frequencyName("reviewFrequency"),
              ],
              [
                "Targets",
                text("targetMode") === "SAME"
                  ? value("target") + " per period"
                  : String(((form.targets || []) as TargetPeriod[]).length) +
                    " reporting periods",
              ],
            ]
          : kind === "action"
            ? [
                ["Action", value("title")],
                ["Owner", personName(text("ownerId"))],
                ["Due date", value("dueDate")],
                ["Expected result", value("expectedResult")],
                ["Completion evidence", value("completionEvidence")],
              ]
            : [
                ["Finding", value("title")],
                ["Primary pillar", value("pillar")],
                [
                  "Category",
                  categories[text("category") as keyof typeof categories]
                    ?.singular || "Not set",
                ],
                ["Weightage & priority", findingWeightageText(form.weightage)],
                ["Response", responseLabels[text("response")] || "Not decided"],
              ];
  return (
    <Modal
      title={
        kind === "goal" && document.kind === "INDIVIDUAL"
          ? "Individual plan and KPI"
          : (initial.id ? "Edit " : "Create ") + titles[kind]
      }
      description={
        "Planning period " +
        planningPeriodLabel(document.cycle) +
        " / " +
        (document.data.title || document.code)
      }
      onClose={close}
      wide
      scrollKey={step}
      progress={
        !compactForm && (
          <nav
            aria-label="Form steps"
            className="grid w-full gap-2 sm:gap-4"
            style={{
              gridTemplateColumns:
                "repeat(" + steps[kind].length + ", minmax(0, 1fr))",
            }}
          >
            {steps[kind].map((label, index) => (
              <UiButton variant="ghost"
                key={label}
                type="button"
                disabled={busy || (index > 0 && sourceStepBlocked)}
                onClick={() => goToStep(index)}
                aria-current={step === index ? "step" : undefined}
                className={
                  `${"min-w-0 border-t-[3px] pt-2 text-left text-[10px] leading-5 wrap-anywhere transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:text-xs " +
                  (step === index
                    ? "border-primary font-semibold text-primary"
                    : "border-border text-muted-foreground hover:border-primary/50")} h-auto whitespace-normal`
                }
              >
                {index + 1}. {label}
              </UiButton>
            ))}
          </nav>
        )
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {compactForm ? (
            <span className="text-xs text-muted-foreground">
              Incomplete? Save a draft and finish later.
            </span>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? "Saving..." : "Save draft"}
            </Button>
          )}
          <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                !compactForm && step ? goToStep(step - 1) : close()
              }
            >
              {!compactForm && step ? (
                <>
                  <ArrowLeft size={14} /> Back
                </>
              ) : (
                "Cancel"
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={
                busy || (!compactForm && !isReview && sourceStepBlocked)
              }
              className="h-auto min-h-9 max-w-48 py-2"
              onClick={() =>
                compactForm || isReview ? void save() : goToStep(step + 1)
              }
            >
              {compactForm || isReview ? (
                <>
                  <Check size={14} className="shrink-0" />
                  {compactForm ? "Save draft" : "Save to plan"}
                </>
              ) : (
                <>
                  Continue <ArrowRight size={14} />
                </>
              )}
            </Button>
          </div>
        </div>
      }
    >
      <form
        noValidate
        className="w-full space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (compactForm || isReview) void save();
          else goToStep(step + 1);
        }}
      >
        <ErrorList error={error} />
        {templateKind && (
          <PlanningTemplateLibrary
            kind={templateKind}
            disabled={busy}
            onSelect={applyTemplate}
          />
        )}
        {compactForm && (
          <p className="rounded-lg border border-info/20 bg-info-subtle/50 px-4 py-3 text-xs leading-5 text-muted-foreground">
            Complete what you know and save a draft. Missing details can be
            filled in later, before the whole plan is approved.
          </p>
        )}
        {kind === "objective" && initialForm.prefilledFields.length > 0 && (
          <p
            role="status"
            className="rounded-lg border border-warning/30 bg-warning-subtle p-3 text-xs leading-5 text-warning"
          >
            Some blank fields are pre-filled from the existing linked goal{" "}
            <strong>
              {legacyLinkedGoals[0]?.code || legacyLinkedGoals[0]?.title}
            </strong>
            . Review these details before saving. The existing linked goal and
            its references will remain unchanged.
          </p>
        )}
        {kind === "objective" && legacyLinkedGoals.length > 1 && (
          <p
            role="status"
            className="rounded-lg border border-info/20 bg-info-subtle/50 p-3 text-xs leading-5 text-muted-foreground"
          >
            This objective has {legacyLinkedGoals.length} existing linked goals.
            Enter its own measure and target below; their values have not been
            combined.
          </p>
        )}
        {kind === "objective" && step > 0 && (
          <div className="rounded-lg border border-info/20 bg-info-subtle/60 p-3 text-xs leading-5 text-foreground">
            <p className="font-semibold">Reviewed SWOT → Objective</p>
            {resolvedSources.map((source) => (
              <p key={sourceKey(source)} className="mt-1">
                {source.finding.code} · {source.finding.title} · reviewed v
                {source.version}
              </p>
            ))}
            {retainedRestrictedSource && (
              <p className="mt-1">
                The approved objective retains its reviewed source. Details are
                restricted to authorised users.
              </p>
            )}
          </div>
        )}
        {kind === "finding" && (compactForm || step === 0) && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {select(
                "pillar",
                "Primary pillar",
                data.references.pillars.map((p) => ({
                  id: p.code,
                  name: `${p.code} · ${p.name}`,
                })),
              )}
              {select(
                "category",
                "Category",
                Object.entries(categories).map(([id, c]) => ({
                  id,
                  name: c.singular,
                })),
              )}
            </div>
            {area(
              "title",
              "Short finding",
              "A clear statement, up to 350 characters. Required to save a finding.",
            )}
            <MultiSelect
              label="Also relevant to"
              options={data.references.pillars
                .filter((p) => p.code !== form.pillar)
                .map((p) => ({ id: p.code, name: p.code }))}
              value={ids("relatedPillars")}
              onChange={(v) => set("relatedPillars", v)}
            />
          </>
        )}
        {kind === "finding" && (compactForm || step === 1) && (
          <>
            <div className="grid grid-cols-1 gap-4">
              <div className="rounded-xl border border-border bg-muted p-4">
                <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Field
                    label="Weightage (1–10)"
                    hint="Use a whole number. Each finding has its own score."
                  >
                    <Input
                      className={control}
                      type="number"
                      min={1}
                      max={10}
                      step={1}
                      inputMode="numeric"
                      placeholder="e.g. 8"
                      value={
                        form.weightage == null ? "" : String(form.weightage)
                      }
                      aria-invalid={invalidWeightage || undefined}
                      onChange={(event) => {
                        if (error === weightageInputMessage) setError("");
                        setInvalidWeightageInput(
                          event.target.validity.badInput,
                        );
                        const score =
                          event.target.value === ""
                            ? null
                            : Number(event.target.value);
                        setDirty(true);
                        setForm((previous) => ({
                          ...previous,
                          weightage: score,
                          priority: findingPriority(score),
                        }));
                      }}
                    />
                  </Field>
                  <div
                    className="pb-1"
                    role="status"
                    aria-label="Calculated priority"
                  >
                    <FindingWeightage weightage={form.weightage} />
                  </div>
                </div>
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  1–3 Low · 4–7 Medium · 8–10 High. Priority is calculated
                  automatically. Leave blank while drafting; assess every
                  finding before finalising the SWOT.
                </p>
                {invalidWeightage && (
                  <p className="mt-2 text-xs text-destructive" role="alert">
                    Enter a whole number from 1 to 10.
                  </p>
                )}
              </div>
              {select(
                "response",
                "Management response",
                Object.entries(responseLabels)
                  .filter(([id]) => id)
                  .map(([id, name]) => ({ id, name })),
              )}
            </div>
            {form.response === "MONITOR" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {person("followupOwnerId", "Follow-up owner")}
                {input("reviewDate", "Review date", "date")}
              </div>
            )}
            <details className="rounded-lg border border-border p-4">
              <summary className="cursor-pointer text-sm font-medium">
                Evidence, explanation & confidence
              </summary>
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {select("basis", "Basis", [
                    { id: "MANAGEMENT", name: "Management assessment" },
                    { id: "EVIDENCED", name: "Evidence available" },
                    { id: "NEEDS_CHECKING", name: "Needs checking" },
                  ])}
                  {input("sourceUrl", "Supporting link", "url")}
                </div>
                {area("explanation", "Explanation")}
                {area("impact", "Business impact")}
                {area("evidence", "Evidence or reference")}
                {area("decisionNote", "Decision note (optional)")}
                <p className="text-xs text-muted-foreground">
                  Small supporting files can be attached after saving the
                  finding. Findings marked Needs checking cannot support a new
                  approved objective.
                </p>
              </div>
            </details>
            {!!initial.id && (
              <PlanningEvidence
                document={document}
                findingId={String(initial.id)}
                editable
                expectedRevision={formRevision}
                onUploaded={setFormRevision}
              />
            )}
          </>
        )}
        {kind === "objective" && (compactForm || step === 0) && (
          <>
            <div className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm leading-6 text-foreground">
              <Info size={17} className="mt-1 shrink-0" />
              <p>
                Select the reviewed SWOT findings behind this objective, then
                define its measurable result, target, owner and deadline here.
              </p>
            </div>
            {retainedRestrictedSource ? (
              <p className="rounded-lg border border-border p-3 text-xs leading-5 text-muted-foreground">
                The approved objective retains its reviewed SWOT source. Source
                details are restricted to authorised users.
              </p>
            ) : (
              <SourcePicker
                cycle={document.cycle}
                value={selectedSources}
                onChange={(sources) => {
                  const first = resolvedObjectiveSources(
                    sources,
                    document.cycle,
                    data.documents,
                  )[0];
                  setDirty(true);
                  setError("");
                  setForm((current) => ({
                    ...current,
                    sources,
                    pillar: current.pillar || first?.finding.pillar || "",
                  }));
                }}
              />
            )}
            {!hasObjectiveSource && (
              <p className="text-xs leading-5 text-muted-foreground">
                Select at least one reviewed finding before approval. You can
                save this draft while the evidence is still being reviewed.
              </p>
            )}
          </>
        )}
        {kind === "objective" && (compactForm || step === 1) && (
          <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-4">
              {input(
                "title",
                "Objective / result statement",
                "text",
                "State the measurable result the company intends to achieve.",
              )}
              {area(
                "meaning",
                "What does this mean for the business?",
                "One or two clear sentences describing the outcome.",
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {input("measure", "How will you measure it?")}
                {input("unit", "Unit")}
                {(["baseline", "target"] as const).map((key) => (
                  <Field
                    key={key}
                    label={
                      key === "baseline"
                        ? "Baseline - current value"
                        : "Target - desired value"
                    }
                    hint={
                      key === "baseline"
                        ? "Leave blank if unavailable. A real zero can be entered as 0."
                        : undefined
                    }
                  >
                    <Input
                      className={control}
                      type="number"
                      step="any"
                      value={objectiveMeasures[key]}
                      aria-invalid={objectiveMeasureBadInput[key] || undefined}
                      onChange={(event) => {
                        const value = event.target.value,
                          badInput = event.target.validity.badInput;
                        setDirty(true);
                        setObjectiveMeasures((current) => ({
                          ...current,
                          [key]: value,
                        }));
                        setObjectiveMeasureBadInput((current) => ({
                          ...current,
                          [key]: badInput,
                        }));
                      }}
                    />
                  </Field>
                ))}
              </div>
              {objectiveMeasures.baseline === "" &&
                input(
                  "baselineReason",
                  "Why is the baseline unavailable?",
                  "text",
                  "Explain the missing baseline before submitting for approval.",
                )}
              {select(
                "pillar",
                "Primary pillar",
                data.references.pillars.map((p) => ({
                  id: p.code,
                  name: p.code + " / " + p.name,
                })),
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Priority (1–10)"
                  hint="Enter a whole number. 10 is the highest priority."
                >
                  <Input
                    className={control}
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={objectivePriorityInput}
                    aria-invalid={objectivePriorityInvalid || undefined}
                    onChange={(event) => {
                      setDirty(true);
                      setObjectivePriorityInput(event.target.value);
                      setObjectiveBadInput((current) => ({
                        ...current,
                        priority: event.target.validity.badInput,
                      }));
                    }}
                  />
                </Field>
                <Field
                  label="Weightage (%)"
                  hint={
                    objectiveLimit === null
                      ? "Select a primary pillar first."
                      : `Allowed: 1–${objectiveLimit}% for ${String(form.pillar)}. Up to two decimals.`
                  }
                >
                  <Input
                    className={control}
                    type="number"
                    min={1}
                    max={objectiveLimit ?? undefined}
                    step="0.01"
                    disabled={objectiveLimit === null}
                    value={objectiveWeightInput}
                    aria-invalid={objectiveWeightInvalid || undefined}
                    onChange={(event) => {
                      setDirty(true);
                      setObjectiveWeightInput(event.target.value);
                      setObjectiveBadInput((current) => ({
                        ...current,
                        weightage: event.target.validity.badInput,
                      }));
                    }}
                  />
                </Field>
              </div>
              {(objectivePriorityInvalid || objectiveWeightInvalid) && (
                <p role="alert" className="text-xs text-destructive">
                  {objectivePriorityInvalid
                    ? "Priority must be a whole number from 1 to 10. "
                    : ""}
                  {objectiveWeightInvalid
                    ? objectiveWeightageMessage(String(form.pillar || ""))
                    : ""}
                </p>
              )}
              {allocation && (
                <div
                  role="status"
                  className={`rounded-lg border p-3 text-xs leading-5 ${allocation.balanced ? "border-success/30 bg-success-subtle text-success" : "border-warning/30 bg-warning-subtle text-warning"}`}
                >
                  <p>
                    This objective:{" "}
                    <strong>
                      {objectiveWeightInput === ""
                        ? "Unassigned"
                        : `${objectiveWeightInput}%`}
                    </strong>
                  </p>
                  <p className="mt-1">
                    {String(form.pillar)} pillar total (all objectives):{" "}
                    <strong>
                      {allocation.total}% / {allocation.target}%
                    </strong>
                  </p>
                  <p className="mt-1">
                    {allocation.messages.join(" ")} Values are never adjusted
                    automatically.
                  </p>
                </div>
              )}
              <MultiSelect
                label="QCDSMT alignment"
                options={[
                  { id: "Q", name: "Quality" },
                  { id: "C", name: "Cost" },
                  { id: "D", name: "Delivery" },
                  { id: "S", name: "Safety" },
                  { id: "M", name: "Morale" },
                  { id: "T", name: "Technology" },
                ]}
                value={ids("alignments")}
                onChange={(v) => set("alignments", v)}
              />
              {!ids("alignments").length && (
                <details className="rounded-lg border border-border p-3">
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                    No alignment applies?
                  </summary>
                  <div className="mt-3">
                    {area(
                      "alignmentReason",
                      "Explain why no QCDSMT alignment applies",
                    )}
                  </div>
                </details>
              )}
            </div>
            <QcdsmtGuidance />
          </div>
        )}
        {kind === "objective" && (compactForm || step === 2) && (
          <>
            {person("ownerId", "Objective owner")}
            {dates}
            <MultiSelect
              label="Contributing departments"
              options={data.references.departments}
              value={ids("departmentIds")}
              onChange={(values) => set("departmentIds", values)}
            />
            <p className="text-xs leading-5 text-muted-foreground">
              Once approved, this objective is available for department and
              individual contributions in the same planning period.
            </p>
            {area(
              "selectionReason",
              "Why was this objective selected?",
              "Explain its strategic importance and connection to the reviewed findings.",
            )}
            {area(
              "approach",
              "How is this objective achievable?",
              "Describe the approach, resources and practical capacity to reach the target.",
            )}
            <details className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                Explain the link to another pillar, if needed
              </summary>
              <div className="mt-3">
                {area(
                  "sourceRationale",
                  "Why these findings support the objective",
                  "Required when the selected findings do not match this objective's primary or related pillar.",
                )}
              </div>
            </details>
          </>
        )}
        {kind === "goal" && (compactForm || step === 0) && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-foreground">
              1. Define the result
            </h3>
            {document.kind === "DEPARTMENT" && (
              <p className="text-sm text-muted-foreground">
                Make the goal SMART: specific, measurable, achievable, relevant
                and time-bound. Save an incomplete draft at any time; complete
                these details before approval.
              </p>
            )}
            {document.kind === "COMPANY" ? (
              <>
                <div className="rounded-lg border border-info/20 bg-info-subtle/60 p-3 text-xs leading-5 text-foreground">
                  <p className="font-semibold">
                    Reviewed SWOT → Objective → Linked goal
                  </p>
                  {selectedObjective && hasGoalSource ? (
                    <div className="mt-2 space-y-1">
                      {linkedObjectiveSources.map((source) => (
                        <p key={sourceKey(source)}>
                          {source.finding.code} · {source.finding.title} ·
                          reviewed v{source.version}
                        </p>
                      ))}
                      {!linkedObjectiveSources.length && (
                        <p>
                          Reviewed source details are restricted to authorised
                          users.
                        </p>
                      )}
                      <p className="font-medium">
                        Objective:{" "}
                        {selectedObjective.title || "Untitled draft objective"}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2">
                      Choose a source-linked objective. If the objective has no
                      eligible reviewed source, edit it and link SWOT first.
                    </p>
                  )}
                </div>
                <Field label="Linked objective">
                  <NativeSelect
                    className={control}
                    value={text("objectiveId")}
                    onChange={(event) => set("objectiveId", event.target.value)}
                  >
                    <option value="">
                      Select an objective linked to reviewed SWOT…
                    </option>
                    {selectedObjective && !hasGoalSource && (
                      <option value={selectedObjective.id} disabled>
                        {selectedObjective.title || selectedObjective.code} ·
                        Link reviewed SWOT first
                      </option>
                    )}
                    {eligibleObjectives.map((objective) => (
                      <option key={objective.id} value={objective.id}>
                        {objective.code || "Code pending"} /{" "}
                        {objective.title || "Untitled objective"}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </>
            ) : (
              <>
                <Field
                  label={
                    document.kind === "DEPARTMENT"
                      ? "Approved company objective"
                      : "Approved department goal"
                  }
                  hint={
                    parentOptions.length
                      ? document.kind === "INDIVIDUAL"
                        ? "Choose an approved department goal available to you. Different contributions can support different departments; the employee's EMS department will not change."
                        : document.kind === "DEPARTMENT"
                          ? "Approved company objectives appear here automatically. The selected approved version stays linked to this contribution."
                          : "Choose an approved goal from this team's or position's department."
                      : undefined
                  }
                >
                  <NativeSelect
                    className={control}
                    onFocus={refresh}
                    value={form.parent ? JSON.stringify(form.parent) : ""}
                    onChange={(e) =>
                      set(
                        "parent",
                        e.target.value ? JSON.parse(e.target.value) : null,
                      )
                    }
                  >
                    <option value="">
                      {parentOptions.length
                        ? document.kind === "DEPARTMENT"
                          ? "Select an approved company objective..."
                          : "Select an approved department goal..."
                        : "No eligible approved parent yet"}
                    </option>
                    {document.kind === "INDIVIDUAL" &&
                      !!form.parent &&
                      !parentOptions.some(
                        (option) =>
                          option.value === JSON.stringify(form.parent),
                      ) && (
                        <option value={JSON.stringify(form.parent)} disabled>
                          Previous link — choose an approved department goal
                        </option>
                      )}
                    {parentOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                    {!parentOptions.length &&
                      parentAvailability.unavailableOptions.length > 0 && (
                        <optgroup label="Approved — this department is not included">
                          {parentAvailability.unavailableOptions.map((o) => (
                            <option key={o.value} value={o.value} disabled>
                              {o.label}
                            </option>
                          ))}
                        </optgroup>
                      )}
                  </NativeSelect>
                </Field>
                {!parentOptions.length && (
                  <div
                    role="status"
                    aria-label="Approved parent availability"
                    className="flex min-w-0 items-start gap-3 rounded-lg border border-warning/30 bg-warning-subtle p-4 text-sm text-warning"
                  >
                    <Info size={18} className="mt-0.5 shrink-0" />
                    <div className="min-w-0 space-y-3">
                      <p className="leading-6">{parentAvailability.message}</p>
                      {parentAvailability.unavailableOptions.length > 0 && (
                        <ul className="space-y-2">
                          {parentAvailability.unavailableOptions
                            .slice(0, 3)
                            .map((goal) => (
                              <li
                                key={goal.value}
                                className="break-words rounded-md border border-warning/30 bg-card/70 p-3"
                              >
                                <p className="font-medium">
                                  {goal.code} · {goal.title}
                                </p>
                                <p className="mt-1 text-xs leading-5">
                                  Contributing departments:{" "}
                                  {goal.departmentNames.join(", ") ||
                                    "None selected"}
                                </p>
                              </li>
                            ))}
                        </ul>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={refresh}
                        disabled={busy}
                      >
                        Refresh approved parents
                      </Button>
                    </div>
                  </div>
                )}
                {document.kind !== "INDIVIDUAL" && (
                  <details
                    className="rounded-lg border border-border p-3"
                    open={form.ongoingReason ? true : undefined}
                  >
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                      An essential ongoing responsibility instead?
                    </summary>
                    <div className="mt-3">
                      {area(
                        "ongoingReason",
                        "Explain the responsibility",
                        "If no parent goal applies, explain why this distinct contribution is needed.",
                      )}
                    </div>
                  </details>
                )}
              </>
            )}
            {area(
              "title",
              document.kind === "COMPANY"
                ? "What measurable result do you want?"
                : document.kind === "DEPARTMENT"
                  ? "S — Specific department result"
                  : "What will you contribute?",
            )}
            {["COMPANY", "DEPARTMENT", "INDIVIDUAL"].includes(
              document.kind,
            ) && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {input(
                    "measure",
                    document.kind === "DEPARTMENT"
                      ? "M — Measurable KPI"
                      : "How will you measure it?",
                  )}
                  {input("unit", "Unit")}
                  {input("baseline", "Baseline - current value", "number")}
                  {input("target", "Target - desired value", "number")}
                </div>
                {document.kind === "DEPARTMENT" && (
                  <>
                    {area("definition", "Counting or measurement rule")}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {select(
                        "direction",
                        "Improvement means",
                        goalDirections.map(([id, name]) => ({ id, name })),
                      )}
                      {select(
                        "frequency",
                        "Operating review frequency",
                        calendarFrequencyChoices(calendar).map(([id, name]) => ({ id, name })),
                      )}
                      {input("baselinePeriod", "Baseline period & scope")}
                      {input("source", "Data source")}
                    </div>
                  </>
                )}
                {(form.baseline == null || form.baseline === "") && (
                  <details
                    className="rounded-lg border border-border p-3"
                    open={form.baselineReason ? true : undefined}
                  >
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                      No baseline available?
                    </summary>
                    <div className="mt-3">
                      {input(
                        "baselineReason",
                        "Explain why the baseline is unavailable",
                        "text",
                        "Leave it blank rather than using zero for missing data.",
                      )}
                    </div>
                  </details>
                )}
              </>
            )}
          </section>
        )}
        {kind === "goal" && (compactForm || step === 1) && (
          <section className="space-y-4 border-t border-border pt-5">
            <h3 className="text-sm font-semibold text-foreground">
              2. Responsibility & timing
            </h3>
            {person(
              "ownerId",
              document.kind === "DEPARTMENT"
                ? "Accountable HOD / function manager"
                : "Who owns this result?",
            )}
            {dates}
            {document.kind === "COMPANY" && (
              <div className="space-y-2">
                <MultiSelect
                  label="Contributing departments"
                  options={data.references.departments}
                  value={ids("departmentIds")}
                  onChange={(v) => set("departmentIds", v)}
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  After approval, this goal will appear in these
                  departments&apos; plans for the same planning period. To
                  include another department later, add it in a revision and
                  approve that revision.
                </p>
              </div>
            )}
            {area(
              "approach",
              document.kind === "DEPARTMENT"
                ? "A — Achievable: how will you reach the target?"
                : "How can this result be achieved?",
              "Describe a practical approach using the available resources.",
            )}
            {document.kind === "DEPARTMENT" &&
              area(
                "relevance",
                "R — Relevant: how does this support the company objective?",
                "Explain how this department's result contributes to the selected company objective.",
              )}
            <details className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                Delivery arrangements / existing work
              </summary>
              <div className="mt-3">
                {area(
                  "noActionReason",
                  document.kind === "COMPANY"
                    ? "Where will delivery actions be planned?"
                    : "If no separate action is needed, explain why",
                  document.kind === "COMPANY"
                    ? "For example, Production will plan inspections in its department plan."
                    : "Leave blank when you will add or link delivery actions after saving.",
                )}
              </div>
            </details>
            {document.kind !== "COMPANY" && (
              <p className="text-xs text-muted-foreground">
                After saving, assign relevant KPIs and add or link the delivery
                actions.
              </p>
            )}
          </section>
        )}
        {kind === "assignment" && (compactForm || step === 0) && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-foreground">
              1. Measure & responsibility
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {select(
                "goalId",
                "Contribution goal",
                document.data.goals.map((g) => ({
                  id: g.id,
                  name: g.title || g.code,
                })),
              )}
              {select(
                "definitionId",
                "KRA / KPI definition",
                data.definitions.map((d) => ({
                  id: d.id,
                  name: `${data.kras.find((k) => k.id === d.kraId)?.name} / ${d.name}`,
                })),
              )}
            </div>
            {definition && (
              <div className="rounded-lg bg-muted p-3 text-sm">
                <strong>{definition.name}</strong>
                <p>{definition.meaning}</p>
                <p className="mt-1 text-xs">
                  Unit: {definition.unit} · {definition.direction}
                </p>
                <details className="mt-3 border-t border-border pt-2 text-xs">
                  <summary className="cursor-pointer font-medium">
                    Calculation & aggregation
                  </summary>
                  <p className="mt-2 leading-5">
                    {definition.formula === "DIRECT"
                      ? definition.inputA
                      : `${definition.inputA} ÷ ${definition.inputB}${definition.formula === "PERCENT" ? " × 100" : ""}`}
                    {" · "}Aggregation: {definition.aggregation}
                  </p>
                </details>
              </div>
            )}
            {dates}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {person("ownerId", "Accountable KPI owner")}
              {input("source", "Data source")}
              {person("providerId", "Data provider")}
              {person("verifierId", "Independent verifier")}
              {input("baseline", "Baseline", "number")}
            </div>
            {form.baseline == null && (
              <details className="rounded-lg border border-border p-3">
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                  No baseline available?
                </summary>
                <div className="mt-3">
                  {input("baselineReason", "Why the baseline is unavailable")}
                </div>
              </details>
            )}
          </section>
        )}
        {kind === "assignment" && (compactForm || step === 1) && (
          <section className="space-y-4 border-t border-border pt-5">
            <h3 className="text-sm font-semibold text-foreground">
              2. Reporting
            </h3>
            <PlanningCalendarFields
              calendar={calendar}
              context={{ documentId: document.id, assignmentId: typeof initial.id === "string" ? initial.id : undefined, startDate: text("startDate"), endDate: text("endDate"), ownerId: text("ownerId") }}
              people={data.references.people}
              values={{ ownerId: text("ownerId"), providerId: text("providerId"), verifierId: text("verifierId") }}
              onResponsibility={set}
              disabled={busy}
              clearsTargets
              onChange={(selected) => {
                setDirty(true);
                setForm((current) => ({ ...current, calendar: selected, useCurrentCalendar: true, targets: [] }));
              }}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {select(
                "updateFrequency",
                "Result update frequency",
                calendarFrequencyChoices(calendar).map(([id, name]) => ({ id, name })),
              )}
              {select(
                "reviewFrequency",
                "Management review frequency",
                calendarFrequencyChoices(calendar, "review").map(([id, name]) => ({ id, name })),
              )}
            </div>
            {calendar?.source !== "AREA_02" && data.references.calendars === undefined && <details className="rounded-lg border border-border p-4">
              <summary className="cursor-pointer text-sm font-medium">
                Reporting calendar & submission deadline
              </summary>
              <div className="mt-3 space-y-4">
                <p className="text-xs text-muted-foreground">
                  Uses the saved organisation work settings and recorded holidays.{" "}
                  · {calendar?.timeZone || data.references.timeZone || "UTC"}
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Week starts on">
                    <NativeSelect
                      className={control}
                      value={calendar?.weekStart ?? 1}
                      onChange={(event) =>
                        setCalendar("weekStart", Number(event.target.value))
                      }
                    >
                      {[
                        "Sunday",
                        "Monday",
                        "Tuesday",
                        "Wednesday",
                        "Thursday",
                        "Friday",
                        "Saturday",
                      ].map((day, index) => (
                        <option key={day} value={index}>
                          {day}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Field label="Every-two-weeks anchor date">
                    <Input
                      className={control}
                      type="date"
                      value={calendar?.fortnightAnchor || ""}
                      onChange={(event) =>
                        setCalendar("fortnightAnchor", event.target.value)
                      }
                    />
                  </Field>
                  <Field label="Twice-monthly first period ends on day">
                    <Input
                      className={control}
                      type="number"
                      min={1}
                      max={28}
                      value={calendar?.twiceMonthlySplit ?? 15}
                      onChange={(event) =>
                        setCalendar(
                          "twiceMonthlySplit",
                          Number(event.target.value),
                        )
                      }
                    />
                  </Field>
                  <Field
                    label="Submit within days after the period ends"
                    hint="Separate from how often results are updated or management reviews them."
                  >
                    <Input
                      className={control}
                      type="number"
                      min={0}
                      max={365}
                      value={calendar?.submissionDueDays ?? 0}
                      onChange={(event) =>
                        setCalendar(
                          "submissionDueDays",
                          Number(event.target.value),
                        )
                      }
                    />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">
                  Daily non-working dates are Not scheduled. They have no target
                  and are never treated as zero. Saved assignments retain their
                  calendar version.
                </p>
              </div>
            </details>}
          </section>
        )}
        {kind === "assignment" && (compactForm || step === 2) && (
          <section className="space-y-4 border-t border-border pt-5">
            <h3 className="text-sm font-semibold text-foreground">
              3. Period targets
            </h3>
            {select("targetMode", "Period target method", [
              { id: "SAME", name: "Same target for every period" },
              { id: "VARIED", name: "Set each period separately" },
            ])}
            {form.targetMode === "SAME" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {input(
                  "target",
                  definition?.direction === "RANGE"
                    ? "Lower limit"
                    : "Target for each period",
                  "number",
                )}
                {definition?.direction === "RANGE" &&
                  input("upper", "Upper limit", "number")}
              </div>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={generatingPeriods || busy}
                  onClick={() => void generatePeriods()}
                >
                  Generate / refresh periods
                </Button>
                <div className="max-h-80 overflow-auto">
                  {((form.targets || []) as TargetPeriod[]).map((p, index) => (
                    <div
                      key={p.id}
                      className="grid grid-cols-2 gap-3 border-b border-border py-2 sm:grid-cols-3"
                    >
                      <span className="text-xs self-center">
                        {calendarPeriodLabel(p)}
                        <PlanningPeriodDeadlines period={p} />
                      </span>
                      <Input
                        aria-label={`Target ${calendarPeriodLabel(p)}`}
                        className={control}
                        type="number"
                        disabled={p.scheduled === false}
                        step="any"
                        value={p.target ?? ""}
                        onChange={(e) =>
                          set(
                            "targets",
                            (form.targets as TargetPeriod[]).map((r, i) =>
                              i === index
                                ? {
                                    ...r,
                                    target:
                                      e.target.value === ""
                                        ? null
                                        : Number(e.target.value),
                                  }
                                : r,
                            ),
                          )
                        }
                      />
                      {definition?.direction === "RANGE" && (
                        <Input
                          aria-label={`Upper limit ${calendarPeriodLabel(p)}`}
                          className={control}
                          type="number"
                          disabled={p.scheduled === false}
                          step="any"
                          value={p.upper ?? ""}
                          onChange={(e) =>
                            set(
                              "targets",
                              (form.targets as TargetPeriod[]).map((r, i) =>
                                i === index
                                  ? {
                                      ...r,
                                      upper:
                                        e.target.value === ""
                                          ? null
                                          : Number(e.target.value),
                                    }
                                  : r,
                              ),
                            )
                          }
                        />
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Annual targets are never divided automatically. Blank targets
              remain missing; zero is a valid value.
            </p>
          </section>
        )}
        {kind === "action" && (compactForm || step === 0) && (
          <>
            {input("title", "Delivery action")}
            {select(
              "goalId",
              "Contribution goal",
              document.data.goals.map((g) => ({
                id: g.id,
                name: g.title || g.code,
              })),
            )}
          </>
        )}
        {kind === "action" && (compactForm || step === 1) && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {person("ownerId", "Responsible person")}
              {input("dueDate", "Due date", "date")}
            </div>
            {area("expectedResult", "Expected result")}
            {area(
              "completionEvidence",
              "Evidence required to confirm completion",
            )}
            {!!form.goalId && <ActionMilestoneFields draft={milestones} />}
            <details className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                Support & dependencies
              </summary>
              <div className="mt-3 space-y-4">
                {area("support", "Support / dependencies (optional)")}
                {select(
                  "parentActionId",
                  "Parent action (optional)",
                  document.data.actions
                    .filter((a) => a.id !== initial.id)
                    .map((a) => ({ id: a.id, name: a.title || a.code })),
                )}
              </div>
            </details>
            <details>
              <summary className="cursor-pointer text-sm">
                Related reviewed SWOT findings (optional)
              </summary>
              <div className="mt-3">
                <SourcePicker
                  cycle={document.cycle}
                  value={(form.sources || []) as SourceLink[]}
                  onChange={(v) => set("sources", v)}
                />
              </div>
            </details>
          </>
        )}
        {(compactForm || isReview) && (
          <>
            <details
              open={!compactForm || undefined}
              className="rounded-xl border border-border bg-muted p-4"
            >
              <summary className="cursor-pointer text-sm font-semibold text-foreground">
                Check your draft
              </summary>
              <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {reviewRows.map(([label, entry]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-1 break-words text-sm text-foreground">
                      {entry}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
            {!compactForm && (
              <div className="flex gap-3 rounded-lg border border-info/20 bg-info-subtle/50 p-4 text-xs leading-5 text-muted-foreground">
                <Info size={17} className="mt-0.5 shrink-0 text-info" />
                <p>
                  Save this draft to the plan. Missing details can be filled in
                  later; the whole plan is checked before approval.
                </p>
              </div>
            )}
            {!!initial.id &&
              !document.versions.some((v) =>
                [
                  ...v.data.findings,
                  ...v.data.objectives,
                  ...v.data.goals,
                  ...v.data.assignments,
                  ...v.data.actions,
                ].some((item) => item.id === initial.id),
              ) && (
                <Button
                  type="button"
                  variant="destructive"
                  className="mr-auto"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !(await confirm({
                        title: "Delete this draft item?",
                        description:
                          "Delete this unreviewed draft item? Linked records cannot be deleted.",
                        confirmLabel: "Delete",
                        destructive: true,
                      }))
                    )
                      return;
                    try {
                      await run(
                        "DELETE_ITEM",
                        { kind, id: initial.id },
                        document.id,
                        formRevision,
                      );
                      onClose();
                    } catch (e) {
                      setError(formError(e));
                    }
                  }}
                >
                  Delete draft item
                </Button>
              )}
          </>
        )}
        <p className="border-t border-border pt-3 text-[11px] leading-5 text-muted-foreground">
          {initial.code
            ? "Code: " + String(initial.code)
            : "Code is generated when you save."}{" "}
          / Planning period {planningPeriodLabel(document.cycle)}
        </p>
      </form>
    </Modal>
  );
}

export function PlanSettings({
  document,
  onClose,
}: {
  document: PlanningDocument;
  onClose: () => void;
}) {
  const { data, run, busy } = usePlanning();
  const [formRevision] = useState(data.revision);
  const [form, setForm] = useState({
      ...document.data,
      calendar: savedPlanningCalendar(document, data.references),
      startDate:
        document.data.startDate ||
        planningPeriodBounds(document.cycle)?.startDate ||
        "",
      endDate:
        document.data.endDate ||
        planningPeriodBounds(document.cycle)?.endDate ||
        "",
    }),
    [error, setError] = useState("");
  const access = data.documents.find((d) => d.id === document.id)!.permissions;
  const canChangeOwner = document.kind !== "SWOT" || access.canConfigure;
  const bounds = calendarDateBounds(form.calendar, planningPeriodBounds(document.cycle)?.startDate, planningPeriodBounds(document.cycle)?.endDate);
  const change = (key: string, value: unknown) =>
    setForm((f) => ({ ...f, [key]: value }));
  const people = data.references.people.map((p) => ({
    id: p.id,
    name: `${p.name} · ${p.position}`,
  }));
  async function save() {
    try {
      const payload: Record<string, unknown> = {
        title: form.title,
        startDate: form.startDate,
        endDate: form.endDate,
        ...(form.calendar?.source === "AREA_02" ? { calendar: { id: form.calendar.id, version: form.calendar.version } } : {}),
      };
      if (canChangeOwner) payload.ownerId = form.ownerId;
      if (access.canConfigure)
        Object.assign(payload, {
          approverId: form.approverId,
          contributorIds: form.contributorIds,
          coordinatorIds: form.coordinatorIds,
        });
      await run("SAVE_SETTINGS", payload, document.id, formRevision);
      onClose();
    } catch (e) {
      setError(formError(e));
    }
  }
  return (
    <Modal
      title={document.kind === "SWOT" ? "Assessment settings" : "Plan settings"}
      description={`${document.code} · ${document.data.title} · Planning period ${planningPeriodLabel(document.cycle)}`}
      onClose={onClose}
    >
      <div className="space-y-5">
        <ErrorList error={error} />
        <p className="rounded-lg bg-muted p-3 text-xs leading-5 text-muted-foreground">These are the saved settings for {document.kind === "SWOT" ? "this SWOT assessment" : "this plan"}. When it was first created, EMS generated its name and period dates and selected available owner/reviewer defaults. They may have been updated since creation. Owner, reviewer and contributor selections below control responsibility and access; the dates control this plan&apos;s period.</p>
        <Field label="Plan name">
          <Input
            className={control}
            value={form.title}
            onChange={(e) => change("title", e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {["startDate", "endDate"].map((key) => (
            <Field
              key={key}
              label={key === "startDate" ? "Start date" : "End date"}
            >
              <Input
                className={control}
                type="date"
                min={bounds.startDate}
                max={bounds.endDate}
                value={form[key as "startDate"]}
                onChange={(e) => change(key, e.target.value)}
              />
            </Field>
          ))}
        </div>
        {document.kind !== "SWOT" && <PlanningCalendarFields
          calendar={form.calendar}
          context={{ documentId: document.id, startDate: form.startDate, endDate: form.endDate, ownerId: form.ownerId }}
          people={data.references.people}
          values={{ ...(canChangeOwner ? { ownerId: form.ownerId } : {}), ...(access.canConfigure ? { approverId: form.approverId } : {}) }}
          onResponsibility={change}
          disabled={busy || !access.canEdit || document.status === "APPROVED"}
          onChange={(calendar) => change("calendar", calendar)}
        />}
        {["ownerId", ...(access.canConfigure ? ["approverId"] : [])].map(
          (key) => (
            <Field
              key={key}
              label={
                key === "ownerId" ? "Plan owner" : "Single authorised approver"
              }
            >
              <NativeSelect
                className={control}
                value={form[key as "ownerId"]}
                disabled={key === "ownerId" && !canChangeOwner}
                onChange={(e) => change(key, e.target.value)}
              >
                <option value="">Select...</option>
                {people
                  .filter(
                    (p) =>
                      key !== "approverId" ||
                      data.references.people.some(
                        (m) =>
                          m.id === p.id &&
                          (["ADMIN", "SUPER_ADMIN", "MANAGEMENT"].includes(
                            m.role,
                          ) ||
                            (!["SWOT", "COMPANY"].includes(document.kind) &&
                              m.role === "HOD" &&
                              m.departmentId === document.departmentId)),
                      ),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </NativeSelect>
            </Field>
          ),
        )}
        {access.canConfigure && (
          <>
            <MultiSelect
              label="Planning coordinators"
              options={people}
              value={form.coordinatorIds}
              onChange={(v) => change("coordinatorIds", v)}
            />
            {document.kind === "SWOT" && (
              <MultiSelect
                label="Selected SWOT contributors (confidential access)"
                options={people}
                value={form.contributorIds}
                onChange={(v) => change("contributorIds", v)}
              />
            )}
            {["TEAM", "POSITION"].includes(document.kind) && (
              <section className="space-y-3 rounded-lg border border-border p-4">
                <h3 className="text-sm font-medium">Plan membership</h3>
                <p className="text-xs text-muted-foreground">
                  {form.contributorIds
                    .map(
                      (id) =>
                        data.references.people.find(
                          (person) => person.id === id,
                        )?.name || "Former member",
                    )
                    .join(", ") || "No members assigned"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Approved membership is preserved after transfers. Refresh
                  members explicitly in this draft and approve the revision to
                  change responsibility.
                </p>
                <Button
                  variant="outline"
                  disabled={
                    document.kind === "POSITION"
                      ? !(data.references.positions || []).some(
                          (position) => position.id === document.scopeId,
                        )
                      : !data.references.teams.some(
                          (team) => team.id === document.scopeId,
                        )
                  }
                  onClick={() =>
                    change(
                      "contributorIds",
                      document.kind === "POSITION"
                        ? data.references.positions?.find(
                            (position) => position.id === document.scopeId,
                          )?.holderIds || []
                        : data.references.teams.find(
                            (team) => team.id === document.scopeId,
                          )?.memberIds || [],
                    )
                  }
                >
                  Use current{" "}
                  {document.kind === "POSITION"
                    ? "position holders"
                    : "team members"}
                </Button>
              </section>
            )}
          </>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            Save settings
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function DefinitionEditor({ onClose }: { onClose: () => void }) {
  const { data, run, busy } = usePlanning();
  const [formRevision] = useState(data.revision);
  const [form, setForm] = useState<Record<string, string>>({
      direction: "LOWER",
      formula: "DIRECT",
      aggregation: "SUM",
    }),
    [error, setError] = useState("");
  const field = (key: string, label: string, options?: [string, string][]) => (
    <Field label={label}>
      {options ? (
        <NativeSelect
          className={control}
          value={form[key] || ""}
          onChange={(e) =>
            setForm({
              ...form,
              [key]: e.target.value,
              ...(key === "formula"
                ? { aggregation: e.target.value === "DIRECT" ? "SUM" : "RATIO" }
                : {}),
              ...(key === "kraId" && e.target.value
                ? { adaptedKraFromId: "", kraName: "" }
                : {}),
            })
          }
        >
          <option value="">Select...</option>
          {options.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </NativeSelect>
      ) : (
        <Input
          className={control}
          value={form[key] || ""}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        />
      )}
    </Field>
  );
  return (
    <Modal title="Create or adapt a KPI definition" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await run("SAVE_DEFINITION", form, undefined, formRevision);
            onClose();
          } catch (c) {
            setError(formError(c));
          }
        }}
      >
        <ErrorList error={error} />
        <Field
          label="Start from an existing KPI (optional)"
          hint="Select a definition to adapt it. The original remains unchanged and its reference is retained."
        >
          <NativeSelect
            className={control}
            value={form.adaptedFromId || ""}
            onChange={(e) => {
              const definition = data.definitions.find(
                (item) => item.id === e.target.value,
              );
              if (!definition) {
                setForm({
                  direction: "LOWER",
                  formula: "DIRECT",
                  aggregation: "SUM",
                });
                return;
              }
              setForm({
                adaptedFromId: definition.id,
                kraId: definition.kraId,
                name: `${definition.name} (adapted)`,
                meaning: definition.meaning,
                unit: definition.unit,
                direction: definition.direction,
                formula: definition.formula,
                aggregation: definition.aggregation,
                inputA: definition.inputA,
                inputB: definition.inputB,
              });
            }}
          >
            <option value="">Create a new definition</option>
            {data.definitions.map((definition) => (
              <option key={definition.id} value={definition.id}>
                {definition.code} · {definition.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {field(
          "kraId",
          "Responsibility area (KRA)",
          data.kras.map((k) => [k.id, k.name]),
        )}
        {!form.kraId && (
          <>
            <Field
              label="Adapt an existing KRA (optional)"
              hint="Keep a reference to the responsibility area you started from; the original is unchanged."
            >
              <NativeSelect
                className={control}
                value={form.adaptedKraFromId || ""}
                onChange={(event) => {
                  const source = data.kras.find(
                    (kra) => kra.id === event.target.value,
                  );
                  setForm((current) => ({
                    ...current,
                    adaptedKraFromId: source?.id || "",
                    kraName: source ? `${source.name} (adapted)` : "",
                  }));
                }}
              >
                <option value="">Create a new KRA</option>
                {data.kras.map((kra) => (
                  <option key={kra.id} value={kra.id}>
                    {kra.code} · {kra.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {field("kraName", "New KRA name")}
          </>
        )}
        {field("name", "KPI name")}
        {field("meaning", "Meaning")}
        {field("unit", "Unit")}
        {field("direction", "Good performance means", [
          ["HIGHER", "Higher"],
          ["LOWER", "Lower"],
          ["RANGE", "Within a range"],
          ["ZERO", "Zero"],
          ["MILESTONE", "Milestone achieved"],
        ])}
        {field("formula", "Calculation", [
          ["DIRECT", "Direct reading"],
          ["RATIO", "A / B"],
          ["PERCENT", "A / B × 100"],
        ])}
        {field("inputA", "Input A / reading name")}
        {form.formula !== "DIRECT" && field("inputB", "Input B / denominator")}
        {field(
          "aggregation",
          "Across periods",
          form.formula !== "DIRECT"
            ? [["RATIO", "Recalculate from total inputs"]]
            : [
                ["SUM", "Sum"],
                ["CLOSING", "Closing value"],
                ["MILESTONE", "Milestone"],
              ],
        )}
        <p className="text-xs text-muted-foreground">
          Definitions are shared. Each plan keeps its own targets and
          frequencies. Existing definitions are preserved when you adapt them.
        </p>
        <Button type="submit" disabled={busy}>
          Save definition
        </Button>
      </form>
    </Modal>
  );
}
