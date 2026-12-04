"use client";

import Link from "next/link";
import { ArrowRight, LockKeyhole } from "lucide-react";
import type { IntelligenceDevelopment } from "@/services/leadership-excellence/performance-intelligence/types";
import {
  calendarDateLabel,
  calendarPeriodLabel,
} from "@/services/leadership-excellence/calendar-display";
import { card } from "../performance-planning/PlanningUi";
import { Badge, intelligenceTime } from "./IntelligenceContent";

const linkClass =
  "inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring";
const outcome = {
  EFFECTIVE: "Effective",
  PARTLY_EFFECTIVE: "Partly effective",
  NOT_EFFECTIVE: "Not effective",
};

/** Report only metadata from the permission-filtered Area 06 provider. */
export function DevelopmentPanel({
  development,
}: {
  development?: IntelligenceDevelopment;
}) {
  if (!development)
    return (
      <section className={card}>
        <h2 className="text-lg font-semibold">Reviews &amp; development</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Review information is not available in this report. Refresh to load
          the latest data.
        </p>
      </section>
    );
  const { reviews, coaching, effectiveness, summary } = development;
  return (
    <div className="space-y-5" data-development-report>
      <section className={card}>
        <h2 className="text-lg font-semibold">Reviews &amp; development</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Approved reviews, acknowledgement and action outcomes for the selected
          filters.
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Approved reviews", summary.approvedReviews],
            ["Awaiting acknowledgement", summary.awaitingAcknowledgement],
            ["Development conversations", summary.coachingConversations],
            ["Actions assessed", effectiveness.length],
          ].map(([label, count]) => (
            <div key={label} className="rounded-lg border border-border p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {count}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
          <LockKeyhole
            size={15}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          Personal review content and coaching notes stay with authorised
          participants. Action effectiveness does not change KPI achievement.
        </p>
      </section>

      <section className={`${card} !p-0 overflow-hidden`}>
        <div className="border-b border-border px-5 py-4">
          <h3 className="font-semibold">Approved reviews ({reviews.length})</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            A new draft revision does not replace the last approved version.
          </p>
        </div>
        {!reviews.length ? (
          <p className="p-5 text-sm text-muted-foreground">
            No approved reviews match these filters.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {reviews.map((review) => (
              <li
                key={`${review.id}-v${review.version}`}
                className="space-y-3 px-5 py-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      className={linkClass}
                      href={review.sourceHref}
                      prefetch={false}
                    >
                      {review.code} · Approved version {review.version}{" "}
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                    <p className="mt-1 text-sm font-medium">
                      {review.type === "PERSONAL"
                        ? review.subjectName
                        : review.departmentName || "Department"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {calendarPeriodLabel({
                        start: review.periodStart,
                        end: review.periodEnd,
                      })}{" "}
                      · Reviewer: {review.reviewerName || "Not available"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge
                      tone={
                        review.acknowledgementStatus === "ACKNOWLEDGED"
                          ? "good"
                          : review.acknowledgementStatus ===
                              "AWAITING_ACKNOWLEDGEMENT"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {review.acknowledgementStatus === "ACKNOWLEDGED"
                        ? "Acknowledged"
                        : review.acknowledgementStatus ===
                            "AWAITING_ACKNOWLEDGEMENT"
                          ? "Awaiting acknowledgement"
                          : "Acknowledgement not required"}
                    </Badge>
                    {review.revisionInProgress && (
                      <Badge>Revision in progress</Badge>
                    )}
                    {review.restricted && <Badge>Restricted content</Badge>}
                  </div>
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  Approved {intelligenceTime(review.approvedAt)}
                  {review.planVersion !== null
                    ? ` · Plan version ${review.planVersion}`
                    : " · Plan version unavailable"}
                  {review.nextReviewDate
                    ? ` · Next review ${calendarDateLabel(review.nextReviewDate)}`
                    : ""}
                  {review.acknowledgement &&
                  review.acknowledgement.version === review.version
                    ? ` · Received ${intelligenceTime(review.acknowledgement.acknowledgedAt)}${review.acknowledgement.concern ? " (concern raised)" : ""}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${card} !p-0 overflow-hidden`}>
        <div className="border-b border-border px-5 py-4">
          <h3 className="font-semibold">
            Development conversations ({coaching.length})
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Participation and response status only. Conversation content is
            confidential.
          </p>
        </div>
        {!coaching.length ? (
          <p className="p-5 text-sm text-muted-foreground">
            No development conversations match these filters.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {coaching.map((record) => (
              <li
                key={record.id}
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-4"
              >
                <div className="min-w-0">
                  <Link
                    href={record.sourceHref}
                    prefetch={false}
                    className={linkClass}
                  >
                    {record.code} <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                  <p className="mt-1 text-sm">
                    {record.subjectName || "Participant"} with{" "}
                    {record.reviewerName || "Reviewer"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {record.kind === "RECOGNITION"
                      ? "Recognition"
                      : record.kind === "FEEDBACK"
                        ? "Feedback"
                        : "Coaching"}{" "}
                    · {calendarDateLabel(record.date)}
                    {record.departmentName ? ` · ${record.departmentName}` : ""}
                  </p>
                </div>
                <Badge tone={record.hasResponse ? "good" : "warning"}>
                  {record.hasResponse
                    ? "Response recorded"
                    : "Awaiting response"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${card} !p-0 overflow-hidden`}>
        <div className="border-b border-border px-5 py-4">
          <h3 className="font-semibold">
            Did the actions work? ({effectiveness.length})
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            The effectiveness assessment is separate from completion and
            verified KPI results.
          </p>
        </div>
        {!effectiveness.length ? (
          <p className="p-5 text-sm text-muted-foreground">
            No action-effectiveness assessments match these filters.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {effectiveness.map((record) => (
              <li key={record.id} className="space-y-2 px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <Link
                    href={record.sourceHref}
                    prefetch={false}
                    className={`${linkClass} max-w-full break-words`}
                  >
                    {record.actionTitle}{" "}
                    <ArrowRight
                      size={14}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                  </Link>
                  <Badge
                    tone={
                      record.status === "EFFECTIVE"
                        ? "good"
                        : record.status === "PARTLY_EFFECTIVE"
                          ? "warning"
                          : "bad"
                    }
                  >
                    {outcome[record.status]}
                  </Badge>
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  Owner: {record.ownerName || "Not available"} · Assessed by{" "}
                  {record.assessedByName || "Not available"} ·{" "}
                  {intelligenceTime(record.assessedAt)} · Assessment version{" "}
                  {record.version}
                </p>
                <Link
                  href={record.actionHref}
                  prefetch={false}
                  className={linkClass}
                >
                  View delivery action{" "}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
