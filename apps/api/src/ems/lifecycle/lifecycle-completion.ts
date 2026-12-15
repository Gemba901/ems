import { isReportingBody } from '../reporting-bodies';
import { positionKey } from '../employment/position-key';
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

/**
 * Add to an employee select so completion can see the job description from the Module 4 library.
 * Only acknowledged issues, with the position and latest version of the JD each belongs to.
 */
export const JD_ACKNOWLEDGED_SELECT = {
  emsJobDescriptionIssues: {
    where: { acknowledgedAt: { not: null } },
    select: {
      versionId: true,
      version: {
        select: {
          jobDescription: {
            select: {
              departmentId: true,
              positionKey: true,
              versions: { orderBy: { version: 'desc' }, take: 1, select: { id: true } },
            },
          },
        },
      },
    },
  },
} as const;

type AcknowledgedIssue = {
  versionId: string;
  version: { jobDescription: { departmentId: string; positionKey: string; versions: { id: string }[] } };
};

/**
 * The person acknowledged the latest version of the JD for their current position (department + job title),
 * the same rule as Module 4's "Acknowledged" status. The old free-text Employee.jobDescription no longer counts.
 */
export function jobDescriptionAcknowledged(emp: Record<string, unknown>): boolean {
  const key = positionKey(typeof emp.jobTitle === 'string' ? emp.jobTitle : null);
  if (!filled(emp.departmentId) || !key) return false;
  const issues = (emp.emsJobDescriptionIssues ?? []) as AcknowledgedIssue[];
  return issues.some(({ versionId, version: { jobDescription: jd } }) =>
    jd.departmentId === emp.departmentId && jd.positionKey === key && jd.versions[0]?.id === versionId);
}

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
    case 'jobDescription':
      return jobDescriptionAcknowledged(emp);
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
  const gaps = module.fields
    .filter((field) => !isFieldFilled(field.field, emp))
    .map((field) => ({
      field: field.field,
      label: field.label,
      owners: fieldOwners(module, field),
    }));
  const total = module.fields.length;
  return {
    slug: module.slug,
    number: module.number,
    filled: total - gaps.length,
    total,
    percent: percent(total - gaps.length, total),
    gaps,
    inBees: total,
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
  ];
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
