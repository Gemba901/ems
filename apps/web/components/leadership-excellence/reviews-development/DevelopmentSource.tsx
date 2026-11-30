"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import {
  getApprovedReviewSources,
  getCoachingMetadataSources,
  getEffectivenessSources,
} from "@/services/leadership-excellence/reviews-development.service";
import {
  calendarDateLabel,
  calendarPeriodLabel,
} from "@/services/leadership-excellence/calendar-display";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ErrorBox,
  Loading,
  Pill,
  useDirectory,
  when,
} from "../monitoring-control/shared";
import type {
  ApprovedReviewSource,
  CoachingMetadataSource,
  EffectivenessSource,
} from "./types";

type Source =
  | { kind: "review"; value: ApprovedReviewSource }
  | { kind: "coaching"; value: CoachingMetadataSource }
  | { kind: "effectiveness"; value: EffectivenessSource };
const routes = {
  review: "/leadership-excellence/reviews-development/reviews",
  coaching: "/leadership-excellence/reviews-development/feedback-coaching",
  effectiveness:
    "/leadership-excellence/reviews-development/improvement-actions",
};

/** Open the exact report source, never silently substitute a draft or a newer approval. */
export function DevelopmentSource({
  kind,
  id,
  version,
}: {
  kind: Source["kind"];
  id: string;
  version?: string;
}) {
  const { user, accessToken } = useAuthStore();
  const { person } = useDirectory();
  const source = useQuery<Source | null>({
    queryKey: [
      "lex06-source",
      user?.organizationId,
      user?.userId,
      user?.roleLevel,
      kind,
      id,
      version,
    ],
    queryFn: async ({ signal }) => {
      if (kind === "review") {
        const value = (
          await getApprovedReviewSources(accessToken!, signal)
        ).find((row) => row.id === id && String(row.version) === version);
        return value ? { kind, value } : null;
      }
      if (kind === "coaching") {
        const value = (
          await getCoachingMetadataSources(accessToken!, signal)
        ).find((row) => row.id === id);
        return value ? { kind, value } : null;
      }
      const value = (await getEffectivenessSources(accessToken!, signal)).find(
        (row) => row.actionId === id && String(row.version) === version,
      );
      return value ? { kind, value } : null;
    },
    enabled: !!accessToken && !!user?.organizationId,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const record = source.data;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link
        href={routes[kind]}
        prefetch={false}
        className="inline-flex items-center gap-2 text-sm font-medium text-indigo-700 hover:underline"
      >
        <ArrowLeft size={16} />
        Open{" "}
        {kind === "review"
          ? "reviews"
          : kind === "coaching"
            ? "coaching workspace"
            : "improvement actions"}
      </Link>
      {source.isPending ? (
        <Loading label="Loading source record…" />
      ) : source.error ? (
        <ErrorBox error={source.error} />
      ) : !record ? (
        <Card>
          <CardContent className="p-6 text-sm">
            This source version is no longer available to your account. Refresh
            the performance report to use the latest approved record.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              {record.kind === "effectiveness"
                ? record.value.actionTitle
                : record.value.code}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            {record.kind === "review" && (
              <>
                <div className="flex flex-wrap gap-2">
                  <Pill tone="green">
                    Approved version {record.value.version}
                  </Pill>
                  {record.value.revisionInProgress && (
                    <Pill tone="amber">New revision in progress</Pill>
                  )}
                  {record.value.restricted && (
                    <Pill tone="gray">
                      <LockKeyhole size={12} className="mr-1" />
                      Restricted content
                    </Pill>
                  )}
                </div>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <Detail
                    label="Review type"
                    value={
                      record.value.type === "PERSONAL"
                        ? "Personal"
                        : "Department"
                    }
                  />
                  <Detail
                    label="Reporting period"
                    value={calendarPeriodLabel({
                      start: record.value.periodStart,
                      end: record.value.periodEnd,
                    })}
                  />
                  <Detail
                    label="Participant"
                    value={person(record.value.subjectId)}
                  />
                  <Detail
                    label="Reviewer"
                    value={person(record.value.reviewerId)}
                  />
                  <Detail
                    label="Approved"
                    value={when(record.value.approvedAt)}
                  />
                  <Detail
                    label="Approved plan version"
                    value={
                      record.value.planVersion === null
                        ? "Unavailable"
                        : String(record.value.planVersion)
                    }
                  />
                  <Detail
                    label="Discussion date"
                    value={calendarDateLabel(record.value.meetingDate)}
                  />
                  <Detail
                    label="Next review"
                    value={calendarDateLabel(record.value.nextReviewDate)}
                  />
                </dl>
                <p className="rounded-md border border-border bg-muted/30 p-3">
                  {record.value.acknowledgement?.version ===
                  record.value.version
                    ? `Acknowledged ${when(record.value.acknowledgement.acknowledgedAt)}${record.value.acknowledgement.concern ? " · Concern raised" : ""}`
                    : record.value.type === "PERSONAL"
                      ? "Awaiting acknowledgement of this approved version."
                      : "Acknowledgement is not required for a department review."}
                </p>
                {record.value.restricted || !record.value.content ? (
                  <p className="text-muted-foreground">
                    This view is limited to review metadata. Personal discussion
                    content is restricted to the participants.
                  </p>
                ) : (
                  <dl className="space-y-4">
                    {(
                      [
                        ["Achievements", "achievements"],
                        ["Challenges", "challenges"],
                        ["Learning", "learning"],
                        ["Support needed", "supportNeeded"],
                        ["Recognition", "recognition"],
                        ["Findings", "findings"],
                        ["Decisions", "decisions"],
                        ["Data limitations", "dataLimitReason"],
                      ] as const
                    ).map(([label, field]) =>
                      record.value.content?.[field] ? (
                        <Detail
                          key={field}
                          label={label}
                          value={record.value.content[field]}
                        />
                      ) : null,
                    )}
                  </dl>
                )}
                <p className="text-xs text-muted-foreground">
                  {record.value.linkedActionIds.length} linked actions in this
                  approved version. A draft revision does not change this
                  record.
                </p>
              </>
            )}
            {record.kind === "coaching" && (
              <>
                <Pill tone="navy">{record.value.kind.toLowerCase()}</Pill>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <Detail
                    label="Participant"
                    value={person(record.value.subjectId)}
                  />
                  <Detail
                    label="Reviewer"
                    value={person(record.value.reviewerId)}
                  />
                  <Detail
                    label="Date"
                    value={calendarDateLabel(record.value.date)}
                  />
                  <Detail
                    label="Response"
                    value={
                      record.value.hasResponse
                        ? "Response recorded"
                        : "Awaiting response"
                    }
                  />
                </dl>
                <p className="flex gap-2 rounded-md bg-muted/30 p-3 text-muted-foreground">
                  <LockKeyhole size={16} className="mt-0.5 shrink-0" />
                  This shared view contains metadata only. Conversation notes
                  and responses remain restricted to the two participants in
                  their coaching workspace.
                </p>
                <p className="text-xs text-muted-foreground">
                  {record.value.linkedActionIds.length} linked actions.
                </p>
              </>
            )}
            {record.kind === "effectiveness" && (
              <>
                <div className="flex flex-wrap gap-2">
                  <Pill
                    tone={
                      record.value.status === "EFFECTIVE"
                        ? "green"
                        : record.value.status === "PARTLY_EFFECTIVE"
                          ? "amber"
                          : "red"
                    }
                  >
                    {record.value.status.toLowerCase().replaceAll("_", " ")}
                  </Pill>
                  <Pill tone="navy">
                    Assessment version {record.value.version}
                  </Pill>
                </div>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <Detail
                    label="Accountable owner"
                    value={person(record.value.ownerId)}
                  />
                  <Detail
                    label="Assessed by"
                    value={person(record.value.assessedById)}
                  />
                  <Detail
                    label="Assessed on"
                    value={when(record.value.assessedAt)}
                  />
                </dl>
                <dl className="space-y-4">
                  <Detail label="Assessment" value={record.value.note} />
                  <Detail label="Evidence" value={record.value.evidence} />
                </dl>
                <p className="text-xs text-muted-foreground">
                  Action effectiveness is separate from action completion and
                  KPI achievement.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words">{value || "—"}</dd>
    </div>
  );
}
