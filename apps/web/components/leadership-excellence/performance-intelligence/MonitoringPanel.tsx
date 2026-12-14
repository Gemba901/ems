"use client";

import { Button } from "@/components/ui/button";
import { Table } from "@/components/ui/table";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { IntelligenceView } from "@/services/leadership-excellence/performance-intelligence/types";
import { card } from "../performance-planning/PlanningUi";
import {
  Badge,
  intelligenceNumber,
  intelligenceTime,
} from "./IntelligenceContent";

type Check = NonNullable<IntelligenceView["monitoring"]>["checks"][number];
const statuses: Record<
  Check["status"],
  {
    label: string;
    tone: "neutral" | "good" | "warning" | "bad";
  }
> = {
  ON_TARGET: { label: "On target", tone: "good" },
  NEEDS_ATTENTION: { label: "Needs attention", tone: "warning" },
  BELOW_TARGET: { label: "Below target", tone: "bad" },
  NOT_MEASURED: { label: "Not measured", tone: "neutral" },
  TARGET_INCOMPLETE: { label: "Target incomplete", tone: "neutral" },
};
const alertKinds = {
  MISSING_RESULT: "Missing result",
  VERIFIED_GAP: "Verified gap",
  OVERDUE_ACTION: "Overdue action",
};

/** Area 05 supplies these decisions; the dashboard never recalculates a score. */
export function MonitoringPanel({
  monitoring,
  measures,
  onSelect,
}: {
  monitoring: IntelligenceView["monitoring"];
  measures: IntelligenceView["kpis"];
  onSelect: (key: string) => void;
}) {
  const units = new Map(measures.map((measure) => [measure.key, measure.unit]));
  return (
    <section className={`${card} !p-0 overflow-hidden`}>
      <div className="space-y-3 px-4 py-4 sm:px-6">
        <div>
          <h2 className="text-lg font-semibold">Monitoring &amp; control</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Area 05 checks for current approved KPI versions and active alerts
            for these KPIs and actions.
          </p>
        </div>
        {monitoring && (
          <div className="flex flex-wrap gap-2" aria-label="KPI period checks">
            {(Object.keys(statuses) as Check["status"][]).map((status) => {
              const count = monitoring.checks.filter(
                (check) => check.status === status,
              ).length;
              return count ? (
                <Badge key={status} tone={statuses[status].tone}>
                  {count} {statuses[status].label.toLowerCase()}
                </Badge>
              ) : null;
            })}
            <Badge tone={monitoring.alerts.length ? "warning" : "neutral"}>
              {monitoring.alerts.length} active alerts
            </Badge>
          </div>
        )}
      </div>
      {!monitoring ? (
        <p className="border-t border-border px-4 py-5 text-sm text-muted-foreground sm:px-6">
          Monitoring checks are not available in this report yet.
        </p>
      ) : (
        <div className="grid border-t border-border xl:grid-cols-2">
          <div className="min-w-0 border-b border-border xl:border-b-0 xl:border-r">
            <h3 className="px-4 pb-2 pt-4 text-sm font-semibold sm:px-6">
              Verified KPI periods
            </h3>
            {!monitoring.checks.length ? (
              <p className="px-4 pb-5 text-sm text-muted-foreground sm:px-6">
                No matching Area 05 checks are available for these KPI periods.
                Verified results remain available above.
              </p>
            ) : (
              <div
                data-report-scroll
                className="max-h-80 overflow-auto"
                role="region"
                aria-label="Area 05 KPI period checks"
                tabIndex={0}
              >
                <Table className="w-full min-w-[500px] text-sm">
                  <thead className="border-y border-border bg-muted text-xs text-muted-foreground">
                    <tr>
                      {[
                        "KPI / period",
                        "Verified actual",
                        "Target",
                        "Check",
                      ].map((label) => (
                        <th
                          scope="col"
                          key={label}
                          className="px-4 py-2 text-left font-semibold"
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {monitoring.checks.map((check) => (
                      <tr key={`${check.measureKey}:${check.periodId}`}>
                        <td className="px-4 py-3 align-top">
                          <Button
                            type="button"
                            onClick={() => onSelect(check.measureKey)}
                            variant="link"
                    className="h-auto whitespace-normal p-0 text-left font-medium"
                          >
                            {check.name}
                          </Button>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {check.periodLabel} · v{check.version}
                          </p>
                          <Link
                            href={check.sourceHref}
                            prefetch={false}
                            className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            Open monitoring{" "}
                            <ArrowUpRight size={12} aria-hidden="true" />
                          </Link>
                        </td>
                        <td className="px-4 py-3 align-top tabular-nums">
                          {intelligenceNumber(check.actual)}
                          {units.get(check.measureKey) && (
                            <span className="ml-1 text-xs text-muted-foreground">
                              {units.get(check.measureKey)}
                            </span>
                          )}
                          {check.correctionPending && (
                            <p className="mt-1 text-xs text-warning">
                              Correction pending; verified value retained
                            </p>
                          )}
                          <p className="mt-1 text-xs text-muted-foreground">
                            Verified {intelligenceTime(check.verifiedAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top tabular-nums">
                          {intelligenceNumber(check.target)}
                          {check.target !== null && check.upper !== null
                            ? ` – ${intelligenceNumber(check.upper)}`
                            : ""}
                          {check.target !== null &&
                            units.get(check.measureKey) && (
                              <span className="ml-1 text-xs text-muted-foreground">
                                {units.get(check.measureKey)}
                              </span>
                            )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <Badge tone={statuses[check.status].tone}>
                            {statuses[check.status].label}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </div>
          <div className="min-w-0">
            <h3 className="px-4 pb-2 pt-4 text-sm font-semibold sm:px-6">
              Active alerts
            </h3>
            {!monitoring.alerts.length ? (
              <p className="px-4 pb-5 text-sm text-muted-foreground sm:px-6">
                No active alerts match these filters.
              </p>
            ) : (
              <ul
                data-report-scroll
                className="max-h-80 divide-y divide-border overflow-auto"
                aria-label="Area 05 active alerts"
              >
                {monitoring.alerts.map((alert) => (
                  <li key={alert.id} className="space-y-2 px-4 py-3 sm:px-6">
                    <div className="flex flex-wrap gap-2">
                      <Badge
                        tone={alert.kind === "VERIFIED_GAP" ? "bad" : "warning"}
                      >
                        {alertKinds[alert.kind]}
                      </Badge>
                      <Badge>
                        {alert.status.replaceAll("_", " ").toLowerCase()}
                      </Badge>
                    </div>
                    <Link
                      href={alert.sourceHref}
                      prefetch={false}
                      className="block font-medium text-primary hover:underline"
                    >
                      {alert.title}
                    </Link>
                    {alert.detail && (
                      <p className="text-sm leading-6 text-muted-foreground">
                        {alert.detail}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Opened {intelligenceTime(alert.openedAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
