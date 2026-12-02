import {
  isBlankValue,
  isNotApplicable,
  normaliseKey,
} from '../onboarding-text';
import { isReportingBody, reportingBodyLabel } from '../reporting-bodies';
import {
  LIFECYCLE_CATALOGUE,
  fieldOwners,
  type Owner,
  type RecordField,
} from './lifecycle-catalogue';
import { isFieldFilled } from './lifecycle-completion';

/**
 * Where each onboarding detail of a record came from: the import HR registered it from, added later,
 * changed since, or still missing. Comparisons are deliberately cautious: a detail is only "changed"
 * when the import's value and today's value clearly differ once spacing, case and phone formatting
 * are set aside. Anything uncertain stays "from setup".
 */

export type DetailOrigin = 'FROM_SETUP' | 'CHANGED' | 'ADDED' | 'MISSING';

export interface OriginDetail {
  field: RecordField;
  label: string;
  section: string;
  origin: DetailOrigin;
  owners: Owner[];
  /** Today's value, ready to show (empty when missing). */
  value: string | null;
  /** What the import had, only when the detail has changed since. */
  wasValue?: string;
}

/** The import record's own values (as imported), for the onboarding details. */
export interface ImportedValues {
  plantBranchCode?: string | null;
  employeeCode?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  whatsappNumber?: string | null;
  mobileNumber?: string | null;
  workEmail?: string | null;
  gender?: string | null;
  nationality?: string | null;
  currentDepartment?: string | null;
  hodName?: string | null;
  hodDesignation?: string | null;
  workArea?: string | null;
  subSection?: string | null;
  jobDesignation?: string | null;
  beesAccessLevel?: string | null;
  shift?: string | null;
  reportingToName?: string | null;
  reportingToEmployeeId?: string | null;
  reportingToBoard?: boolean | null;
  reportingToBody?: string | null;
  employmentStatus?: string | null;
  employmentType?: string | null;
}

/** Today's employee record, with the names the comparison needs. */
export interface CurrentRecord extends Record<string, unknown> {
  department?: { name: string } | null;
  reportingManager?: { firstName: string; lastName: string } | null;
}

const given = (value?: string | null) =>
  !isBlankValue(value) && !isNotApplicable(value);
const text = (value: unknown) =>
  normaliseKey(value == null ? null : String(value));
const lastDigits = (value: unknown) =>
  String(value ?? '')
    .replace(/\D/g, '')
    .slice(-9);

/** Whether the import had the detail, whether today's value matches it, and the import's value for display. */
type Comparison = { imported: boolean; same: boolean; was?: string | null };

function compare(
  field: RecordField,
  rec: ImportedValues,
  emp: CurrentRecord,
): Comparison {
  const plain = (imported?: string | null, current?: unknown): Comparison => ({
    imported: given(imported),
    same: text(imported) === text(current),
    was: imported?.trim() || null,
  });
  switch (field) {
    case 'plantBranch':
      return plain(rec.plantBranchCode, emp.plantBranch);
    case 'employeeCode':
      return plain(rec.employeeCode, emp.employeeCode);
    case 'fullName':
      return {
        imported: given(rec.firstName) && given(rec.lastName),
        was: `${rec.firstName ?? ''} ${rec.lastName ?? ''}`.trim(),
        same:
          text(`${rec.firstName} ${rec.lastName}`) ===
          text(`${emp.firstName} ${emp.lastName}`),
      };
    case 'whatsappNumber':
      return {
        imported: given(rec.whatsappNumber),
        was: rec.whatsappNumber?.trim(),
        same: lastDigits(rec.whatsappNumber) === lastDigits(emp.whatsappNumber),
      };
    case 'phone':
      return {
        imported: given(rec.mobileNumber),
        was: rec.mobileNumber?.trim(),
        same: lastDigits(rec.mobileNumber) === lastDigits(emp.phone),
      };
    case 'email':
      return plain(rec.workEmail, emp.email);
    case 'gender':
      return {
        imported: given(rec.gender),
        was: rec.gender?.trim(),
        same: text(rec.gender).charAt(0) === text(emp.gender).charAt(0),
      };
    case 'nationality':
      return plain(rec.nationality, emp.nationality);
    case 'department':
      return plain(rec.currentDepartment, emp.department?.name);
    case 'hodName':
      return plain(rec.hodName, emp.hodName);
    case 'hodDesignation':
      return plain(rec.hodDesignation, emp.hodDesignation);
    case 'workStation':
      return plain(rec.workArea, emp.workStation);
    case 'subSection':
      return plain(rec.subSection, emp.subSection);
    case 'jobTitle':
      return plain(rec.jobDesignation, emp.jobTitle);
    case 'beesAccessLevel':
      return plain(rec.beesAccessLevel, emp.beesAccessLevel);
    case 'shift':
      return plain(rec.shift, emp.shift);
    case 'employmentStatus':
      return plain(rec.employmentStatus, emp.employmentStatus);
    case 'employmentType':
      return plain(rec.employmentType, emp.employmentType);
    case 'reportingLine': {
      const toBody = rec.reportingToBoard
        ? 'BOARD'
        : isReportingBody(rec.reportingToBody)
          ? rec.reportingToBody
          : null;
      const imported =
        given(rec.reportingToName) || !!rec.reportingToEmployeeId || !!toBody;
      const currentBody =
        emp.reportsToBoard === true
          ? 'BOARD'
          : isReportingBody(emp.reportingBody)
            ? emp.reportingBody
            : null;
      const manager = emp.reportingManager
        ? `${emp.reportingManager.firstName} ${emp.reportingManager.lastName}`
        : null;
      const same = toBody
        ? toBody === currentBody
        : rec.reportingToEmployeeId
          ? rec.reportingToEmployeeId === emp.reportingManagerId
          : text(rec.reportingToName) === text(manager);
      return { imported, same, was: toBody ? reportingBodyLabel(toBody) : rec.reportingToName?.trim() };
    }
    // Not in the import template (level): never "from setup".
    default:
      return { imported: false, same: false };
  }
}

export function recordOrigin(
  imported: ImportedValues | null,
  emp: CurrentRecord,
): OriginDetail[] {
  const onboarding = LIFECYCLE_CATALOGUE[0];
  return onboarding.fields.map((detail) => {
    const now = isFieldFilled(detail.field, emp);
    const { imported: wasImported, same } = imported
      ? compare(detail.field, imported, emp)
      : { imported: false, same: false };
    const origin: DetailOrigin = !now
      ? 'MISSING'
      : !wasImported
        ? 'ADDED'
        : same
          ? 'FROM_SETUP'
          : 'CHANGED';
    const changedFrom = origin === 'CHANGED' && imported ? compare(detail.field, imported, emp).was : null;
    return {
      field: detail.field,
      label: detail.label,
      section: detail.section,
      origin,
      owners: fieldOwners(onboarding, detail),
      value: now ? currentValue(detail.field, emp) : null,
      ...(changedFrom ? { wasValue: changedFrom } : {}),
    };
  });
}

/** "CONTRACT_ENDED" → "Contract ended". */
const human = (value: unknown) => {
  const words = String(value).replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Today's value of an onboarding detail, as a person would read it. */
export function currentValue(field: RecordField, emp: CurrentRecord): string | null {
  switch (field) {
    case 'fullName':
      return [emp.firstName, emp.middleName, emp.lastName].filter((part) => typeof part === 'string' && part.trim()).join(' ');
    case 'department':
      return emp.department?.name ?? null;
    case 'reportingLine':
      if (emp.reportingManager) return `${emp.reportingManager.firstName} ${emp.reportingManager.lastName}`;
      if (emp.reportsToBoard === true) return 'Board';
      return reportingBodyLabel(emp.reportingBody);
    case 'phone':
    case 'whatsappNumber': {
      const digits = String(emp[field] ?? '').replace(/\D/g, '');
      return digits ? `+${digits}` : null;
    }
    case 'gender':
    case 'employmentStatus':
    case 'employmentType':
      return emp[field] ? human(emp[field]) : null;
    default: {
      const value = emp[field];
      return typeof value === 'string' ? value.trim() || null : value == null ? null : String(value as string | number);
    }
  }
}
