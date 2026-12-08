import { apiClient } from "@/lib/api-client";
import type {
  ContractInput, EmploymentPerson, EmploymentRecord, JobDescriptionPosition, PublishVersionInput,
  ReportingChangeInput, ReportingOptions, RoleInput,
} from "@/components/ems/employment/employment-types";

/** Module 4, Employment, organisation & job control: /api/ems/employment. */

async function call<T>(path: string, token: string, method = "GET", body?: unknown): Promise<T> {
  const res = await apiClient(`/api/ems/employment${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, token);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const message = Array.isArray(data?.message) ? data.message.join("; ") : data?.message;
    throw new Error(typeof message === "string" && message ? message : `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

const person = (id: string) => `/employees/${encodeURIComponent(id)}`;

export const EmsEmploymentService = {
  mine: (token: string) => call<EmploymentRecord>("/me", token),
  record: (id: string, token: string) => call<EmploymentRecord>(person(id), token),
  people: (token: string) => call<EmploymentPerson[]>("/people", token),
  reportingOptions: (id: string, token: string) => call<ReportingOptions>(`${person(id)}/reporting-options`, token),
  updateContract: (id: string, input: ContractInput, token: string) => call<unknown>(`${person(id)}/contract`, token, "PUT", input),
  changeReporting: (id: string, input: ReportingChangeInput, token: string) =>
    call<unknown>(`${person(id)}/reporting-changes`, token, "POST", input),
  updateRole: (id: string, input: RoleInput, token: string) => call<unknown>(`${person(id)}/role`, token, "PATCH", input),
  jobDescriptions: (token: string) => call<JobDescriptionPosition[]>("/job-descriptions", token),
  publishVersion: (input: PublishVersionInput, token: string) =>
    call<{ id: string; version: number; issued: number }>("/job-descriptions/versions", token, "POST", input),
  issue: (versionId: string, token: string, employeeIds?: string[]) =>
    call<unknown>(`/job-descriptions/versions/${encodeURIComponent(versionId)}/issue`, token, "POST", employeeIds ? { employeeIds } : {}),
  acknowledge: (issueId: string, token: string) =>
    call<unknown>(`/job-description-issues/${encodeURIComponent(issueId)}/acknowledge`, token, "POST"),
};

/** Every Module 4 query key starts with this, so one invalidation refreshes the page after any change. */
export const EMPLOYMENT_QUERY_KEY = "ems-employment";
