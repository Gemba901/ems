/**
 * A life-cycle module's page for one person (Module 2 first): what each detail's badge says, what the edit dialog
 * starts with and what it sends. Plain functions, no React, so they can be tested.
 */
import { completionTone } from "./lifecycle-record";
import type { FieldOrigin, ModuleAccess, ModuleFieldView, ModuleSectionView, RecordModuleView } from "@/services/ems-lifecycle.service";

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

const SOURCE_WORDS: Record<string, string> = {
  HR_EDIT: "Updated by HR",
  SELF_SERVICE: "Updated by them",
  APPROVAL: "Approved change",
  IMPORT: "From import",
  SYSTEM: "Updated by BEES",
};

/**
 * The small line under a detail, e.g. "Updated by HR · Jane Wambui · 3 Dec 2026", "From import" or nothing.
 * Staff never see who in HR made a change.
 */
export function originText(origin: FieldOrigin | null, access: ModuleAccess): string | null {
  if (!origin) return null;
  if (origin.kind === "IMPORT") return "From import";
  if (origin.kind === "EARLIER") return access === "manage" ? "On record before change history" : null;
  const words = origin.source === "SELF_SERVICE" && access === "self" ? "Updated by you" : SOURCE_WORDS[origin.source ?? ""] ?? "Updated";
  return [words, access === "manage" ? origin.by : null, day(origin.at)].filter(Boolean).join(" · ");
}

export type Draft = Record<string, string>;

/** What the edit dialog starts with: today's values of the section's editable details ("" for empty). */
export function sectionDraft(section: ModuleSectionView): Draft {
  return Object.fromEntries(section.fields.filter((f) => f.editable).map((f) => [f.key, f.value ?? ""]));
}

/**
 * What to send: only the details HR changed, each with the value HR started from, so the server can tell
 * whether someone else saved in the meantime. Spacing alone isn't a change.
 */
export function sectionChanges(section: ModuleSectionView, draft: Draft) {
  const values: Record<string, string | null> = {};
  const expected: Record<string, string | null> = {};
  for (const field of section.fields) {
    if (!field.editable || !(field.key in draft)) continue;
    const next = draft[field.key].replace(/\s+/g, " ").trim();
    const before = field.value ?? "";
    if (next === before) continue;
    values[field.key] = next || null;
    expected[field.key] = field.value;
  }
  return { values, expected, count: Object.keys(values).length };
}

/** The value as read; empty reads "Not provided" (a gap) or "Not given" (optional), decided by the caller. */
export function shownValue(field: Pick<ModuleFieldView, "display">) {
  return field.display || null;
}

/** What an empty detail says: a gap for required details, nothing alarming for optional ones. */
export function emptyText(field: Pick<ModuleFieldView, "kind">) {
  return field.kind === "optional" ? "None given (optional)" : "Not provided";
}

/** A "none" answer is ticked when the value is N/A. */
export const isNone = (field: Pick<ModuleFieldView, "kind">, value: string) =>
  field.kind === "none" && value.trim().toUpperCase() === "N/A";

/** The placeholder for a detail in the edit dialog. */
export function placeholderFor(field: Pick<ModuleFieldView, "type">) {
  switch (field.type) {
    case "phone": return "+254 712 345 678";
    case "email": return "name@example.com";
    default: return undefined;
  }
}

/** The details missed by the most people, ties together: "Personal email, Work mobile (812 each)". */
export function topGaps(gaps: { label: string; missing: number }[]) {
  const most = Math.max(0, ...gaps.map((gap) => gap.missing));
  if (!most) return null;
  const labels = gaps.filter((gap) => gap.missing === most).map((gap) => gap.label);
  return { labels, missing: most, text: `${labels.join(", ")} (${most}${labels.length > 1 ? " each" : ""})` };
}

/** "No department" for people without one, used as the filter's value too. */
export const NO_DEPARTMENT = "No department";

export interface QueuePerson { id: string; name: string; department: string | null; missing: string[] }

/** The people a fill queue works through: those missing `gap` (and in `department`, if given), A to Z. */
export function fillQueue<T extends QueuePerson>(people: T[], gap: string, department?: string | null) {
  return people
    .filter((person) => person.missing.includes(gap) && (!department || (person.department ?? NO_DEPARTMENT) === department))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/**
 * Who comes after this person in the queue: the next one A to Z, wrapping round. Works whether or not the current
 * person is still in it (filled in and dropped out, or skipped), so skipping never brings the same person back first.
 */
export function nextInQueue<T extends QueuePerson>(queue: T[], current: { id: string; name: string }) {
  const after = queue.find((person) => person.name.localeCompare(current.name) > 0
    || (person.name === current.name && person.id.localeCompare(current.id) > 0));
  const next = after ?? queue[0];
  return next && next.id !== current.id ? next : null;
}

/** The address of a person's module page inside a fill queue. */
export const queueHref = (base: string, gap: string, department?: string | null) =>
  `${base}?${new URLSearchParams({ gap, ...(department ? { department } : {}) }).toString()}`;

/** When the person's module last changed (the newest change-log date on any detail), or null. */
export function lastChanged(view: Pick<RecordModuleView, "sections">) {
  const dates = view.sections.flatMap((section) => section.fields)
    .map((field) => (field.origin?.kind === "CHANGE" ? field.origin.at : null))
    .filter((at): at is string => !!at)
    .sort();
  return dates.at(-1) ?? null;
}

/** One person in HR's module list, as far as the list helpers need. */
export interface ListPerson extends QueuePerson { percent: number; preferredName?: string | null; employeeCode?: string | null; jobTitle?: string | null }

export type PeopleSort = "lowest" | "highest" | "name" | "department";
export const PEOPLE_SORTS: { value: PeopleSort; label: string }[] = [
  { value: "lowest", label: "Lowest % first" },
  { value: "highest", label: "Highest % first" },
  { value: "name", label: "Name A–Z" },
  { value: "department", label: "Grouped by department" },
];

/**
 * BEES's people search (the same as the employee list): every word must match a name, the preferred name or the
 * employee code, in any order. Returns how well it matches: 0 exact, 1 a name or the code starts with each word,
 * 2 contains each word; null = no match. E.g. "ann": Ann Wanjiru 0, Annette Otieno 1, Joanne Kamau 2.
 */
export function searchRank(person: { name: string; preferredName?: string | null; employeeCode?: string | null }, search: string): number | null {
  const words = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const names = [person.name, person.preferredName ?? ""].map((n) => n.toLocaleLowerCase()).filter(Boolean);
  const code = (person.employeeCode ?? "").toLocaleLowerCase();
  const parts = names.flatMap((n) => n.split(/[\s\-'’]+/)).filter(Boolean);
  if (!words.every((word) => names.some((n) => n.includes(word)) || code.includes(word))) return null;
  const phrase = words.join(" ");
  if (names.includes(phrase) || code === phrase || words.every((word) => parts.includes(word) || code === word)) return 0;
  if (words.every((word) => parts.some((part) => part.startsWith(word)) || code.startsWith(word))) return 1;
  return 2;
}

/** People matching the search, a missing detail and a department (each optional). */
export function filterPeople<T extends ListPerson>(people: T[], { search = "", gap = "", department = "" }: { search?: string; gap?: string; department?: string }) {
  return people.filter((person) => searchRank(person, search) !== null && (!gap || person.missing.includes(gap))
    && (!department || (person.department ?? NO_DEPARTMENT) === department));
}

/** While searching, best match first; the list's own order stays within each level (and when the box is empty). */
export function bestMatchFirst<T extends ListPerson>(people: T[], search: string) {
  if (!search.trim()) return people;
  return people
    .map((person, index) => ({ person, index, rank: searchRank(person, search) ?? 3 }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ person }) => person);
}

/** Sorted copy; ties go A to Z so the order never jumps between pages. */
export function sortPeople<T extends ListPerson>(people: T[], sort: PeopleSort) {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const compare: Record<PeopleSort, (a: T, b: T) => number> = {
    lowest: (a, b) => a.percent - b.percent || byName(a, b),
    highest: (a, b) => b.percent - a.percent || byName(a, b),
    name: byName,
    // People without a department go last.
    department: (a, b) => Number(a.department === null) - Number(b.department === null)
      || (a.department ?? "").localeCompare(b.department ?? "") || a.percent - b.percent || byName(a, b),
  };
  return [...people].sort(compare[sort]);
}

/** One page of a list (pages count from 1; a page past the end shows the last one). */
export function pageOf<T>(list: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { rows: list.slice((current - 1) * size, current * size), page: current, pages, from: list.length ? (current - 1) * size + 1 : 0, to: Math.min(current * size, list.length) };
}

/** A group's own figures for its dialog: how complete, and what its people miss most (ties together). */
export function groupSummary<T extends ListPerson>(people: T[]) {
  const counts = new Map<string, number>();
  for (const person of people) for (const gap of person.missing) counts.set(gap, (counts.get(gap) ?? 0) + 1);
  return {
    total: people.length,
    complete: people.filter((person) => person.percent === 100).length,
    average: people.length ? Math.round(people.reduce((sum, person) => sum + person.percent, 0) / people.length) : 0,
    top: topGaps([...counts.entries()].map(([label, missing]) => ({ label, missing }))),
    gaps: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, missing]) => ({ label, missing })),
  };
}

/**
 * Whether a detail shows in the edit dialog: a conditional one only while the detail that decides it (in the same
 * section) has one of its values, e.g. spouse name once "Married" is picked. Otherwise as it stands on the record.
 */
export function showsInDraft(field: Pick<ModuleFieldView, "appliesWhen" | "applies">, section: Pick<ModuleSectionView, "fields">, draft: Draft): boolean {
  if (!field.appliesWhen) return true;
  const decider = section.fields.find((other) => other.key === field.appliesWhen!.key);
  if (!decider || !(decider.key in draft)) return field.applies !== false;
  return field.appliesWhen.in.includes(draft[decider.key]) && showsInDraft(decider, section, draft);
}

/** "Only when marital status is Married" — what a conditional detail waits for. */
export function conditionText(field: Pick<ModuleFieldView, "appliesWhen">, section: Pick<ModuleSectionView, "fields">) {
  if (!field.appliesWhen) return null;
  const decider = section.fields.find((other) => other.key === field.appliesWhen!.key);
  if (!decider) return null;
  const values = field.appliesWhen.in.map((value) => decider.options?.find((option) => option.value === value)?.label ?? value);
  return `Only when ${decider.label.toLowerCase()} is ${values.join(" or ")}`;
}

/** The list's state in its address (filters, sort, page, an open dialog), so "Back to the list" returns to it. */
export interface ListState { gap: string; department: string; sort: PeopleSort; page: number; q: string; open: string }
export const DEFAULT_LIST: ListState = { gap: "", department: "", sort: "lowest", page: 1, q: "", open: "" };

export function listStateFrom(params: { get: (key: string) => string | null }): ListState {
  const sort = params.get("sort") as PeopleSort | null;
  const page = Number(params.get("page"));
  return {
    gap: params.get("gap") ?? "",
    department: params.get("department") ?? "",
    sort: sort && PEOPLE_SORTS.some((option) => option.value === sort) ? sort : "lowest",
    page: Number.isInteger(page) && page > 0 ? page : 1,
    q: params.get("q") ?? "",
    // "department:3" or "gap:0": which dialog is open, at which place in its list.
    open: /^(department|gap):\d+$/.test(params.get("open") ?? "") ? params.get("open")! : "",
  };
}

/** The address's query for a list state, leaving defaults out ("" when everything is default). */
export function listQuery(state: ListState) {
  const params = new URLSearchParams();
  if (state.gap) params.set("gap", state.gap);
  if (state.department) params.set("department", state.department);
  if (state.sort !== "lowest") params.set("sort", state.sort);
  if (state.page > 1) params.set("page", String(state.page));
  if (state.q) params.set("q", state.q);
  if (state.open) params.set("open", state.open);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** Adds `from` (the list to go back to) and, for the pencil, `edit=1` to a person's address. */
export function withReturn(href: string, from: string, edit = false) {
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("from", from);
  if (edit) params.set("edit", "1");
  return `${path}?${params.toString()}`;
}

/**
 * Only our own life-cycle pages (optionally at a section, e.g. #people), or a person's profile in Master Data, count
 * as somewhere to go back to.
 */
export const safeReturn = (from: string | null | undefined) =>
  from && (/^\/ems\/lifecycle\/[a-z-]+(\?[^#]*)?(#[a-z-]+)?$/.test(from) || PROFILE_RETURN.test(from)) ? from : null;

/** The People list's section on a module page: "Back to the list" lands there, not at the top of the page. */
export const PEOPLE_SECTION = "people";

/** Adds who HR just left (`prev`) to the next person's address in a fill queue, so they can step back to them. */
export function withPrevious(href: string, previousId: string) {
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("prev", previousId);
  return `${path}?${params.toString()}`;
}

const PROFILE_RETURN = /^\/ems\/employees\/[^/?#]+\?tab=master-data(#[a-z-]+)?$/;

/**
 * Where "Back to the profile" returns: the person's Master Data tab, at the section the link was in,
 * e.g. /ems/employees/abc?tab=master-data#contact.
 */
export const profileReturn = (employeeId: string, section?: string) =>
  `/ems/employees/${encodeURIComponent(employeeId)}?tab=master-data${section ? `#${section}` : ""}`;

/** True when "back" is a profile (so the button reads "Back to the profile" rather than "Back to the list"). */
export const returnsToProfile = (back: string | null) => !!back && PROFILE_RETURN.test(back);

/** The folded change history's one line: "12 changes · last 3 Dec 2026 by Jane Wanjiru". Newest change first. */
export function historySummary(changes: { changedByName: string | null; createdAt: string }[], date: (iso: string) => string) {
  if (!changes.length) return "No changes yet";
  const [last] = changes;
  const count = `${changes.length} ${changes.length === 1 ? "change" : "changes"}`;
  return `${count} · last ${date(last.createdAt)}${last.changedByName ? ` by ${last.changedByName}` : ""}`;
}

/** The completion bands BEES already uses (the employee record's Excellent / Good / Fair / Poor). */
export const BAND_WORDS = { success: "Excellent", info: "Good", warning: "Fair", danger: "Poor" } as const;
export type BandTone = keyof typeof BAND_WORDS;
export function band(percent: number): { tone: BandTone; word: string } {
  const tone = completionTone(percent);
  return { tone, word: BAND_WORDS[tone] };
}

/** For a count of people missing a detail: the share who have it, so fewer missing reads as better. */
export const haveShare = (missing: number, total: number) => (total ? Math.round(((total - missing) / total) * 100) : 100);

/** "Grouped by department": where a department's heading goes in a page of rows, and whether it carries on from the page before. */
export function departmentHeadings<T extends { department: string | null }>(rows: T[], previous: T | undefined) {
  return rows.map((row, index) => {
    const before = index === 0 ? previous : rows[index - 1];
    const starts = index === 0 || (before?.department ?? null) !== row.department;
    return { row, heading: starts ? { name: row.department, continued: index === 0 && !!before && before.department === row.department } : null };
  });
}
