import { apiClient } from "@/lib/api-client";
import { PlanningApiError } from "./performance-planning.service";
import type {
  LibraryCommand,
  LibraryView,
} from "./performance-intelligence/library";

export type * from "./performance-intelligence/library";
export { IntelligenceReportingService } from "./performance-intelligence/reporting";

const BASE = "/api/leadership-excellence/performance-intelligence/library";

async function request(
  token: string,
  command?: LibraryCommand,
  signal?: AbortSignal,
): Promise<LibraryView> {
  const response = await apiClient(
    command ? `${BASE}/commands` : BASE,
    command
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
          signal,
        }
      : { signal },
    token,
  );
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const issues = Array.isArray(body.message)
      ? body.message.filter(
          (message: unknown): message is string => typeof message === "string",
        )
      : typeof body.message === "string"
        ? [body.message]
        : [];
    throw new PlanningApiError(
      issues.length
        ? issues
        : [
            "The KRA & KPI library could not be loaded or saved. Please try again.",
          ],
      response.status,
    );
  }
  return body as LibraryView;
}

export const PerformanceIntelligenceService = {
  getLibrary: (token: string, signal?: AbortSignal) =>
    request(token, undefined, signal),
  libraryCommand: (
    token: string,
    command: LibraryCommand,
    signal?: AbortSignal,
  ) => request(token, command, signal),
};
