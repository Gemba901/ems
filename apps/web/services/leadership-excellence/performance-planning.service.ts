import { apiClient } from "@/lib/api-client";
import type { ResultSchedule } from "./performance-planning/result-periods";
import {
  readPlanningLibraryTemplates,
  type PlanningTemplateKind,
} from "./performance-planning/library-templates";
import type {
  PlanningCommand,
  PlanningView,
  TargetPeriod,
  Frequency,
  PlanKind,
  PlanningCalendar,
} from "./performance-planning/types";
export type * from "./performance-planning/types";

const BASE = "/api/leadership-excellence/performance-planning";
export interface PlanningCalendarContext {
  documentId?: string;
  assignmentId?: string;
  kind?: PlanKind;
  departmentId?: string;
  employeeId?: string;
  ownerId?: string;
  assigneeId?: string;
  startDate?: string;
  endDate?: string;
  calendarId?: string;
  calendarVersion?: string | number;
}
export interface PlanningCalendarContextResult {
  calendar?: PlanningCalendar;
  calendars: PlanningCalendar[];
  calendarResolution?: { message?: string };
  responsibilityDefaults?: {
    ownerId?: string;
    providerId?: string;
    verifierId?: string;
    approverId?: string;
    unresolved?: string[];
  };
}
function queryString(values: Record<string, unknown>) {
  return new URLSearchParams(Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => [key, String(value)]));
}
export interface EvidenceFile {
  id: string;
  name: string;
  size: number;
  createdAt: string;
}
export class PlanningApiError extends Error {
  constructor(
    public readonly issues: string[],
    public readonly status: number,
  ) {
    super(issues.join("\n"));
  }
}
async function request<T>(
  token: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await apiClient(
    `${BASE}${path}`,
    body === undefined
      ? { signal }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
    token,
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const issues = Array.isArray(result.message)
      ? result.message
      : [
          typeof result.message === "string"
            ? result.message
            : "Could not complete the request. Please try again.",
        ];
    throw new PlanningApiError(issues, response.status);
  }
  return result as T;
}
export const PerformancePlanningService = {
  calendarContext: (token: string, context: PlanningCalendarContext, signal?: AbortSignal) =>
    request<PlanningCalendarContextResult>(
      token, `/calendar-context?${queryString({ ...context })}`, undefined, signal,
    ),
  resultPeriods: (
    token: string,
    documentId: string,
    itemId: string,
    signal?: AbortSignal,
  ) =>
    request<ResultSchedule[]>(
      token,
      `/result-periods?${new URLSearchParams({ documentId, itemId })}`,
      undefined,
      signal,
    ),
  getLibraryTemplates: async (
    token: string,
    kind: PlanningTemplateKind,
    signal?: AbortSignal,
  ) =>
    readPlanningLibraryTemplates(
      await request<unknown>(
        token,
        `/library-templates?${new URLSearchParams({ kind })}`,
        undefined,
        signal,
      ),
      kind,
    ),
  backup: (token: string) =>
    request<{ payload: string; signature: string }>(token, "/backup"),
  restore: async (token: string, revision: number, file: File) => {
    const body = new FormData();
    body.append("file", file);
    const response = await apiClient(
      `${BASE}/restore?revision=${revision}`,
      { method: "POST", body },
      token,
    );
    const result = await response.json();
    if (!response.ok)
      throw new Error(
        typeof result.message === "string"
          ? result.message
          : "Could not restore backup.",
      );
    return result;
  },
  evidence: (token: string, documentId: string, findingId: string) =>
    request<EvidenceFile[]>(
      token,
      `/${documentId}/findings/${findingId}/evidence`,
    ),
  uploadEvidence: async (
    token: string,
    documentId: string,
    findingId: string,
    revision: number,
    file: File,
  ) => {
    const body = new FormData();
    body.append("file", file);
    const response = await apiClient(
      `${BASE}/${documentId}/findings/${findingId}/evidence?revision=${revision}`,
      { method: "POST", body },
      token,
    );
    const result = await response.json();
    if (!response.ok)
      throw new Error(
        typeof result.message === "string"
          ? result.message
          : "Could not attach evidence.",
      );
    return result as EvidenceFile[];
  },
  downloadEvidence: async (
    token: string,
    documentId: string,
    findingId: string,
    file: EvidenceFile,
  ) => {
    const response = await apiClient(
      `${BASE}/${documentId}/findings/${findingId}/evidence/${file.id}`,
      {},
      token,
    );
    if (!response.ok) throw new Error("Evidence could not be downloaded.");
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  periods: (
    token: string,
    start: string,
    end: string,
    frequency: Frequency,
    schedule?: PlanningCalendarContext & {
      weekStart?: number;
      fortnightAnchor?: string;
      twiceMonthlySplit?: number;
      submissionDueDays?: number;
      useCurrentCalendar?: boolean;
    },
  ) =>
    request<TargetPeriod[]>(
      token,
      `/periods?${queryString({ start, end, frequency, ...schedule })}`,
    ),
  getWorkspace: (token: string, signal?: AbortSignal) =>
    request<PlanningView>(token, "/workspace", undefined, signal),
  command: (token: string, command: PlanningCommand) =>
    request<PlanningView & { focusId: string }>(token, "/commands", command),
  getApproved: (token: string) => request<unknown[]>(token, "/approved"),
};
