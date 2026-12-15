/**
 * Filters for Record completeness → People. Plain functions, no React, so they can be tested.
 */
import type { CompletenessPerson } from "@/services/ems-lifecycle.service";

/** Record bands, matching the completion colours (below 50 is the "start here" group). */
export const RECORD_BANDS = [
  { value: "under-50", label: "Below 50%", min: 0, max: 49 },
  { value: "50-74", label: "50–74%", min: 50, max: 74 },
  { value: "75-89", label: "75–89%", min: 75, max: 89 },
  { value: "90-plus", label: "90% or more", min: 90, max: 100 },
] as const;

export const REQUIRED_OPTIONS = [
  { value: "missing", label: "Some missing" },
  { value: "complete", label: "All there" },
] as const;

/** The department table's row key: people without a department share "none". */
export const departmentKey = (departmentId: string | null) => departmentId ?? "none";

/** People in one department (by `departmentKey`), or everyone when none is chosen. */
export function inDepartment(people: readonly CompletenessPerson[], key: string | null) {
  return key === null ? [...people] : people.filter((person) => departmentKey(person.departmentId) === key);
}

/** The People table's own filters: required details ("missing"/"complete") and record band. Empty means any. */
export function matchesPerson(person: CompletenessPerson, filters: Record<string, string>) {
  const required = filters.required;
  if (required === "missing" && !person.requiredMissing.length) return false;
  if (required === "complete" && person.requiredMissing.length) return false;
  const band = RECORD_BANDS.find((entry) => entry.value === filters.band);
  if (band && (person.overall < band.min || person.overall > band.max)) return false;
  return true;
}

/** The most often missing required detail, and the next two, for the stat card. */
export function mostOftenMissing(byDetail: readonly { label: string; people: number }[]) {
  const [top, ...rest] = byDetail;
  return top ? { label: top.label, people: top.people, next: rest.slice(0, 2).map((row) => row.label) } : null;
}
