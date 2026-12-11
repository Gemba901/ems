"use client";

import { Table } from "@/components/ui/table";
import { NativeSelect } from "@/components/ui/native-select";
import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  ClipboardList,
  MessagesSquare,
  SearchCheck,
} from "lucide-react";
import type {
  IntelligenceMeasure,
  IntelligencePeriod,
  IntelligenceView,
} from "@/services/leadership-excellence/performance-intelligence/types";
import {
  calendarDateLabel,
  calendarPeriodLabel,
} from "@/services/leadership-excellence/calendar-display";
import { planningPeriodLabel } from "@/services/leadership-excellence/performance-planning/planning-period";
import { Button, card, control } from "../performance-planning/PlanningUi";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Badge,
  DeliveryTables,
  intelligenceNumber,
  intelligenceTime,
  MeasureTable,
} from "./IntelligenceContent";
import { MonitoringPanel } from "./MonitoringPanel";
import { DevelopmentPanel } from "./DevelopmentPanel";
import { MeasureSourceLinks, PeriodSourceLinks } from "./ReportSourceLinks";

type Tab = "measures" | "monitoring" | "delivery" | "development";
const tabs = [
  { id: "measures" as const, label: "Measures & trends", icon: BarChart3 },
  { id: "monitoring" as const, label: "Monitoring", icon: SearchCheck },
  { id: "delivery" as const, label: "Actions & support", icon: ClipboardList },
  {
    id: "development" as const,
    label: "Reviews & development",
    icon: MessagesSquare,
  },
];
const statusLabels: Record<IntelligencePeriod["status"], string> = {
  VERIFIED: "Verified",
  SUBMITTED: "Awaiting verification",
  DRAFT: "Draft",
  RETURNED: "Returned",
  MISSING: "Missing result",
  NOT_DUE: "Not due",
  NOT_SCHEDULED: "Not scheduled",
};
const directions: Record<string, string> = {
  HIGHER: "Higher is better",
  LOWER: "Lower is better",
  RANGE: "Stay within the target range",
  ZERO: "Zero is the target",
  MILESTONE: "Milestone completion",
  MAINTAIN_MIN: "Maintain the minimum target",
  MAINTAIN_MAX: "Stay within the maximum target",
};
const finite = (value: number | null): value is number =>
  value !== null && Number.isFinite(value);
const actualOf = (period: IntelligencePeriod): number | null =>
  period.verifiedAt && finite(period.officialActual)
    ? period.officialActual
    : null;
const targetLabel = (target: number | null, upper: number | null) =>
  `${intelligenceNumber(target)}${target !== null && upper !== null ? ` – ${intelligenceNumber(upper)}` : ""}`;

/** Read-only analysis of the same permission-filtered records as the dashboard. */
export function IntelligenceAnalysis({
  data,
  onSelect,
  initialMeasureKey,
  initialTab,
}: {
  data: IntelligenceView;
  onSelect: (key: string) => void;
  initialMeasureKey?: string;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab || "measures");
  const [selectedKey, setSelectedKey] = useState(initialMeasureKey || "");
  const measureHeading = useRef<HTMLHeadingElement>(null);
  const measures = [...data.kpis, ...data.measuredResults];
  const selected =
    measures.find((measure) => measure.key === selectedKey) || measures[0];
  function selectFromRegister(key: string) {
    setSelectedKey(key);
    measureHeading.current?.focus({ preventScroll: true });
    measureHeading.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }

  return (
    <div className="space-y-5" data-analysis-workspace>
      <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="gap-5">
        <TabsList
          data-print-hidden
          variant="line"
          aria-label="Analysis sections"
          className="h-auto w-full flex-wrap justify-start rounded-xl border border-border bg-card p-1.5 shadow-sm"
        >
          {tabs.map(({ id: tabId, label, icon: Icon }) => (
            <TabsTrigger key={tabId} value={tabId} className="min-h-10 flex-none gap-2 px-4">
              <Icon size={17} aria-hidden="true" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={tab} className="space-y-5">
        {tab === "measures" && (
          <>
            <section className={card}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">Explore a measure</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Follow its results over time and compare reporting periods.
                  </p>
                </div>
                <span className="text-sm text-muted-foreground">
                  {measures.length} approved measures
                </span>
              </div>
              {selected ? (
                <>
                  <label
                    data-print-hidden
                    className="mt-4 block text-sm font-medium text-foreground"
                  >
                    Measure to analyse
                    <NativeSelect
                      className={control}
                      value={selected.key}
                      onChange={(event) => setSelectedKey(event.target.value)}
                    >
                      {measures.map((measure) => (
                        <option key={measure.key} value={measure.key}>
                          {measure.name} · {measure.code} ·{" "}
                          {measure.personName ||
                            measure.departmentName ||
                            measure.scope}{" "}
                          · {planningPeriodLabel(measure.cycle)} · v
                          {measure.version}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                    <div className="min-w-0">
                      <h3
                        ref={measureHeading}
                        tabIndex={-1}
                        className="break-words text-base font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        {selected.name}
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        {selected.code} ·{" "}
                        {selected.departmentName || selected.scope}
                        {selected.personName
                          ? ` · ${selected.personName}`
                          : ""}{" "}
                        · {planningPeriodLabel(selected.cycle)} · Approved
                        version {selected.version}
                      </p>
                      {!selected.current && (
                        <div className="mt-2">
                          <Badge>Earlier approved version</Badge>
                        </div>
                      )}
                    </div>
                    <Button
                      data-print-hidden
                      variant="outline"
                      size="sm"
                      onClick={() => onSelect(selected.key)}
                    >
                      Definition & source{" "}
                      <ArrowRight size={14} aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="mt-4 border-t border-border pt-3">
                    <MeasureSourceLinks measure={selected} />
                  </div>
                </>
              ) : (
                <p className="mt-5 rounded-lg bg-muted px-4 py-6 text-sm text-muted-foreground">
                  No approved measures match these filters. Choose another
                  planning period or widen your filters to begin an analysis.
                </p>
              )}
            </section>
            {selected && (
              <MeasureAnalysis key={selected.key} measure={selected} />
            )}
            <details className={`${card} !p-0`}>
              <summary className="cursor-pointer px-4 py-4 text-sm font-semibold text-foreground sm:px-6">
                All measures · {measures.length} records
              </summary>
              <div className="space-y-4 border-t border-border p-3 sm:p-4">
                <MeasureTable
                  title="Assigned KPIs"
                  description="Verified values and completeness for the selected filters."
                  measures={data.kpis}
                  onSelect={selectFromRegister}
                />
                <MeasureTable
                  title="Company and goal measures"
                  description="Independent company and goal results, kept separate from employee KPI achievement."
                  measures={data.measuredResults}
                  onSelect={selectFromRegister}
                />
              </div>
            </details>
          </>
        )}
        {tab === "monitoring" && (
          <MonitoringPanel
            monitoring={data.monitoring}
            measures={data.kpis}
            onSelect={onSelect}
          />
        )}
        {tab === "delivery" && <DeliveryTables data={data} />}
        {tab === "development" && (
          <DevelopmentPanel development={data.development} />
        )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MeasureAnalysis({ measure }: { measure: IntelligenceMeasure }) {
  const periods = [...measure.periods].sort(
    (a, b) =>
      a.start.localeCompare(b.start) ||
      a.end.localeCompare(b.end) ||
      a.id.localeCompare(b.id),
  );
  const verified = periods.filter((period) => actualOf(period) !== null);
  const defaults = verified.length >= 2 ? verified : periods;
  const [aId, setAId] = useState(defaults.at(-2)?.id || "");
  const [bId, setBId] = useState(defaults.at(-1)?.id || "");
  const periodA = periods.find((period) => period.id === aId);
  const periodB = periods.find((period) => period.id === bId);
  const actualA = periodA ? actualOf(periodA) : null;
  const actualB = periodB ? actualOf(periodB) : null;
  const difference =
    actualA !== null && actualB !== null && aId !== bId
      ? actualB - actualA
      : null;
  const hasProvisional = periods.some(
    (period) => period.provisionalActual !== null,
  );
  const hasSources = periods.some(
    (period) => period.inputA !== null || period.inputB !== null,
  );
  const summary = [
    ["Verified actual", intelligenceNumber(measure.officialActual)],
    [
      "Comparable target",
      targetLabel(measure.comparableTarget, measure.comparableUpper),
    ],
    ["Gap (actual − target)", intelligenceNumber(measure.gap)],
  ];

  return (
    <>
      <section className={`${card} !p-0 overflow-hidden`}>
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold">Result trend</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {measure.unit || "Unit not specified"} ·{" "}
              {directions[measure.direction] ||
                "Compare with the approved target"}
            </p>
          </div>
          <Badge tone={measure.coverage.partial ? "warning" : "neutral"}>
            {measure.coverage.verified} / {measure.coverage.scheduled} periods
            verified
          </Badge>
        </div>
        <div className="grid grid-cols-1 divide-y divide-border border-y border-border bg-muted sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {summary.map(([label, value]) => (
            <div key={label} className="px-4 py-3 sm:px-6">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {value}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  {value !== "—" ? measure.unit : ""}
                </span>
              </p>
            </div>
          ))}
        </div>
        <div className="px-4 py-4 sm:px-6">
          <TrendChart periods={periods} unit={measure.unit} />
          {measure.comparisonNote && (
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              {measure.comparisonNote}
            </p>
          )}
        </div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">Compare two periods</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Compare this measure within approved version {measure.version}. Values
          keep their original units and reporting durations.
        </p>
        {periods.length < 2 ? (
          <p className="mt-4 rounded-lg bg-muted p-4 text-sm text-muted-foreground">
            At least two reporting periods are needed for a comparison.
          </p>
        ) : (
          <>
            <div data-print-hidden className="mt-4 grid gap-4 md:grid-cols-2">
              <label className="text-sm font-medium text-foreground">
                Period A
                <NativeSelect
                  className={control}
                  value={aId}
                  onChange={(event) => setAId(event.target.value)}
                >
                  <option value="">Select a period</option>
                  {periods.map((period) => (
                    <option
                      key={period.id}
                      value={period.id}
                      disabled={period.id === bId}
                    >
                      {calendarPeriodLabel(period)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="text-sm font-medium text-foreground">
                Period B
                <NativeSelect
                  className={control}
                  value={bId}
                  onChange={(event) => setBId(event.target.value)}
                >
                  <option value="">Select a period</option>
                  {periods.map((period) => (
                    <option
                      key={period.id}
                      value={period.id}
                      disabled={period.id === aId}
                    >
                      {calendarPeriodLabel(period)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            </div>
            <div
              className="mt-4 grid gap-3 rounded-lg border border-border bg-muted p-4 sm:grid-cols-3"
              aria-live="polite"
            >
              {[
                { label: "Period A", period: periodA, actual: actualA },
                { label: "Period B", period: periodB, actual: actualB },
              ].map(({ label, period, actual }) => (
                <div key={label}>
                  <p className="text-xs font-medium text-muted-foreground">
                    {label} ·{" "}
                    {period ? calendarPeriodLabel(period) : "Not selected"}
                  </p>
                  <p className="mt-2 text-lg font-semibold tabular-nums">
                    {intelligenceNumber(actual)}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      {actual !== null ? measure.unit : ""}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Target:{" "}
                    {period ? targetLabel(period.target, period.upper) : "—"}
                  </p>
                  {period?.correctionPending && (
                    <p className="mt-1 text-xs text-warning">
                      Correction pending · verified value retained
                    </p>
                  )}
                </div>
              ))}
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Difference (B − A)
                </p>
                <p className="mt-2 text-lg font-semibold tabular-nums">
                  {difference !== null && difference > 0 ? "+" : ""}
                  {intelligenceNumber(difference)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    {difference !== null ? measure.unit : ""}
                  </span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {difference === null
                    ? "Select two distinct periods with verified results."
                    : "Change in the recorded value; assess against each period’s target."}
                </p>
              </div>
            </div>
          </>
        )}
      </section>

      <section className={`${card} !p-0 overflow-hidden`}>
        <div className="px-4 py-4 sm:px-6">
          <h2 className="text-lg font-semibold">
            Reporting periods{" "}
            <span className="font-normal text-muted-foreground">
              ({periods.length})
            </span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Each row retains its applicable target and verification status.
            Missing entries stay blank.
          </p>
        </div>
        {!periods.length ? (
          <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground sm:px-6">
            No reporting periods match the selected dates.
          </p>
        ) : (
          <div
            role="region"
            aria-label="Reporting period analysis"
            tabIndex={0}
            className="overflow-x-auto"
            data-report-scroll
          >
            <Table className="w-full min-w-[850px] text-left text-sm">
              <thead className="border-y border-border bg-muted text-xs text-muted-foreground">
                <tr>
                  {[
                    "Reporting period",
                    "Target",
                    "Verified actual",
                    "Gap",
                    ...(hasProvisional ? ["Unverified entry"] : []),
                    ...(hasSources ? ["Source figures"] : []),
                    "Status & verification",
                  ].map((label) => (
                    <th
                      key={label}
                      scope="col"
                      className="px-4 py-3 font-semibold"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {periods.map((period) => (
                  <tr key={period.id} className="hover:bg-muted/60">
                    <td className="min-w-48 px-4 py-3 align-top">
                      <p className="font-medium text-foreground">
                        {calendarPeriodLabel(period)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Due {calendarDateLabel(period.dueDate)}
                      </p>
                      {period.partial && (
                        <div className="mt-1">
                          <Badge tone="warning">
                            Partially within date filter
                          </Badge>
                        </div>
                      )}
                      <PeriodSourceLinks
                        period={period}
                        cycle={measure.cycle}
                      />
                    </td>
                    <td className="px-4 py-3 align-top tabular-nums">
                      {targetLabel(period.target, period.upper)}
                    </td>
                    <td className="px-4 py-3 align-top font-semibold tabular-nums">
                      {intelligenceNumber(actualOf(period))}
                    </td>
                    <td className="px-4 py-3 align-top tabular-nums">
                      {intelligenceNumber(
                        actualOf(period) === null ? null : period.gap,
                      )}
                    </td>
                    {hasProvisional && (
                      <td className="px-4 py-3 align-top tabular-nums text-muted-foreground">
                        {intelligenceNumber(period.provisionalActual)}
                      </td>
                    )}
                    {hasSources && (
                      <td className="min-w-44 px-4 py-3 align-top text-xs leading-5 text-muted-foreground">
                        <p>
                          {measure.definition?.inputA || "Input A"}:{" "}
                          {intelligenceNumber(period.inputA)}
                        </p>
                        {(measure.definition?.inputB ||
                          period.inputB !== null) && (
                          <p>
                            {measure.definition?.inputB || "Input B"}:{" "}
                            {intelligenceNumber(period.inputB)}
                          </p>
                        )}
                      </td>
                    )}
                    <td className="min-w-48 px-4 py-3 align-top">
                      <Badge
                        tone={
                          period.status === "VERIFIED"
                            ? "good"
                            : ["MISSING", "RETURNED", "SUBMITTED"].includes(
                                  period.status,
                                )
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {statusLabels[period.status]}
                      </Badge>
                      {period.correctionPending && (
                        <p className="mt-1 text-xs text-warning">
                          Correction pending · verified value retained
                        </p>
                      )}
                      {period.verifiedAt && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Verified {intelligenceTime(period.verifiedAt)}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}

/** Lines break at missing/unverified entries; a missing result is never zero. */
function TrendChart({
  periods,
  unit,
}: {
  periods: IntelligencePeriod[];
  unit: string;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => {
      const nextWidth = Math.floor(element.getBoundingClientRect().width);
      if (nextWidth > 0) setWidth(nextWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const values = periods
    .flatMap((period) => [
      actualOf(period),
      period.scheduled ? period.target : null,
      period.scheduled ? period.upper : null,
    ])
    .filter(finite);
  if (!periods.length || !values.length)
    return (
      <div ref={container}>
        <p className="rounded-lg bg-muted px-4 py-10 text-center text-sm text-muted-foreground">
          No target or verified result is available to plot yet.
        </p>
      </div>
    );
  const height = 240,
    left = 65,
    right = 20,
    top = 15,
    bottom = 35;
  const min = Math.min(...values),
    max = Math.max(...values);
  const padding =
    max === min ? Math.max(Math.abs(max) * 0.1, 1) : (max - min) * 0.12;
  const low = min - padding,
    high = max + padding;
  const x = (index: number) =>
    left +
    (periods.length === 1 ? 0.5 : index / (periods.length - 1)) *
      (width - left - right);
  const y = (value: number) =>
    top + ((high - value) / (high - low)) * (height - top - bottom);
  const pathFor = (valueOf: (period: IntelligencePeriod) => number | null) => {
    let connected = false;
    return periods
      .map((period, index) => {
        const value = valueOf(period);
        if (!finite(value)) {
          connected = false;
          return "";
        }
        const point = `${connected ? "L" : "M"}${x(index)},${y(value)}`;
        connected = true;
        return point;
      })
      .join(" ");
  };
  const indices = [
    ...new Set([
      0,
      ...(width >= 500 ? [Math.floor((periods.length - 1) / 2)] : []),
      periods.length - 1,
    ]),
  ];
  const actualCount = periods.filter(
    (period) => actualOf(period) !== null,
  ).length;
  return (
    <div ref={container}>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-5 bg-primary" />
          Verified actual
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 border-t-2 border-dashed border-muted-foreground/40" />
          Target
          {periods.some((period) => period.upper !== null)
            ? " / upper limit"
            : ""}
        </span>
        <span>{unit || "Original units"}</span>
      </div>
      <svg
        data-report-chart
        viewBox={`0 0 ${width} ${height}`}
        className="block h-60 w-full"
        role="img"
        aria-labelledby={`${titleId} ${descriptionId}`}
      >
        <title id={titleId}>
          Verified result and target by reporting period
        </title>
        <desc id={descriptionId}>
          {actualCount} verified points across {periods.length} periods. Missing
          entries break the actual line. Exact values and dates are listed in
          the reporting periods table below.
        </desc>
        {[0, 1, 2, 3].map((tick) => {
          const value = low + ((high - low) * tick) / 3;
          return (
            <g key={tick}>
              <line
                x1={left}
                y1={y(value)}
                x2={width - right}
                y2={y(value)}
                stroke="#e2e8f0"
              />
              <text
                x={left - 9}
                y={y(value) + 4}
                textAnchor="end"
                fill="#64748b"
                fontSize="11"
              >
                {new Intl.NumberFormat("en-GB", {
                  notation: Math.abs(value) >= 10000 ? "compact" : "standard",
                  maximumFractionDigits: 1,
                }).format(value)}
              </text>
            </g>
          );
        })}
        <path
          d={pathFor((period) => (period.scheduled ? period.target : null))}
          fill="none"
          stroke="#94a3b8"
          strokeWidth="2"
          strokeDasharray="6 4"
        />
        <path
          d={pathFor((period) => (period.scheduled ? period.upper : null))}
          fill="none"
          stroke="#94a3b8"
          strokeWidth="2"
          strokeDasharray="3 4"
        />
        <path
          d={pathFor(actualOf)}
          fill="none"
          stroke="#4f46e5"
          strokeWidth="2.5"
        />
        {periods.flatMap((period, index) =>
          period.scheduled
            ? [period.target, period.upper].flatMap((target, bound) =>
                !finite(target)
                  ? []
                  : [
                      <circle
                        key={`${period.id}-target-${bound}`}
                        cx={x(index)}
                        cy={y(target)}
                        r="2.5"
                        fill="#94a3b8"
                      >
                        <title>
                          {calendarPeriodLabel(period)}:{" "}
                          {bound === 0 ? "Target" : "Upper limit"}{" "}
                          {intelligenceNumber(target)} {unit}
                        </title>
                      </circle>,
                    ],
              )
            : [],
        )}
        {periods.map((period, index) => {
          const actual = actualOf(period);
          return actual === null ? null : (
            <circle
              key={period.id}
              cx={x(index)}
              cy={y(actual)}
              r="3.5"
              fill="#4f46e5"
            >
              <title>
                {calendarPeriodLabel(period)}: {intelligenceNumber(actual)}{" "}
                {unit}; target {targetLabel(period.target, period.upper)}
              </title>
            </circle>
          );
        })}
        {indices.map((index) => (
          <text
            key={index}
            x={x(index)}
            y={height - 10}
            textAnchor={
              index === 0 && periods.length > 1
                ? "start"
                : index === periods.length - 1 && periods.length > 1
                  ? "end"
                  : "middle"
            }
            fill="#64748b"
            fontSize="11"
          >
            {new Intl.DateTimeFormat("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            }).format(new Date(`${periods[index].end}T00:00:00Z`))}
          </text>
        ))}
      </svg>
      <p className="mt-2 text-xs text-muted-foreground">
        {actualCount === 0
          ? "Targets are shown; no verified results are available yet."
          : "Only verified actuals are plotted. Gaps indicate periods without a verified result."}
      </p>
    </div>
  );
}
