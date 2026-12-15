import { isReportingBody } from '../reporting-bodies';
import {
  LIFECYCLE_CATALOGUE,
  fieldOwners,
  type CatalogueModule,
  type Owner,
  type RecordField,
} from './lifecycle-catalogue';

/**
 * Record completion by life-cycle module, as the workbook's "Module Completion %" and "Module Gap Count".
 * Every detail counts the same; a detail listed under two modules counts once in the overall score.
 * Onboarding's required details are reported apart, so a missing department stands out at any score.
 */

const filled = (value: unknown) =>
  value !== null &&
  value !== undefined &&
  (typeof value !== 'string' || value.trim().length > 0);

/** Used internally to score completion. Only the private identity API returns document values. */
export const STATUTORY_COMPLETION_SELECT = {
  nationalIdExpiryDate: true,
  taxPinNumber: true,
  socialSecurityNumber: true,
  healthInsuranceNumber: true,
  passportRequired: true,
  passportNumber: true,
  passportIssuingCountry: true,
  passportExpiryDate: true,
  workPermitRequired: true,
  workPermitNumber: true,
  workPermitExpiryDate: true,
  policeClearanceSubmitted: true,
  policeClearanceCertificateNumber: true,
  policeClearanceIssueDate: true,
  policeClearanceNextDueDate: true,
  drivingLicenceRequired: true,
  drivingLicenceNumber: true,
  drivingLicenceClass: true,
  drivingLicenceExpiryDate: true,
  occupationalLicenceRequired: true,
  occupationalLicence: true,
  occupationalLicenceExpiryDate: true,
} as const;

function statutoryValue(emp: Record<string, unknown>, field: RecordField): unknown {
  const record = emp.identityStatutory;
  return record && typeof record === 'object' ? (record as Record<string, unknown>)[field] : undefined;
}

const documentDetails = {
  passportRequired: ['passportNumber', 'passportIssuingCountry', 'passportExpiryDate'],
  occupationalLicenceRequired: ['occupationalLicence', 'occupationalLicenceExpiryDate'],
} as const;

function documentFieldApplies(
  emp: Record<string, unknown>,
  field: RecordField,
  requirement: keyof typeof documentDetails,
): boolean {
  const required = statutoryValue(emp, requirement);
  if (required != null) return field === requirement || required === true;

  // Existing documents predate the requirement flags. Keep scoring their details
  // as before. A blank document needs only the applicability decision first.
  const hasDetails = documentDetails[requirement].some((detail) => filled(statutoryValue(emp, detail)));
  return field === requirement ? !hasDetails : hasDetails;
}

function appliesToEmployee(field: RecordField, emp: Record<string, unknown>): boolean {
  switch (field) {
    case 'passportRequired':
    case 'passportNumber':
    case 'passportIssuingCountry':
    case 'passportExpiryDate':
      return documentFieldApplies(emp, field, 'passportRequired');
    case 'workPermitNumber':
    case 'workPermitExpiryDate':
      return statutoryValue(emp, 'workPermitRequired') === true;
    case 'policeClearanceCertificateNumber':
    case 'policeClearanceIssueDate':
    case 'policeClearanceNextDueDate':
      return statutoryValue(emp, 'policeClearanceSubmitted') === true;
    case 'drivingLicenceNumber':
    case 'drivingLicenceClass':
    case 'drivingLicenceExpiryDate':
      return statutoryValue(emp, 'drivingLicenceRequired') === true;
    case 'occupationalLicenceRequired':
    case 'occupationalLicence':
    case 'occupationalLicenceExpiryDate':
      return documentFieldApplies(emp, field, 'occupationalLicenceRequired');
    default:
      return true;
  }
}

export function isFieldFilled(
  field: RecordField,
  emp: Record<string, unknown>,
): boolean {
  if (Object.hasOwn(STATUTORY_COMPLETION_SELECT, field)) return filled(statutoryValue(emp, field));
  switch (field) {
    case 'fullName':
      return filled(emp.firstName) && filled(emp.lastName);
    case 'department':
      return filled(emp.departmentId);
    case 'reportingLine':
      return (
        filled(emp.reportingManagerId) ||
        emp.reportsToBoard === true ||
        isReportingBody(emp.reportingBody)
      );
    default:
      return filled(emp[field]);
  }
}

export interface CompletionGap {
  field: RecordField;
  label: string;
  owners: Owner[];
}

export interface ModuleCompletion {
  slug: string;
  number: number;
  filled: number;
  total: number;
  percent: number;
  gaps: CompletionGap[];
  /** How many of the workbook's fields for this module BEES can hold today. */
  inBees: number;
  workbookFieldCount: number;
}

export interface LifecycleCompletion {
  overall: number;
  filled: number;
  total: number;
  /** Onboarding's required details that are still empty. */
  requiredMissing: CompletionGap[];
  modules: ModuleCompletion[];
  /** Per-module percentages, keyed by module, for the dashboard and lists. */
  groups: Record<string, number>;
  /** The module with the lowest score (ties: earliest in the life cycle). */
  lowestGroup: string;
}

const percent = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 100) : 100;

function moduleCompletion(
  module: CatalogueModule,
  emp: Record<string, unknown>,
): ModuleCompletion {
  const applicable = module.fields.filter(({ field }) => appliesToEmployee(field, emp));
  const gaps = applicable
    .filter((field) => !isFieldFilled(field.field, emp))
    .map((field) => ({
      field: field.field,
      label: field.label,
      owners: fieldOwners(module, field),
    }));
  const total = applicable.length;
  return {
    slug: module.slug,
    number: module.number,
    filled: total - gaps.length,
    total,
    percent: percent(total - gaps.length, total),
    gaps,
    inBees: module.fields.length,
    workbookFieldCount: module.workbookFieldCount,
  };
}

export function lifecycleCompletion(
  emp: Record<string, unknown>,
): LifecycleCompletion {
  const modules = LIFECYCLE_CATALOGUE.filter(
    (module) => module.fields.length > 0,
  ).map((module) => moduleCompletion(module, emp));
  const fields = [
    ...new Set(
      LIFECYCLE_CATALOGUE.flatMap((module) =>
        module.fields.map((field) => field.field),
      ),
    ),
  ].filter((field) => appliesToEmployee(field, emp));
  const done = fields.filter((field) => isFieldFilled(field, emp)).length;
  const onboarding = LIFECYCLE_CATALOGUE[0];
  const requiredMissing = onboarding.fields
    .filter((field) => field.required && !isFieldFilled(field.field, emp))
    .map((field) => ({
      field: field.field,
      label: field.label,
      owners: fieldOwners(onboarding, field),
    }));
  const groups = Object.fromEntries(
    modules.map((module) => [module.slug, module.percent]),
  );
  const lowestGroup = modules.reduce(
    (low, module) => (module.percent < low.percent ? module : low),
    modules[0],
  ).slug;
  return {
    overall: percent(done, fields.length),
    filled: done,
    total: fields.length,
    requiredMissing,
    modules,
    groups,
    lowestGroup,
  };
}

/** The life-cycle modules that count, keyed by module, with the details each checks. */
export const COMPLETION_GROUPS: Record<string, readonly RecordField[]> =
  Object.fromEntries(
    LIFECYCLE_CATALOGUE.filter((module) => module.fields.length > 0).map(
      (module) => [module.slug, module.fields.map((field) => field.field)],
    ),
  );

const SHORT_TITLES: Record<string, string> = {
  onboarding: 'Onboarding information',
  'recruitment-joining': 'Recruitment & joining',
  'personal-contact-address': 'Personal & contact',
  'family-emergency-guarantor': 'Family & emergency',
  'employment-organisation-job': 'Employment & job',
  'identity-statutory-licences': 'Identity & licences',
  'education-skills': 'Education & skills',
  'training-development': 'Training & development',
};

export const COMPLETION_GROUP_LABELS: Record<string, string> =
  Object.fromEntries(
    Object.keys(COMPLETION_GROUPS).map((slug) => [
      slug,
      SHORT_TITLES[slug] ?? slug,
    ]),
  );
