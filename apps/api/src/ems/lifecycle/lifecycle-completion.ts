import { isReportingBody } from '../reporting-bodies';
import {
  LIFECYCLE_CATALOGUE,
  fieldOwners,
  type CatalogueField,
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

export function isFieldFilled(
  field: RecordField,
  emp: Record<string, unknown>,
): boolean {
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
      return filled(recordValue(field, emp));
  }
}

/**
 * A detail's value on the record. Modules 2 and 3 keep their own details in emsPersonalDetails / emsFamilyDetails
 * when the record comes straight from the database.
 */
export function recordValue(field: RecordField, emp: Record<string, unknown>): unknown {
  if (emp[field] !== undefined && emp[field] !== null) return emp[field];
  for (const own of ['emsPersonalDetails', 'emsFamilyDetails'] as const) {
    const value = (emp[own] as Record<string, unknown> | null | undefined)?.[field];
    if (value !== undefined && value !== null) return value;
  }
  return emp[field] ?? null;
}

/** Who a score is for: HR (every detail) or the person and their HOD (HR's own checks left out). */
export type Audience = 'hr' | 'self';

/**
 * Whether a detail counts for this record: a conditional one only when the other detail has one of its values
 * (spouse name when married), and HR's own checks only in HR's score.
 */
export function fieldApplies(field: CatalogueField, emp: Record<string, unknown>, audience: Audience = 'hr') {
  if (field.hrOnly && audience !== 'hr') return false;
  if (!field.appliesWhen) return true;
  return field.appliesWhen.in.includes(recordValue(field.appliesWhen.field, emp) as string | boolean);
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

export function moduleCompletion(
  module: CatalogueModule,
  emp: Record<string, unknown>,
  audience: Audience = 'hr',
): ModuleCompletion {
  const counted = module.fields.filter((field) => fieldApplies(field, emp, audience));
  const gaps = counted
    .filter((field) => !isFieldFilled(field.field, emp))
    .map((field) => ({
      field: field.field,
      label: field.label,
      owners: fieldOwners(module, field),
    }));
  const total = counted.length;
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
  audience: Audience = 'hr',
): LifecycleCompletion {
  const modules = LIFECYCLE_CATALOGUE.filter(
    (module) => module.fields.length > 0,
  ).map((module) => moduleCompletion(module, emp, audience));
  const fields = [
    ...new Set(
      LIFECYCLE_CATALOGUE.flatMap((module) =>
        module.fields
          .filter((field) => fieldApplies(field, emp, audience))
          .map((field) => field.field),
      ),
    ),
  ];
  const done = fields.filter((field) => isFieldFilled(field, emp)).length;
  const onboarding = LIFECYCLE_CATALOGUE[0];
  const requiredMissing = onboarding.fields
    .filter(
      (field) =>
        (field.required || contactRequired(field.field, emp)) &&
        !isFieldFilled(field.field, emp),
    )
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
  onboarding: 'Onboarding Details',
  'recruitment-joining': 'Recruitment & Hiring',
  'personal-contact-address': 'Bio-data & Contacts',
  'family-emergency-guarantor': 'Family & Emergency Contacts',
  'employment-organisation-job': 'Position & Contract',
  'identity-statutory-licences': 'Identity & Compliance',
  'education-skills': 'Qualifications & Skills',
  'training-development': 'Learning & Development',
};

export const COMPLETION_GROUP_LABELS: Record<string, string> =
  Object.fromEntries(
    Object.keys(COMPLETION_GROUPS).map((slug) => [
      slug,
      SHORT_TITLES[slug] ?? slug,
    ]),
  );

/**
 * Registration asks only for the contact of the company's channel (a WhatsApp number or an email), so the required
 * details ask for the same one. The channel comes with the record (organization.communicationChannel); before the
 * company chooses one, neither contact is required.
 */
export function contactRequired(
  field: RecordField,
  emp: Record<string, unknown>,
): boolean {
  const channel = (
    emp.organization as { communicationChannel?: string | null } | null | undefined
  )?.communicationChannel;
  return (
    (channel === 'WHATSAPP' && field === 'whatsappNumber') ||
    (channel === 'EMAIL' && field === 'email')
  );
}
