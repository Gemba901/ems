import assert from "node:assert/strict";
import { test } from "node:test";
import { acknowledgementDuration, acknowledgementLabel } from "../components/ems/identity/correction-timing";
import {
  changedIdentityFields, documentFlagLabel, documentSectionFor, identityFieldLabel, isDocumentFlag, showDocumentDetails,
} from "../components/ems/identity/identity-fields";
import { profilePhotoAccess } from "../lib/profile-photo-access";
import { Role } from "../types/role";
import type { IdentityRecord } from "../services/ems-identity.service";

test("acknowledgement shows measured seconds, including immediate and multi-day receipts", () => {
  assert.equal(acknowledgementDuration(0), "0s");
  assert.equal(acknowledgementDuration(59), "59s");
  assert.equal(acknowledgementDuration(60), "1m");
  assert.equal(acknowledgementDuration(3601), "1h 1s");
  assert.equal(acknowledgementDuration(2 * 86400 + 3661), "2d 1h 1m 1s");
  assert.equal(acknowledgementDuration(null), null);
  assert.equal(acknowledgementDuration(-1), null);
});

test("only a recorded acknowledgement identifies an HR receiver and elapsed time", () => {
  const pending = { status: "PENDING", acknowledgedAt: null, acknowledgerName: null, acknowledgementSeconds: null } as const;
  assert.equal(acknowledgementLabel(pending), null);
  for (const status of ["APPROVED", "RETURNED"] as const) {
    assert.equal(acknowledgementLabel({ ...pending, status }), "Acknowledgement not recorded");
  }
  const received = { ...pending, acknowledgedAt: "2026-12-15T10:00:00Z", acknowledgerName: "Grace" };
  assert.equal(acknowledgementLabel(received), "Acknowledged by Grace");
  assert.equal(acknowledgementLabel({ ...received, acknowledgementSeconds: 0 }), "Acknowledged by Grace in 0s");
  assert.equal(acknowledgementLabel({ ...received, status: "APPROVED", acknowledgementSeconds: 68 }), "Acknowledged by Grace in 1m 8s");
});

const original: IdentityRecord = {
  employeeId: "employee", employeeName: "Test employee", employeeCode: null, avatarUrl: null,
  nationalId: "001234", nationalIdExpiryDate: "2027-01-05", taxPinNumber: null,
  socialSecurityNumber: "A0031", healthInsuranceNumber: null,
  passportRequired: null, passportNumber: null, passportIssuingCountry: null, passportExpiryDate: null,
  passportStatus: "missing", passportDaysRemaining: null,
  workPermitRequired: null, workPermitNumber: null, workPermitExpiryDate: null,
  workPermitStatus: "missing", workPermitDaysRemaining: null,
  policeClearanceSubmitted: null, policeClearanceCertificateNumber: null, policeClearanceIssueDate: null,
  policeClearanceNextDueDate: null, policeClearanceStatus: "missing", policeClearanceDaysRemaining: null,
  drivingLicenceRequired: null, drivingLicenceNumber: null, drivingLicenceClass: null, drivingLicenceExpiryDate: null,
  drivingLicenceStatus: "missing", drivingLicenceDaysRemaining: null,
  occupationalLicenceRequired: null, occupationalLicence: null, occupationalLicenceExpiryDate: null, occupationalLicenceStatus: "missing",
  occupationalLicenceDaysRemaining: null,
  status: "valid", daysRemaining: 35, canEdit: true,
};

test("editing a registration preserves leading zeros and sends only changed fields", () => {
  const form = new FormData();
  form.set("nationalId", "001234");
  form.set("taxPinNumber", " 001009 ");
  form.set("healthInsuranceNumber", "");
  form.set("status", "expired");
  assert.deepEqual(changedIdentityFields(original, form), { taxPinNumber: "001009" });
});

test("clearing a recorded date sends null while omitted details are preserved", () => {
  const form = new FormData();
  form.set("nationalIdExpiryDate", "");
  assert.deepEqual(changedIdentityFields(original, form), { nationalIdExpiryDate: null });
});

test("document requirements distinguish undecided from excluded, while clearance remains a yes/no answer", () => {
  for (const flag of ["passportRequired", "workPermitRequired", "drivingLicenceRequired", "occupationalLicenceRequired"] as const) {
    assert.ok(isDocumentFlag(flag));
    assert.equal(documentFlagLabel(flag, null), "Not set");
    assert.equal(documentFlagLabel(flag, undefined), "Not set");
    assert.equal(documentFlagLabel(flag, false), "Not applicable");
    assert.equal(documentFlagLabel(flag, true), "Required");
    assert.equal(showDocumentDetails(original, flag), false);
    assert.equal(showDocumentDetails(original, flag, false), false);
    assert.equal(showDocumentDetails(original, flag, true), true);
  }
  assert.equal(documentFlagLabel("policeClearanceSubmitted", false), "No");
  assert.equal(documentFlagLabel("policeClearanceSubmitted", true), "Yes");
  assert.equal(isDocumentFlag("passportNumber"), false);
});

test("existing passport and occupational details remain visible and editable without setting a requirement", () => {
  const record = { ...original, passportNumber: "P001", occupationalLicenceExpiryDate: "2029-01-01" };
  assert.equal(showDocumentDetails(record, "passportRequired"), true);
  assert.equal(showDocumentDetails(record, "occupationalLicenceRequired"), true);
  const form = new FormData();
  form.set("passportRequired", "");
  form.set("occupationalLicenceRequired", "");
  form.set("passportNumber", "P002");
  form.set("occupationalLicenceExpiryDate", "2030-02-01");
  assert.deepEqual(changedIdentityFields(record, form), { passportNumber: "P002", occupationalLicenceExpiryDate: "2030-02-01" });
});

test("excluding a document preserves its details, including when only changing a different document", () => {
  const record = { ...original, passportRequired: true, passportNumber: "P001", occupationalLicenceRequired: false, occupationalLicence: "Crane" };
  assert.equal(showDocumentDetails(record, "passportRequired", false), false);
  assert.equal(showDocumentDetails(record, "occupationalLicenceRequired"), false);
  const form = new FormData();
  form.set("passportRequired", "no");
  form.set("passportNumber", "");
  form.set("occupationalLicence", "stale");
  assert.deepEqual(changedIdentityFields(record, form), { passportRequired: false });
  form.set("passportRequired", "");
  assert.deepEqual(changedIdentityFields(record, form), { passportRequired: null });
});

test("reactivating excluded documents sends the flags and only newly supplied details", () => {
  const record = { ...original, passportRequired: false, occupationalLicenceRequired: false };
  const form = new FormData();
  form.set("passportRequired", "yes");
  form.set("passportNumber", "");
  form.set("occupationalLicenceRequired", "yes");
  form.set("occupationalLicence", " Crane ");
  form.set("occupationalLicenceExpiryDate", "");
  assert.deepEqual(changedIdentityFields(record, form), {
    passportRequired: true, occupationalLicenceRequired: true, occupationalLicence: "Crane",
  });
});

test("passport and permit edits preserve leading zeros and never send computed results", () => {
  const form = new FormData();
  form.set("passportNumber", " 001245 ");
  form.set("passportIssuingCountry", " Kenya ");
  form.set("passportExpiryDate", "2030-06-01");
  form.set("workPermitRequired", "yes");
  form.set("workPermitNumber", " 00010 ");
  form.set("workPermitExpiryDate", "2028-12-05");
  form.set("passportStatus", "valid");
  form.set("workPermitDaysRemaining", "300");
  assert.deepEqual(changedIdentityFields(original, form), {
    passportNumber: "001245", passportIssuingCountry: "Kenya", passportExpiryDate: "2030-06-01",
    workPermitRequired: true, workPermitNumber: "00010", workPermitExpiryDate: "2028-12-05",
  });
});

test("changing the permit requirement to No or undecided keeps saved permit details", () => {
  const required = { ...original, workPermitRequired: true, workPermitNumber: "P001" };
  const form = new FormData();
  form.set("workPermitRequired", "no");
  form.set("workPermitNumber", "");
  assert.deepEqual(changedIdentityFields(required, form), { workPermitRequired: false });
  form.set("workPermitRequired", "");
  assert.deepEqual(changedIdentityFields(required, form), { workPermitRequired: null });
});

test("making a permit required without re-entering hidden values sends only the flag", () => {
  const form = new FormData();
  form.set("workPermitRequired", "yes");
  form.set("workPermitNumber", "");
  form.set("workPermitExpiryDate", "");
  assert.deepEqual(changedIdentityFields({ ...original, workPermitRequired: false }, form), { workPermitRequired: true });
});

test("clearing a visible work permit field updates just that field", () => {
  const form = new FormData();
  form.set("workPermitRequired", "yes");
  form.set("workPermitExpiryDate", "");
  assert.deepEqual(changedIdentityFields({ ...original, workPermitRequired: true, workPermitExpiryDate: "2027-01-01" }, form), { workPermitExpiryDate: null });
});

test("saves police clearance, driving licence and occupational credentials independently of computed status", () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    policeClearanceSubmitted: "yes", policeClearanceCertificateNumber: " 00011 ",
    policeClearanceIssueDate: "2026-11-03", policeClearanceNextDueDate: "2027-11-03",
    drivingLicenceRequired: "yes", drivingLicenceNumber: "0012", drivingLicenceClass: " B ",
    drivingLicenceExpiryDate: "2028-02-29", occupationalLicence: " Forklift certificate ",
    occupationalLicenceExpiryDate: "2029-10-10", drivingLicenceStatus: "valid", policeClearanceDaysRemaining: "100",
  })) form.set(key, value);
  assert.deepEqual(changedIdentityFields(original, form), {
    policeClearanceSubmitted: true, policeClearanceCertificateNumber: "00011",
    policeClearanceIssueDate: "2026-11-03", policeClearanceNextDueDate: "2027-11-03",
    drivingLicenceRequired: true, drivingLicenceNumber: "0012", drivingLicenceClass: "B",
    drivingLicenceExpiryDate: "2028-02-29", occupationalLicence: "Forklift certificate",
    occupationalLicenceExpiryDate: "2029-10-10",
  });
});

test("disabling police and driving sections only sends the selected answers; unrelated edits still save", () => {
  const record = { ...original, policeClearanceSubmitted: true, policeClearanceCertificateNumber: "00011",
    drivingLicenceRequired: true, drivingLicenceNumber: "0012", occupationalLicenceExpiryDate: "2029-01-01" };
  const form = new FormData();
  form.set("policeClearanceSubmitted", "no");
  form.set("drivingLicenceRequired", "");
  form.set("policeClearanceCertificateNumber", "stale");
  form.set("drivingLicenceNumber", "");
  form.set("occupationalLicenceExpiryDate", "");
  assert.deepEqual(changedIdentityFields(record, form), {
    policeClearanceSubmitted: false, drivingLicenceRequired: null, occupationalLicenceExpiryDate: null,
  });
});

test("restoring previously hidden document fields preserves stored values when the form has no new values", () => {
  const record = { ...original, policeClearanceSubmitted: false, drivingLicenceRequired: false };
  const form = new FormData();
  form.set("policeClearanceSubmitted", "yes");
  form.set("drivingLicenceRequired", "yes");
  form.set("policeClearanceIssueDate", "");
  form.set("drivingLicenceNumber", "");
  assert.deepEqual(changedIdentityFields(record, form), { policeClearanceSubmitted: true, drivingLicenceRequired: true });
});

test("a returned field opens its matching correction form, including photo and conditional requirements", () => {
  assert.equal(documentSectionFor("avatarUrl"), "photo");
  assert.equal(documentSectionFor("passportRequired"), "passport");
  assert.equal(documentSectionFor("occupationalLicenceRequired"), "occupation");
  assert.equal(documentSectionFor("workPermitRequired"), "permit");
  assert.equal(documentSectionFor("drivingLicenceClass"), "driving");
  assert.equal(documentSectionFor("policeClearanceNextDueDate"), "clearance");
  assert.equal(documentSectionFor("occupationalLicenceExpiryDate"), "occupation");
  assert.equal(documentSectionFor("passportIssuingCountry"), "passport");
  assert.equal(documentSectionFor("healthInsuranceNumber"), "identity");
  assert.equal(identityFieldLabel("avatarUrl"), "Profile photo");
  assert.equal(identityFieldLabel("passportRequired"), "Passport requirement");
  assert.equal(identityFieldLabel("occupationalLicenceRequired"), "Occupational licence requirement");
  assert.equal(identityFieldLabel("taxPinNumber"), "Tax / PIN number");
});

test("EMS employees can request a photo change from their own profile, and HR can manage other employee photos", () => {
  const employee = { roleLevel: Role.EMPLOYEE, isAdminOrg: false };
  assert.equal(profilePhotoAccess(true, true, employee, true), "request-correction");
  assert.equal(profilePhotoAccess(true, true, { ...employee, roleLevel: Role.ADMIN }, false), "read-only");
  assert.equal(profilePhotoAccess(true, true, { ...employee, roleLevel: Role.HR }, false), "identity");
});

test("direct personal photo editing is available only for a confirmed non-EMS, non-admin company", () => {
  const employee = { roleLevel: Role.EMPLOYEE, isAdminOrg: false };
  assert.equal(profilePhotoAccess(false, false, employee, true), "read-only");
  assert.equal(profilePhotoAccess(true, false, employee, true), "self-upload");
  assert.equal(profilePhotoAccess(true, false, employee, false), "read-only");
  assert.equal(profilePhotoAccess(true, false, { ...employee, isAdminOrg: true }, true), "request-correction");
  assert.equal(profilePhotoAccess(true, false, { roleLevel: Role.HR, isAdminOrg: true }, false), "identity");
});
