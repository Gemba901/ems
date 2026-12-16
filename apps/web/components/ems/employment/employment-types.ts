// Module 4 response shapes shared by the HR page and My profile. Mirrors apps/api/src/ems/employment/employment.service.ts.

export type RenewalStatus = "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "NO_END_DATE";
export type JdStatus = "NO_POSITION" | "NO_JD" | "NOT_ISSUED" | "PENDING" | "ACKNOWLEDGED";

export interface EmploymentPermissions {
  view: boolean;
  editContract: boolean;
  changeManager: boolean;
  changeDepartment: boolean;
  editJobTitle: boolean;
  editLevelGrade: boolean;
  manageJobDescription: boolean;
}

export interface ReportingHistoryEntry {
  id: string;
  effectiveDate: string;
  from: { reporting: string | null; department: string | null };
  to: { reporting: string | null; department: string | null };
  reason: string | null;
  changedAt: string;
}

export interface CurrentJobDescription {
  jobDescriptionId: string;
  versionId: string;
  version: number;
  publishedAt: string;
  fileUrl: string | null;
  fileName: string | null;
  body: string | null;
  /** This person's copy of the latest version; null when it hasn't been issued to them. */
  issue: { id: string; issuedAt: string; acknowledgedAt: string | null } | null;
}

export interface IssuedJobDescription {
  id: string;
  jobTitle: string;
  version: number;
  issuedAt: string;
  acknowledgedAt: string | null;
  current: boolean;
}

export interface EmploymentRecord {
  employeeId: string;
  name: string;
  employeeCode: string | null;
  employmentStatus: string;
  can: EmploymentPermissions;
  /** Today in the company's time zone ("YYYY-MM-DD"), the latest allowed effective date. */
  today: string | null;
  contract: {
    employmentType: string | null;
    dateJoined: string | null;
    recorded: boolean;
    startDate: string | null;
    endDate: string | null;
    renewalStatus: RenewalStatus | null;
    daysRemaining: number | null;
  };
  reporting: {
    department: { id: string; name: string } | null;
    manager: { value: string | null; label: string | null };
    history: ReportingHistoryEntry[];
  };
  role: {
    jobTitle: string | null;
    level: string | null;
    grade: string | null;
    jobDescription: CurrentJobDescription | null;
    issues: IssuedJobDescription[];
  };
}

export interface EmploymentPerson {
  employeeId: string;
  name: string;
  employeeCode: string | null;
  employmentStatus: string;
  employmentType: string | null;
  department: { id: string; name: string } | null;
  jobTitle: string | null;
  level: string | null;
  grade: string | null;
  manager: string | null;
  contractEndDate: string | null;
  renewalStatus: RenewalStatus | null;
  daysRemaining: number | null;
  jobDescription: JdStatus;
  jobDescriptionVersion: number | null;
}

export interface ReportingOptions {
  managers: { value: string; label: string; jobTitle: string | null; department: string | null }[];
  reportingBodies: { value: string; label: string }[];
  departments: { id: string; name: string }[];
}

export interface JobDescriptionVersionSummary {
  id: string;
  version: number;
  publishedAt: string;
  fileUrl: string | null;
  fileName: string | null;
}

export interface JobDescriptionPosition {
  jobDescriptionId: string | null;
  departmentId: string;
  departmentName: string | null;
  jobTitle: string;
  holderCount: number;
  latestVersion: (JobDescriptionVersionSummary & { body: string | null }) | null;
  versions: JobDescriptionVersionSummary[];
  holders: { employeeId: string; name: string; employeeCode: string | null; issuedAt: string | null; acknowledgedAt: string | null }[];
  notIssued: number;
  notAcknowledged: number;
}

export interface ContractInput { startDate: string; endDate: string | null }
export interface ReportingChangeInput { reporting?: string; departmentId?: string; effectiveDate: string; reason?: string }
export interface RoleInput { jobTitle?: string; level?: string; grade?: string }
export interface PublishVersionInput { departmentId: string; jobTitle: string; fileUrl?: string; fileName?: string; body?: string }
