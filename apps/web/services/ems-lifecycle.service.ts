import { apiClient } from "@/lib/api-client";

/** The employee life cycle API: record completion by module, where a record came from, and a person's team. */

export type LifecycleOwner = "EMPLOYEE" | "HR" | "HOD" | "MANAGER";
export type DetailOrigin = "FROM_SETUP" | "CHANGED" | "ADDED" | "MISSING";

export interface CompletionGap { field: string; label: string; owners: LifecycleOwner[] }

export interface ModuleCompletion {
  slug: string;
  number: number;
  filled: number | null;
  total: number | null;
  percent: number;
  gaps: CompletionGap[];
  inBees: number;
  workbookFieldCount: number;
}

export interface LifecycleCompletion {
  overall: number;
  filled: number | null;
  total: number | null;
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

async function read<T>(path: string, token: string): Promise<T> {
  const res = await apiClient(`/api/ems/lifecycle${path}`, { headers: { Authorization: `Bearer ${token}` } }, token);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = Array.isArray(body?.message) ? body.message.join("; ") : body?.message;
    throw new Error(typeof message === "string" && message ? message : `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const EmsLifecycleService = {
  mine: (token: string) => read<MyLifecycle>("/me", token),
  overview: (token: string) => read<LifecycleOverview>("/overview", token),
  employee: (id: string, token: string) => read<EmployeeLifecycle>(`/employees/${encodeURIComponent(id)}`, token),
};
