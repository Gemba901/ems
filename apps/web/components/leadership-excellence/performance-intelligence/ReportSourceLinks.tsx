"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type {
  IntelligenceMeasure,
  IntelligencePeriod,
} from "@/services/leadership-excellence/performance-intelligence/types";
import { useLexPlanningPeriod } from "../LexPlanningPeriod";

const linkStyle =
  "inline-flex items-center gap-1 text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-500";

/** Navigate to the authorized source and exact approved version, never a copied record. */
export function MeasureSourceLinks({
  measure,
}: {
  measure: IntelligenceMeasure;
}) {
  const { setCycle } = useLexPlanningPeriod();
  return (
    <nav
      aria-label="Performance source records"
      className="flex flex-wrap gap-x-5 gap-y-2 text-xs leading-5"
    >
      {measure.objective && (
        <Link
          href={measure.objective.sourceHref}
          prefetch={false}
          onClick={() => setCycle(measure.cycle)}
          className={linkStyle}
        >
          Objective: {measure.objective.code} · v{measure.objective.version}
          <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      )}
      {measure.goalHref && (
        <Link
          href={measure.goalHref}
          prefetch={false}
          onClick={() => setCycle(measure.cycle)}
          className={linkStyle}
        >
          Goal: {measure.goalTitle}
          <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      )}
      <Link
        href={measure.sourceHref}
        prefetch={false}
        onClick={() => setCycle(measure.cycle)}
        className={linkStyle}
      >
        {measure.assignmentId ? "KPI assignment & results" : "Measured results"}
        <ArrowUpRight size={13} aria-hidden="true" />
      </Link>
    </nav>
  );
}

export function PeriodSourceLinks({
  period,
  cycle,
}: {
  period: IntelligencePeriod;
  cycle: string;
}) {
  const { setCycle } = useLexPlanningPeriod();
  if (!period.sourceHref && !period.historyHref) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {period.sourceHref && (
        <Link
          href={period.sourceHref}
          prefetch={false}
          onClick={() => setCycle(cycle)}
          className={linkStyle}
        >
          {period.sourceResultId || period.officialResultId
            ? "Open result"
            : "Open period"}
          <ArrowUpRight size={12} aria-hidden="true" />
        </Link>
      )}
      {period.historyHref && (
        <Link
          href={period.historyHref}
          prefetch={false}
          onClick={() => setCycle(cycle)}
          className={linkStyle}
        >
          History
          <ArrowUpRight size={12} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
