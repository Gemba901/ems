import { apiClient } from "@/lib/api-client";

/** The employee life cycle API: record completion by module, where a record came from, and a person's team. */

export type LifecycleOwner = "EMPLOYEE" | "HR" | "HOD" | "MANAGER";
export type DetailOrigin = "FROM_SETUP" | "CHANGED" | "ADDED" | "MISSING";

export interface CompletionGap { field: string; label: string; owners: LifecycleOwner[] }

export interface ModuleCompletion {
  slug: string;
  number: number;
  filled: number;
  total: number;
  percent: number;
  gaps: CompletionGap[];
  inBees: number;
  workbookFieldCount: number;
}

export interface LifecycleCompletion {
  overall: number;
  filled: number;
  total: number;
  requiredMissing: CompletionGap[];
  modules: ModuleCompletion[];
}

export interface OriginDetail {
  field: string; label: string; section: string; origin: DetailOrigin; owners: LifecycleOwner[];
  /** Today's value (empty when missing). */
  value: string | null;
  /** What the import had, only for a detail changed since setup. */
  wasValue?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  jobTitle: string | null;
  department: string | null;
  photoUrl: string | null;
  workEmail: string | null;
  relation: "MANAGER" | "TEAMMATE" | "REPORT";
}

export interface MyLifecycle {
  employeeId: string;
  setup: { setUpOn: string; fromImport: boolean };
  completion: LifecycleCompletion;
  origin: OriginDetail[];
  team: TeamMember[];
}

export interface PersonRef { id: string; name: string }

export interface EmployeeLifecycle {
  employeeId: string;
  setup: {
    setUpOn: string;
    fromImport: boolean;
    import: {
      batchId: string; recordId: string; rowNumber: number | null;
      label: string | null; sourceFileName: string | null; importedAt: string;
      importedBy: PersonRef | null; registeredAt: string | null; registeredBy: PersonRef | null;
    } | null;
  };
  completion: LifecycleCompletion;
  origin: OriginDetail[];
}

export interface CompletenessPerson {
  id: string; name: string; jobTitle: string | null; departmentId: string | null; department: string | null;
  overall: number; requiredMissing: string[];
}

export interface LifecycleOverview {
  scope: "company" | "department";
  completion: {
    people: number;
    average: number;
    requiredComplete: number;
    requiredMissingByDetail: { field: string; label: string; people: number }[];
    modules: { slug: string; average: number }[];
    departments: { departmentId: string | null; name: string; people: number; average: number; requiredMissing: number }[];
    /** Everyone in scope: most required details missing first, then the lowest records. */
    everyone: CompletenessPerson[];
  };
  onboarding: {
    registeredThisMonth: number;
    imports: {
      id: string; label: string | null; sourceFileName: string | null; status: string;
      importedAt: string; importedBy: string | null; records: number; registered: number; supplied: number;
    }[];
    withoutLogin: number;
    notFromImport: number;
    changedSinceRegistration: number;
    departmentsWithoutHod: { id: string; name: string }[];
  } | null;
}

/** One life-cycle module of a person's record, as their page shows it. */
export type ModuleAccess = "manage" | "self" | "hod";
export type FieldType = "text" | "longText" | "email" | "phone" | "date" | "choice" | "yesNo" | "number";
export interface FieldOrigin {
  /** CHANGE: from the change log. IMPORT: as imported and untouched. EARLIER: on record before the change log. */
  kind: "CHANGE" | "IMPORT" | "EARLIER";
  source: string | null;
  at: string | null;
  /** Who changed it (HR's view only). */
  by: string | null;
}
export interface ModuleFieldView {
  key: string; label: string; type: FieldType;
  options: { value: string; label: string }[] | null;
  editable: boolean; readOnlyReason: string | null; hint: string | null;
  /** required: empty is a gap · none: "they don't have one" is an answer · optional: never a gap · conditional: only when it applies. */
  kind: "required" | "none" | "optional" | "conditional";
  /** For kind "none": the tick box's words, e.g. "No work mobile". */
  noneLabel: string | null;
  /** For kind "conditional": the detail that decides it and the values (as edited) that make it apply. */
  appliesWhen?: { key: string; in: string[] } | null;
  /** Whether it applies on this record today; missing = applies (modules without conditional details). */
  applies?: boolean;
  /** HR's own check (e.g. guarantor contacted): only HR ever sees it. */
  hrOnly?: boolean;
  /** As edited (dates YYYY-MM-DD, choices by code). */
  value: string | null;
  /** As read (choices by label, phones formatted). */
  display: string | null;
  origin: FieldOrigin | null;
}
export interface ModuleSectionView { code: string; title: string; canEdit: boolean; fields: ModuleFieldView[] }
export interface RecordModuleView {
  module: { slug: string; number: number; title: string; shortTitle: string };
  access: ModuleAccess;
  person: {
    id: string; name: string; legalName: string; employeeCode: string | null;
    jobTitle: string | null; department: string | null; photoUrl: string | null;
  };
  completion: ModuleCompletion | null;
  sections: ModuleSectionView[];
}
export interface RecordChange {
  id: string; module: string; field: string; label: string;
  oldValue: string | null; newValue: string | null; source: string; changedByName: string | null; createdAt: string;
}
export interface ModulePeople {
  module: { slug: string; number: number; title: string; shortTitle: string };
  average: number;
  complete: number;
  /** Changes saved in this module over the last 7 days. */
  changedThisWeek: number;
  /** Every counted detail, most missed first. */
  /** Each detail: how many miss it, out of how many it applies to (a conditional one: only some), and when it applies. */
  gaps: { label: string; missing: number; applies: number; condition: string | null }[];
  /** Each department's score, lowest first; `name` null = no department. */
  departments: { name: string | null; people: number; average: number; complete: number }[];
  people: {
    id: string; name: string; preferredName: string | null; employeeCode: string | null; department: string | null;
    jobTitle: string | null; photoUrl: string | null; percent: number; filled: number; total: number; missing: string[];
  }[];
}

/** A HOD's department: the contacts they may see (Module 3's next of kin and emergency contact). */
export interface ModuleContacts {
  module: { slug: string; number: number; title: string; shortTitle: string };
  department: string | null;
  sections: { code: string; title: string }[];
  people: { id: string; name: string; fullName: string; preferredName: string | null; employeeCode: string | null; jobTitle: string | null; details: { key: string; label: string; section: string; display: string | null }[] }[];
}

/** An API error that keeps its status, so a 409 ("changed since you opened it") can be told apart. */
export class LifecycleRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function read<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await apiClient(`/api/ems/lifecycle${path}`, { ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${token}` } }, token);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = Array.isArray(body?.message) ? body.message.join("; ") : body?.message;
    throw new LifecycleRequestError(typeof message === "string" && message ? message : `Request failed (${res.status})`, res.status);
  }
  return res.json() as Promise<T>;
}

export const EmsLifecycleService = {
  mine: (token: string) => read<MyLifecycle>("/me", token),
  overview: (token: string) => read<LifecycleOverview>("/overview", token),
  employee: (id: string, token: string) => read<EmployeeLifecycle>(`/employees/${encodeURIComponent(id)}`, token),
  /** One module of your own record. */
  myModule: (slug: string, token: string) => read<RecordModuleView>(`/me/modules/${encodeURIComponent(slug)}`, token),
  /** One module of someone's record (HR). */
  employeeModule: (id: string, slug: string, token: string) =>
    read<RecordModuleView>(`/employees/${encodeURIComponent(id)}/modules/${encodeURIComponent(slug)}`, token),
  /** HR saves one section; `expected` is the section as it was when the dialog opened. */
  saveSection: (id: string, slug: string, code: string, change: { values: Record<string, string | null>; expected: Record<string, string | null> }, token: string) =>
    read<{ saved: string[] }>(`/employees/${encodeURIComponent(id)}/modules/${encodeURIComponent(slug)}/sections/${encodeURIComponent(code)}`, token,
      { method: "PATCH", body: JSON.stringify(change) }),
  changes: (id: string, token: string, slug?: string) =>
    read<RecordChange[]>(`/employees/${encodeURIComponent(id)}/changes${slug ? `?module=${encodeURIComponent(slug)}` : ""}`, token),
  modulePeople: (slug: string, token: string) => read<ModulePeople>(`/modules/${encodeURIComponent(slug)}/people`, token),
  /** HOD: their department's contacts for a module (Module 3). */
  moduleContacts: (slug: string, token: string) => read<ModuleContacts>(`/modules/${encodeURIComponent(slug)}/contacts`, token),
};
