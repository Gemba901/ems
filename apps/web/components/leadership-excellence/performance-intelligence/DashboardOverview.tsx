"use client";

import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  ChartNoAxesCombined,
  ChevronRight,
  CircleAlert,
  Clock3,
  Layers3,
  MessageSquare,
} from "lucide-react";
import type {
  IntelligenceMeasure,
  IntelligenceView,
} from "@/services/leadership-excellence/performance-intelligence/types";
import { calendarDateLabel } from "@/services/leadership-excellence/calendar-display";
import { card } from "../performance-planning/PlanningUi";
import { Badge, intelligenceNumber } from "./IntelligenceContent";

const linkStyle =
  "inline-flex min-w-0 max-w-full items-center gap-1.5 text-sm font-medium text-primary [overflow-wrap:anywhere] hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-ring";

function attentionRank(measure: IntelligenceMeasure): number {
  return (
    (measure.favourability === "UNFAVOURABLE" ? 4 : 0) +
    (measure.coverage.missing > 0 ? 3 : 0) +
    (measure.coverage.correctionPending > 0 ? 2 : 0) +
    (measure.coverage.submitted > 0 ? 1 : 0)
  );
}

/** A compact overview of the already permission-filtered report. No scores are calculated here. */
export function DashboardOverview({
  data,
  onSelect,
  reportsHref,
}: {
  data: IntelligenceView;
  onSelect: (key: string) => void;
  reportsHref: string;
}) {
  const measures = [...data.kpis, ...data.measuredResults];
  const historicalCount = measures.filter((measure) => !measure.current).length;
  const reportSectionHref = (
    section: "measures" | "monitoring" | "delivery" | "development",
  ) => {
    const url = new URL(reportsHref, "http://localhost");
    url.searchParams.set("section", section);
    return `${url.pathname}${url.search}${url.hash}`;
  };
  const attention = measures
    .filter((measure) => attentionRank(measure) > 0)
    .sort(
      (a, b) =>
        attentionRank(b) - attentionRank(a) || a.name.localeCompare(b.name),
    );
  const overdue = data.actions
    .filter((action) => action.overdue)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const support = data.support.filter(
    (request) =>
      !["RESOLVED", "CLOSED", "CANCELLED"].includes(request.status) &&
      (!request.acknowledgedAt || request.overdue),
  );
  const alerts = data.monitoring?.alerts ?? [];
  const pillars = [...new Set(measures.map((measure) => measure.pillar))].map(
    (code) => {
      const rows = measures.filter((measure) => measure.pillar === code);
      const favourable = rows.filter(
        (measure) =>
          measure.favourability === "FAVOURABLE" ||
          measure.favourability === "ON_TARGET",
      ).length;
      const unfavourable = rows.filter(
        (measure) => measure.favourability === "UNFAVOURABLE",
      ).length;
      return {
        code,
        name:
          data.options.pillars.find((pillar) => pillar.code === code)?.name ||
          code ||
          "Unassigned pillar",
        total: rows.length,
        favourable,
        unfavourable,
        unknown: rows.length - favourable - unfavourable,
      };
    },
  );
  const metrics = [
    {
      label: "Measures in view",
      value: measures.length,
      hint: `${data.kpis.length} KPIs · ${data.measuredResults.length} goal measures`,
      icon: Layers3,
      colour: "bg-accent text-primary",
    },
    {
      label: "Off target",
      value: data.summary.belowTarget,
      hint: `${data.summary.atOrAboveTarget} on / favourable · ${data.summary.incomparable} not comparable`,
      icon: ChartNoAxesCombined,
      colour: "bg-destructive/10 text-destructive",
    },
    {
      label: "Missing results",
      value: data.summary.missingPeriods,
      hint: `${data.summary.submittedPeriods} periods awaiting verification`,
      icon: CircleAlert,
      colour: "bg-warning-subtle text-warning",
    },
    {
      label: "Overdue actions",
      value: data.summary.overdueActions,
      hint: `${data.summary.actions} actions · ${data.summary.openSupport} open support requests`,
      icon: Clock3,
      colour: "bg-info-subtle text-info",
    },
  ];

  return (
    <div className="space-y-5" data-testid="performance-overview">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, hint, icon: Icon, colour }) => (
          <section key={label} className={`${card} !p-4`}>
            <div className="flex items-center gap-3">
              <span className={`rounded-xl p-2.5 ${colour}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-muted-foreground">{label}</p>
                <p className="text-2xl font-semibold tabular-nums text-foreground">
                  {intelligenceNumber(value)}
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">{hint}</p>
          </section>
        ))}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section className={`${card} !p-5`}>
          <h2 className="text-lg font-semibold">Performance at a glance</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Measure counts by pillar. Each measure keeps its own target.
          </p>
          {historicalCount > 0 && (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Counts include {historicalCount} earlier approved{" "}
              {historicalCount === 1 ? "version" : "versions"} in this view.
            </p>
          )}
          {!pillars.length ? (
            <p className="py-10 text-sm text-muted-foreground">
              No approved measures match this view. Select another planning
              period or adjust your filters.
            </p>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-success" />
                  On / favourable
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-destructive" />
                  Off target
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
                  Not comparable
                </span>
              </div>
              <ul className="mt-5 space-y-5">
                {pillars.map((pillar) => (
                  <li key={pillar.code}>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {pillar.name}
                      </span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {pillar.total} measures
                      </span>
                    </div>
                    <div
                      role="img"
                      aria-label={`${pillar.name}: ${pillar.favourable} on or favourable to target, ${pillar.unfavourable} off target, ${pillar.unknown} not comparable`}
                      className="flex h-2 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="bg-success"
                        style={{
                          width: `${(pillar.favourable / pillar.total) * 100}%`,
                        }}
                      />
                      <span
                        className="bg-destructive"
                        style={{
                          width: `${(pillar.unfavourable / pillar.total) * 100}%`,
                        }}
                      />
                      <span
                        className="bg-muted-foreground/30"
                        style={{
                          width: `${(pillar.unknown / pillar.total) * 100}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                      {pillar.favourable} on / favourable ·{" "}
                      {pillar.unfavourable} off target · {pillar.unknown} not
                      comparable
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-xs text-muted-foreground">
              {data.summary.verifiedPeriods} verified periods
              {data.summary.correctionPending > 0 &&
                ` · ${data.summary.correctionPending} corrections pending`}
            </p>
            <Link
              href={reportSectionHref("measures")}
              prefetch={false}
              className={linkStyle}
            >
              Explore analysis <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section className={`${card} !p-0 overflow-hidden`}>
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
            <div>
              <h2 className="text-lg font-semibold">Needs your attention</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Target gaps and results that need follow-up.
              </p>
            </div>
            <Badge tone={attention.length ? "warning" : "neutral"}>
              {attention.length} measures
            </Badge>
          </div>
          {!attention.length ? (
            <p className="border-t border-border px-5 py-10 text-sm leading-6 text-muted-foreground">
              {measures.length
                ? "No flagged measures in this view. Measures without verified comparisons are still shown as not comparable."
                : "There are no approved measures to check in this view yet."}
            </p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {attention.slice(0, 5).map((measure) => (
                <li key={measure.key}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto w-full items-start justify-start gap-3 rounded-none px-5 py-3.5 text-left font-normal whitespace-normal"
                    onClick={() => onSelect(measure.key)}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold text-foreground">
                        {measure.name}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        {measure.departmentName ||
                          measure.personName ||
                          "Company"}{" "}
                        · {measure.code}
                        {!measure.current &&
                          ` · Earlier version ${measure.version}`}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {measure.favourability === "UNFAVOURABLE" && (
                          <Badge tone="bad">Off target</Badge>
                        )}
                        {measure.coverage.missing > 0 && (
                          <Badge tone="warning">
                            {measure.coverage.missing} missing
                          </Badge>
                        )}
                        {measure.coverage.submitted > 0 && (
                          <Badge>
                            {measure.coverage.submitted} awaiting verification
                          </Badge>
                        )}
                        {measure.coverage.correctionPending > 0 && (
                          <Badge tone="warning">Correction pending</Badge>
                        )}
                      </div>
                    </div>
                    <ChevronRight
                      size={16}
                      className="mt-1 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
            <p className="text-xs text-muted-foreground">
              {attention.length > 5
                ? `Showing 5 of ${attention.length} flagged measures`
                : "Open a measure to see its verified results."}
            </p>
            <Link
              href={reportSectionHref("measures")}
              prefetch={false}
              className={linkStyle}
            >
              All measures <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>

      {data.development && (
        <section className={`${card} !p-5`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">
                Reviews &amp; development
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Approved reviews and follow-up for this view.
              </p>
            </div>
            <Link
              href={reportSectionHref("development")}
              prefetch={false}
              className={linkStyle}
            >
              View details <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              ["Approved reviews", data.development.summary.approvedReviews],
              [
                "Awaiting acknowledgement",
                data.development.summary.awaitingAcknowledgement,
              ],
              [
                "Awaiting coaching response",
                data.development.summary.awaitingCoachingResponse,
              ],
              [
                "Actions needing follow-up",
                data.development.summary.partlyEffectiveActions +
                  data.development.summary.notEffectiveActions,
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className={`${card} !p-5`}>
          <div className="flex items-center gap-2">
            <Clock3 size={18} className="text-primary" aria-hidden="true" />
            <h2 className="text-lg font-semibold">Delivery follow-up</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {overdue.length} overdue actions · {support.length} support requests
            needing a response or follow-up
          </p>
          {!overdue.length && !support.length ? (
            <p className="py-6 text-sm text-muted-foreground">
              No overdue actions or support follow-ups in this view.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {overdue.slice(0, 3).map((action) => (
                <li key={action.key} className="py-3">
                  <Link
                    href={action.sourceHref}
                    prefetch={false}
                    className={`${linkStyle} break-words`}
                  >
                    {action.title}
                  </Link>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {action.ownerName || "Owner not set"} · Due{" "}
                    {calendarDateLabel(action.dueDate)}
                  </p>
                </li>
              ))}
              {support.slice(0, 2).map((request) => (
                <li key={request.id} className="flex items-start gap-2 py-3">
                  <MessageSquare
                    size={15}
                    className="mt-0.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <Link
                      href={request.sourceHref}
                      prefetch={false}
                      className={`${linkStyle} break-words`}
                    >
                      {request.title}
                    </Link>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      {request.assignedToName || "Not assigned"} ·{" "}
                      {request.acknowledgedAt
                        ? "Overdue follow-up"
                        : "Awaiting acknowledgement"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={reportSectionHref("delivery")}
            prefetch={false}
            className={`${linkStyle} mt-3`}
          >
            View all actions &amp; support{" "}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>

        <section className={`${card} !p-5`}>
          <div className="flex items-center gap-2">
            <Bell size={18} className="text-primary" aria-hidden="true" />
            <h2 className="text-lg font-semibold">Monitoring alerts</h2>
            {data.monitoring && (
              <Badge tone={alerts.length ? "warning" : "neutral"}>
                {alerts.length}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Open alerts for the measures and actions in this view.
          </p>
          {!alerts.length ? (
            <p className="py-6 text-sm text-muted-foreground">
              {data.monitoring
                ? "No active monitoring alerts in this view."
                : "Monitoring information is not available yet."}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {alerts.slice(0, 3).map((alert) => (
                <li key={alert.id} className="py-3">
                  <Link
                    href={alert.sourceHref}
                    prefetch={false}
                    className={`${linkStyle} break-words`}
                  >
                    {alert.title}
                  </Link>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {alert.kind === "MISSING_RESULT"
                      ? "Missing result"
                      : alert.kind === "VERIFIED_GAP"
                        ? "Verified target gap"
                        : "Overdue action"}{" "}
                    · {alert.status.replaceAll("_", " ").toLowerCase()}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={reportSectionHref("monitoring")}
            prefetch={false}
            className={`${linkStyle} mt-3`}
          >
            View monitoring details <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
}
