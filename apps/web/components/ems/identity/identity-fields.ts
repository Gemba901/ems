import type { IdentityExpiryAlert, IdentityPatch, IdentityRecord } from "@/services/ems-identity.service";

export const identityFields = [
  { key: "nationalId", label: "National ID number", type: "text" },
  { key: "nationalIdExpiryDate", label: "National ID expiry date", type: "date" },
  { key: "taxPinNumber", label: "Tax / PIN number", type: "text" },
  { key: "socialSecurityNumber", label: "Social security number", type: "text" },
  { key: "healthInsuranceNumber", label: "Health insurance number", type: "text" },
] as const;

export const passportFields = [
  { key: "passportNumber", label: "Passport number", type: "text" },
  { key: "passportIssuingCountry", label: "Issuing country", type: "text" },
  { key: "passportExpiryDate", label: "Passport expiry date", type: "date" },
] as const;

export const workPermitFields = [
  { key: "workPermitNumber", label: "Work permit number", type: "text" },
  { key: "workPermitExpiryDate", label: "Work permit expiry date", type: "date" },
] as const;

export const policeClearanceFields = [
  { key: "policeClearanceCertificateNumber", label: "Certificate number", type: "text" },
  { key: "policeClearanceIssueDate", label: "Issue date", type: "date" },
  { key: "policeClearanceNextDueDate", label: "Next renewal date", type: "date" },
] as const;

export const drivingLicenceFields = [
  { key: "drivingLicenceNumber", label: "Driving licence number", type: "text" },
  { key: "drivingLicenceClass", label: "Licence class", type: "text" },
  { key: "drivingLicenceExpiryDate", label: "Driving licence expiry date", type: "date" },
] as const;

export const occupationalLicenceFields = [
  { key: "occupationalLicence", label: "Licence or certificate name", type: "text" },
  { key: "occupationalLicenceExpiryDate", label: "Occupational licence expiry date", type: "date" },
] as const;

export const conditionalDocuments = {
  passportRequired: passportFields,
  workPermitRequired: workPermitFields,
  policeClearanceSubmitted: policeClearanceFields,
  drivingLicenceRequired: drivingLicenceFields,
  occupationalLicenceRequired: occupationalLicenceFields,
} as const;

export type DocumentFlag = keyof typeof conditionalDocuments;
export type DocumentField = (typeof identityFields | (typeof conditionalDocuments)[DocumentFlag])[number];

export function isDocumentFlag(key: keyof IdentityPatch): key is DocumentFlag {
  return Object.hasOwn(conditionalDocuments, key);
}

export function documentFlagLabel(flag: DocumentFlag, value: boolean | null | undefined) {
  if (flag === "policeClearanceSubmitted") return value == null ? "Not recorded" : value ? "Yes" : "No";
  return value == null ? "Not set" : value ? "Required" : "Not applicable";
}

// These two documents could already be on file before HR could set a requirement.
function allowsLegacyDetails(flag: DocumentFlag) {
  return flag === "passportRequired" || flag === "occupationalLicenceRequired";
}

export function showDocumentDetails(record: IdentityRecord, flag: DocumentFlag, choice = record[flag]) {
  if (choice != null) return choice;
  return allowsLegacyDetails(flag) && record[flag] == null &&
    conditionalDocuments[flag].some(({ key }) => Boolean(record[key]));
}

export const documentSections = {
  identity: "Identity and statutory details", photo: "Profile photo", passport: "Passport", permit: "Work permit",
  clearance: "Police clearance", driving: "Driving licence", occupation: "Occupational licence or certificate",
};
export type DocumentSection = keyof typeof documentSections;
export type CorrectionStart = { section: DocumentSection; reason?: string | null; changeReason?: string | null };
export const identityProofTypes: readonly string[] = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];

export const renewalSections = {
  nationalId: "identity", passport: "passport", workPermit: "permit",
  policeClearance: "clearance", drivingLicence: "driving", occupationalLicence: "occupation",
} as const satisfies Record<IdentityExpiryAlert["documentType"], DocumentSection>;

export function documentSectionFor(field: keyof IdentityPatch): DocumentSection {
  if (field === "avatarUrl") return "photo";
  if (field.startsWith("passport")) return "passport";
  if (field.startsWith("workPermit")) return "permit";
  if (field.startsWith("policeClearance")) return "clearance";
  if (field.startsWith("drivingLicence")) return "driving";
  if (field.startsWith("occupationalLicence")) return "occupation";
  return "identity";
}

export function identityFieldLabel(key: keyof IdentityPatch): string {
  const otherLabels = {
    avatarUrl: "Profile photo", passportRequired: "Passport requirement", workPermitRequired: "Work permit requirement",
    drivingLicenceRequired: "Driving licence requirement", policeClearanceSubmitted: "Police clearance submitted",
    occupationalLicenceRequired: "Occupational licence requirement",
  };
  if (key in otherLabels) return otherLabels[key as keyof typeof otherLabels];
  const fields = [...identityFields, ...passportFields, ...workPermitFields, ...drivingLicenceFields,
    ...occupationalLicenceFields, ...policeClearanceFields];
  return fields.find(field => field.key === key)?.label ?? key;
}

// Compare with the original, revealed record so editing one field preserves other HR changes.
export function changedIdentityFields(original: IdentityRecord, form: FormData): IdentityPatch {
  const patch: IdentityPatch = {};
  const fields: DocumentField[] = [...identityFields];
  for (const flag of Object.keys(conditionalDocuments) as DocumentFlag[]) {
    const previous = original[flag] ?? null;
    const selected = form.get(flag);
    let enabled = previous;
    if (selected === "yes" || selected === "no" || selected === "") {
      enabled = selected === "" ? null : selected === "yes";
      if (enabled !== previous) patch[flag] = enabled;
    }
    const legacyForm = selected === null && previous === null && allowsLegacyDetails(flag);
    if (legacyForm || showDocumentDetails(original, flag, enabled)) fields.push(...conditionalDocuments[flag]);
  }
  for (const { key } of fields) {
    const input = form.get(key);
    if (typeof input !== "string") continue;
    const value = input.trim() || null;
    if (value !== (original[key] ?? null)) patch[key] = value;
  }
  return patch;
}
