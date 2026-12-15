import { apiClient } from "@/lib/api-client";

type ExpiryStatus = "missing" | "valid" | "expiring_soon" | "expired";

export interface IdentityRecord {
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  avatarUrl: string | null;
  nationalId: string | null;
  nationalIdExpiryDate: string | null;
  taxPinNumber: string | null;
  socialSecurityNumber: string | null;
  healthInsuranceNumber: string | null;
  status: ExpiryStatus;
  daysRemaining: number | null;
  passportRequired: boolean | null;
  passportNumber: string | null;
  passportIssuingCountry: string | null;
  passportExpiryDate: string | null;
  passportStatus: ExpiryStatus | "not_required";
  passportDaysRemaining: number | null;
  workPermitRequired: boolean | null;
  workPermitNumber: string | null;
  workPermitExpiryDate: string | null;
  workPermitStatus: ExpiryStatus | "not_required";
  workPermitDaysRemaining: number | null;
  policeClearanceSubmitted: boolean | null;
  policeClearanceCertificateNumber: string | null;
  policeClearanceIssueDate: string | null;
  policeClearanceNextDueDate: string | null;
  policeClearanceStatus: ExpiryStatus;
  policeClearanceDaysRemaining: number | null;
  drivingLicenceRequired: boolean | null;
  drivingLicenceNumber: string | null;
  drivingLicenceClass: string | null;
  drivingLicenceExpiryDate: string | null;
  drivingLicenceStatus: ExpiryStatus | "not_required";
  drivingLicenceDaysRemaining: number | null;
  occupationalLicenceRequired: boolean | null;
  occupationalLicence: string | null;
  occupationalLicenceExpiryDate: string | null;
  occupationalLicenceStatus: ExpiryStatus | "not_required";
  occupationalLicenceDaysRemaining: number | null;
  canEdit: boolean;
}

interface IdentityEmployeePage {
  data: {
    id: string;
    firstName: string;
    middleName: string | null;
    lastName: string;
    employeeCode: string | null;
    department: { name: string } | null;
  }[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

export type ExpiryAlertStatus = "expired" | "due_today" | "expiring_soon";
export interface IdentityExpiryAlert {
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  documentType: "nationalId" | "passport" | "workPermit" | "policeClearance" | "drivingLicence" | "occupationalLicence";
  documentLabel: string;
  expiryDate: string;
  daysRemaining: number;
  status: ExpiryAlertStatus;
}

export type IdentityPatch = Partial<Pick<IdentityRecord,
  "nationalId" | "nationalIdExpiryDate" | "taxPinNumber" | "socialSecurityNumber" |
  "healthInsuranceNumber" | "avatarUrl" | "passportRequired" | "passportNumber" | "passportIssuingCountry" |
  "passportExpiryDate" | "workPermitRequired" | "workPermitNumber" | "workPermitExpiryDate" |
  "policeClearanceSubmitted" | "policeClearanceCertificateNumber" | "policeClearanceIssueDate" |
  "policeClearanceNextDueDate" | "drivingLicenceRequired" | "drivingLicenceNumber" |
  "drivingLicenceClass" | "drivingLicenceExpiryDate" | "occupationalLicenceRequired" |
  "occupationalLicence" | "occupationalLicenceExpiryDate"
>>;

export class IdentityRequestError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export type CorrectionStatus = "PENDING" | "APPROVED" | "RETURNED";
export type CorrectionField = keyof IdentityPatch;

export interface IdentityCorrection {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  status: CorrectionStatus;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgerName: string | null;
  acknowledgementSeconds: number | null;
  reviewedAt: string | null;
  reviewerName: string | null;
  reason: string | null;
  fields: CorrectionField[];
}

export interface IdentityCorrectionDetail extends IdentityCorrection {
  canAcknowledge: boolean;
  canReview: boolean;
  changeReason: string | null;
  before: IdentityPatch;
  changes: IdentityPatch;
  proofAssetId: string;
}

async function request<T = IdentityRecord>(path: string, token: string, options: RequestInit): Promise<T> {
  const res = await apiClient(`/api/ems/identity/${path}`, options, token);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const message = Array.isArray(body?.message) ? body.message.join(". ") : body?.message;
    throw new IdentityRequestError(res.status, typeof message === "string" ? message : "Please try again.");
  }
  return res.json();
}

export const EmsIdentityService = {
  expiryAlerts(token: string, mine: boolean, filters: { page: number; search: string; status: ExpiryAlertStatus | "" }, signal: AbortSignal) {
    const params = new URLSearchParams({ page: String(filters.page), limit: "20" });
    if (filters.search) params.set("search", filters.search);
    if (filters.status) params.set("status", filters.status);
    return request<{ data: IdentityExpiryAlert[]; pagination: IdentityEmployeePage["pagination"] }>(
      `expiry-alerts${mine ? "/me" : ""}?${params}`, token, { signal },
    );
  },
  submitCorrection(token: string, changes: IdentityPatch, proofAssetId: string, changeReason?: string) {
    return request<IdentityCorrection>("corrections", token, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes, proofAssetId, changeReason }),
    });
  },
  corrections(token: string, mine: boolean, page: number, status: CorrectionStatus | "", signal: AbortSignal) {
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (!mine && status) params.set("status", status);
    return request<{ data: IdentityCorrection[]; pagination: IdentityEmployeePage["pagination"] }>(
      `corrections${mine ? "/me" : ""}?${params}`, token, { signal },
    );
  },
  correction(token: string, id: string, reveal: boolean, signal: AbortSignal) {
    return request<IdentityCorrectionDetail>(`corrections/${encodeURIComponent(id)}${reveal ? "?reveal=true" : ""}`, token, { signal });
  },
  acknowledgeCorrection(token: string, id: string) {
    return request<IdentityCorrection>(`corrections/${encodeURIComponent(id)}/acknowledge`, token, { method: "PATCH" });
  },
  reviewCorrection(token: string, id: string, decision: "APPROVE" | "RETURN", reason?: string) {
    return request<IdentityCorrection>(`corrections/${encodeURIComponent(id)}/review`, token, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, reason }),
    });
  },
  listEmployees(token: string, filters: { page: number; limit: number; search: string }, signal: AbortSignal) {
    const query = new URLSearchParams({ page: String(filters.page), limit: String(filters.limit) });
    if (filters.search) query.set("search", filters.search);
    return request<IdentityEmployeePage>(`employees?${query}`, token, { signal });
  },
  read(employeeId: string | undefined, token: string, reveal: boolean, signal: AbortSignal) {
    const path = employeeId ? `employees/${encodeURIComponent(employeeId)}` : "me";
    return request(reveal ? path + "?reveal=true" : path, token, { signal });
  },
  update(employeeId: string, token: string, patch: IdentityPatch) {
    return request(`employees/${encodeURIComponent(employeeId)}`, token, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
    });
  },
};
