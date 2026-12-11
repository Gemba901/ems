import { BadRequestException } from '@nestjs/common';
import parsePhoneNumber from 'libphonenumber-js/max';

/**
 * The life-cycle modules that have their own page in BEES: which details each holds, where each is stored, who
 * sees it and whether HR edits it here. Plain data and functions (no database), so they can be tested.
 *
 * Phase 1: HR, Admin and Super Admin edit; the person and (for some sections) their HOD see. Self-service edits
 * and approvals come later and write to the same change log.
 */

export type FieldType = 'text' | 'longText' | 'email' | 'phone' | 'date' | 'choice' | 'yesNo' | 'number';
/** Where a value lives: an Employee column, or a module's own table (Module 2: personal, Module 3: family). */
export type FieldStore = 'employee' | 'personal' | 'family';

export interface ModuleField {
  key: string;
  label: string;
  section: string;
  type: FieldType;
  store: FieldStore;
  options?: readonly { value: string; label: string }[];
  /** Max characters for text. */
  max?: number;
  /** HR can edit it on this page. Otherwise `readOnlyReason` says where it changes. */
  editable: boolean;
  readOnlyReason?: string;
  /**
   * How an empty detail counts (the same four kinds in every module):
   * - required: empty is a gap.
   * - none: "they don't have one" is a real answer (a tick box, stored as N/A), so it counts as answered.
   * - optional: never counted, never a gap (middle name, preferred name).
   * - conditional: applies only when another answer says so (spouse when married); otherwise skipped. From Module 3.
   * Zero is an answer for numbers (dependants = 0 is filled), whatever the kind.
   */
  kind: FieldKind;
  /** For kind "none": the tick box and how the answer reads, e.g. "No work mobile". */
  noneLabel?: string;
  /**
   * For kind "conditional": the detail in the same section that decides whether this one applies, and the values
   * (as edited: "MARRIED", "YES") that make it apply. Same rule as the catalogue's `appliesWhen`.
   */
  appliesWhen?: { key: string; in: readonly string[] };
  /** HR's own checks: never shown to the person or their HOD. */
  hrOnly?: boolean;
  /** For type "number": the largest value accepted. */
  maxNumber?: number;
  hint?: string;
}

export interface ModuleSection {
  code: string;
  title: string;
  /** The person's HOD sees this section for people in their department. */
  hodSees?: boolean;
}

export interface RecordModule {
  slug: string;
  number: number;
  title: string;
  shortTitle: string;
  sections: readonly ModuleSection[];
  fields: readonly ModuleField[];
}

export const NOT_APPLICABLE = 'N/A';
export const YES_NO = [
  { value: 'YES', label: 'Yes' },
  { value: 'NO', label: 'No' },
] as const;
export type FieldKind = 'required' | 'none' | 'optional' | 'conditional';

const GENDERS = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
] as const;

export const MARITAL_STATUSES = [
  { value: 'SINGLE', label: 'Single' },
  { value: 'MARRIED', label: 'Married' },
  { value: 'DIVORCED', label: 'Divorced' },
  { value: 'SEPARATED', label: 'Separated' },
  { value: 'WIDOWED', label: 'Widowed' },
] as const;

export const GUARANTOR_RESULTS = [
  { value: 'CONFIRMED', label: 'Confirmed the guarantee' },
  { value: 'NOT_CONFIRMED', label: 'Did not confirm' },
] as const;

export const RESIDENCE_STATUSES = [
  { value: 'CITIZEN', label: 'Citizen' },
  { value: 'PERMANENT_RESIDENT', label: 'Permanent resident' },
  { value: 'WORK_PERMIT', label: 'Work permit holder' },
  { value: 'OTHER', label: 'Other' },
] as const;

const NAMES = 'Names change with a supporting document, in a later update.';
const WORK_EMAIL_HINT = 'Company-issued or personal, whichever they use for work.';
const LOGIN = "This is the person's login; it changes with a code sent to them, in a later update.";

const RECORD_MODULES_LIST: RecordModule[] = [
  {
    slug: 'personal-contact-address',
    number: 2,
    title: 'Personal, contact & address',
    shortTitle: 'Personal & contact',
    sections: [
      { code: '2.1', title: 'Personal information' },
      { code: '2.2', title: 'Contact information' },
      { code: '2.3', title: 'Address information' },
    ],
    fields: [
      { key: 'firstName', label: 'First name', section: '2.1', type: 'text', store: 'employee', kind: 'required', editable: false, readOnlyReason: NAMES },
      { key: 'middleName', label: 'Middle name', section: '2.1', type: 'text', store: 'employee', kind: 'optional', editable: false, readOnlyReason: NAMES },
      { key: 'lastName', label: 'Last name', section: '2.1', type: 'text', store: 'employee', kind: 'required', editable: false, readOnlyReason: NAMES },
      { key: 'preferredName', label: 'Preferred name', section: '2.1', type: 'text', store: 'personal', kind: 'optional', editable: true, max: 80,
        hint: 'What BEES calls them day to day, e.g. "Wanjiku". Their legal name stays on their record.' },
      { key: 'dateOfBirth', label: 'Date of birth', section: '2.1', type: 'date', store: 'employee', kind: 'required', editable: true },
      { key: 'gender', label: 'Gender', section: '2.1', type: 'choice', store: 'employee', kind: 'required', editable: true, options: GENDERS },
      { key: 'nationality', label: 'Nationality', section: '2.1', type: 'text', store: 'employee', kind: 'required', editable: true, max: 80 },
      { key: 'countryOfBirth', label: 'Country of birth', section: '2.1', type: 'text', store: 'personal', kind: 'required', editable: true, max: 80 },
      { key: 'phone', label: 'Personal mobile number (login)', section: '2.2', type: 'phone', store: 'employee', kind: 'required', editable: false, readOnlyReason: LOGIN },
      { key: 'personalEmail', label: 'Personal email address', section: '2.2', type: 'email', store: 'personal', kind: 'none', editable: true, max: 320,
        noneLabel: 'None besides the email used for work' },
      { key: 'workMobile', label: 'Work mobile number', section: '2.2', type: 'phone', store: 'personal', kind: 'none', editable: true,
        noneLabel: 'No work mobile' },
      { key: 'email', label: 'Email used for work', section: '2.2', type: 'email', store: 'employee', kind: 'required', editable: false, readOnlyReason: LOGIN,
        hint: WORK_EMAIL_HINT },
      { key: 'currentAddress', label: 'Current residential address', section: '2.3', type: 'longText', store: 'personal', kind: 'required', editable: true, max: 500 },
      { key: 'homeAddress', label: 'Permanent / home address', section: '2.3', type: 'longText', store: 'employee', kind: 'required', editable: true, max: 500 },
      { key: 'countryOfResidence', label: 'Country of residence', section: '2.3', type: 'text', store: 'personal', kind: 'required', editable: true, max: 80 },
      { key: 'residenceStatus', label: 'Residence status', section: '2.3', type: 'choice', store: 'personal', kind: 'required', editable: true, options: RESIDENCE_STATUSES },
    ],
  },
];

const NEEDS_GUARANTOR = { key: 'guarantorRequired', in: ['YES'] } as const;
const CONTACTED = { key: 'guarantorHrContacted', in: ['YES'] } as const;

// Module 3: family, next of kin and emergency contact, guarantor.
RECORD_MODULES_LIST.push({
  slug: 'family-emergency-guarantor',
  number: 3,
  title: 'Family, emergency & guarantor',
  shortTitle: 'Family & emergency',
  sections: [
    { code: '3.1', title: 'Family & dependants' },
    // HODs see their department's next of kin and emergency contacts (and nothing else of Module 3).
    { code: '3.2', title: 'Next of kin & emergency contact', hodSees: true },
    { code: '3.3', title: 'Guarantor' },
  ],
  fields: [
    { key: 'maritalStatus', label: 'Marital status', section: '3.1', type: 'choice', store: 'family', kind: 'required', editable: true, options: MARITAL_STATUSES },
    { key: 'spouseName', label: 'Spouse name', section: '3.1', type: 'text', store: 'family', kind: 'conditional', editable: true, max: 200,
      appliesWhen: { key: 'maritalStatus', in: ['MARRIED'] } },
    { key: 'dependants', label: 'Number of dependants', section: '3.1', type: 'number', store: 'family', kind: 'required', editable: true, maxNumber: 30,
      hint: 'Children and others who depend on them. 0 is an answer.' },
    { key: 'nextOfKinName', label: 'Next of kin name', section: '3.2', type: 'text', store: 'family', kind: 'required', editable: true, max: 200 },
    { key: 'nextOfKinRelationship', label: 'Next of kin relationship', section: '3.2', type: 'text', store: 'family', kind: 'required', editable: true, max: 80,
      hint: 'e.g. Mother, Brother, Spouse' },
    { key: 'nextOfKinPhone', label: 'Next of kin number', section: '3.2', type: 'phone', store: 'family', kind: 'required', editable: true },
    { key: 'emergencyContactName', label: 'Emergency contact name', section: '3.2', type: 'text', store: 'employee', kind: 'required', editable: true, max: 200 },
    { key: 'emergencyContactRelationship', label: 'Emergency contact relationship', section: '3.2', type: 'text', store: 'employee', kind: 'required', editable: true, max: 80 },
    { key: 'emergencyContactPhone', label: 'Emergency contact number', section: '3.2', type: 'phone', store: 'employee', kind: 'required', editable: true },
    { key: 'guarantorRequired', label: 'Guarantor required', section: '3.3', type: 'yesNo', store: 'family', kind: 'required', editable: true },
    { key: 'guarantorName', label: 'Guarantor name', section: '3.3', type: 'text', store: 'family', kind: 'conditional', editable: true, max: 200, appliesWhen: NEEDS_GUARANTOR },
    { key: 'guarantorRelationship', label: 'Guarantor relationship', section: '3.3', type: 'text', store: 'family', kind: 'conditional', editable: true, max: 80, appliesWhen: NEEDS_GUARANTOR },
    { key: 'guarantorPhone', label: 'Guarantor mobile number', section: '3.3', type: 'phone', store: 'family', kind: 'conditional', editable: true, appliesWhen: NEEDS_GUARANTOR },
    { key: 'guarantorAddress', label: 'Guarantor address', section: '3.3', type: 'longText', store: 'family', kind: 'conditional', editable: true, max: 500, appliesWhen: NEEDS_GUARANTOR },
    { key: 'guarantorHrContacted', label: 'Guarantor contacted by HR', section: '3.3', type: 'yesNo', store: 'family', kind: 'conditional', editable: true,
      appliesWhen: NEEDS_GUARANTOR, hrOnly: true },
    { key: 'guarantorContactDate', label: 'Guarantor contact date', section: '3.3', type: 'date', store: 'family', kind: 'conditional', editable: true,
      appliesWhen: CONTACTED, hrOnly: true },
    { key: 'guarantorVerification', label: 'Guarantor verification result', section: '3.3', type: 'choice', store: 'family', kind: 'conditional', editable: true,
      options: GUARANTOR_RESULTS, appliesWhen: CONTACTED, hrOnly: true },
  ],
});

// Yes/no details edit as a two-option choice.
for (const module of RECORD_MODULES_LIST)
  for (const field of module.fields) if (field.type === 'yesNo' && !field.options) field.options = YES_NO;

export const recordModule = (slug: string) => RECORD_MODULES.find((module) => module.slug === slug);

export const RECORD_MODULES: readonly RecordModule[] = RECORD_MODULES_LIST;

/** Module 2's own-table columns, for selects. */
export const PERSONAL_DETAIL_KEYS = RECORD_MODULES.flatMap((module) =>
  module.fields.filter((field) => field.store === 'personal').map((field) => field.key));

/** Module 3's own details, selected whole (HR-only ones are taken out before anything reaches the person). */
export const FAMILY_DETAILS_SELECT = {
  maritalStatus: true,
  spouseName: true,
  dependants: true,
  nextOfKinName: true,
  nextOfKinRelationship: true,
  nextOfKinPhone: true,
  guarantorRequired: true,
  guarantorName: true,
  guarantorRelationship: true,
  guarantorPhone: true,
  guarantorAddress: true,
  guarantorHrContacted: true,
  guarantorContactDate: true,
  guarantorVerification: true,
} as const;

/** HR's own checks, by key: left out of anything the person or their HOD receives. */
export const HR_ONLY_KEYS = RECORD_MODULES_LIST.flatMap((module) => module.fields.filter((field) => field.hrOnly).map((field) => field.key));

/** The person's own copy of a record: the same, without HR's own checks. */
export function withoutHrOnly<T extends { emsFamilyDetails?: Record<string, unknown> | null }>(record: T): T {
  if (!record.emsFamilyDetails) return record;
  const family = { ...record.emsFamilyDetails };
  for (const key of HR_ONLY_KEYS) delete family[key];
  return { ...record, emsFamilyDetails: family };
}

/** Select Module 2's own details with an employee (completion reads them from here). */
export const PERSONAL_DETAILS_SELECT = {
  preferredName: true,
  countryOfBirth: true,
  personalEmail: true,
  workMobile: true,
  currentAddress: true,
  countryOfResidence: true,
  residenceStatus: true,
} as const;

export const isNa = (value: unknown) => typeof value === 'string' && value.trim().toUpperCase() === NOT_APPLICABLE;

/** The country of an existing number, so a local number typed for someone in Kenya reads as Kenyan. */
export function phoneCountry(referencePhone: string | null | undefined) {
  const digits = referencePhone?.replace(/\D/g, '');
  if (!digits) return undefined;
  try {
    return parsePhoneNumber(`+${digits}`, { extract: false })?.country;
  } catch {
    return undefined;
  }
}

/** A typed phone number as stored (international digits, no "+"), or an error message. */
export function parsePhoneInput(raw: string, referencePhone?: string | null): { value: string } | { error: string } {
  const text = raw.trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return { error: 'Use digits only, e.g. +254 712 345 678.' };
  const country = text.startsWith('+') ? undefined : phoneCountry(referencePhone);
  if (!text.startsWith('+') && !country) return { error: 'Start with the country code, e.g. +254 712 345 678.' };
  try {
    const parsed = parsePhoneNumber(text, { defaultCountry: country, extract: false });
    if (!parsed?.isValid()) return { error: "That isn't a valid phone number." };
    return { value: parsed.number.slice(1) };
  } catch {
    return { error: "That isn't a valid phone number." };
  }
}

/** A stored phone number for people to read, e.g. "+254 712 345 678". */
export function displayPhone(stored: string | null | undefined) {
  if (!stored || isNa(stored)) return stored ?? null;
  try {
    const parsed = parsePhoneNumber(`+${stored.replace(/\D/g, '')}`, { extract: false });
    return parsed?.isValid() ? parsed.formatInternational() : stored;
  } catch {
    return stored;
  }
}

export type StoredValue = string | number | boolean | Date | null;

/**
 * Checks and tidies one value HR typed, for saving. Empty clears the detail. Throws a BadRequestException naming the
 * detail when it's not acceptable.
 */
export function cleanFieldValue(field: ModuleField, input: unknown, referencePhone?: string | null): StoredValue {
  if (input === null || input === undefined) return null;
  if (typeof input !== 'string') throw new BadRequestException(`${field.label}: enter text.`);
  const text = input.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (field.kind === 'none' && isNa(text)) return NOT_APPLICABLE;
  const fail = (message: string): never => { throw new BadRequestException(`${field.label}: ${message}`); };
  switch (field.type) {
    case 'text':
    case 'longText':
      if (field.max && text.length > field.max) fail(`use ${field.max} characters or fewer.`);
      return text;
    case 'email':
      if (text.length > (field.max ?? 320) || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(text)) fail('enter a valid email address.');
      return text.toLowerCase();
    case 'phone': {
      const parsed = parsePhoneInput(text, referencePhone);
      if ('error' in parsed) return fail(parsed.error);
      return parsed.value;
    }
    case 'date': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) fail('use a date like 1990-04-21.');
      const date = new Date(`${text}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) fail('that date does not exist.');
      return date;
    }
    case 'choice': {
      const option = field.options?.find((o) => o.value === text || o.label.toLowerCase() === text.toLowerCase());
      if (!option) fail('choose one of the options.');
      return option!.value;
    }
    case 'yesNo': {
      const answer = text.toUpperCase();
      if (answer !== 'YES' && answer !== 'NO') fail('choose Yes or No.');
      return answer === 'YES';
    }
    case 'number': {
      if (!/^\d+$/.test(text)) fail('enter a whole number, e.g. 0 or 3.');
      const count = Number(text);
      if (field.maxNumber !== undefined && count > field.maxNumber) fail(`use ${field.maxNumber} or fewer.`);
      return count;
    }
  }
}

/** How a stored value reads on screen (dates as YYYY-MM-DD, choices by label, phones formatted). */
export function displayValue(field: ModuleField, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (isNa(value)) return field.kind === 'none' && field.noneLabel ? field.noneLabel : NOT_APPLICABLE;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  if (field.type === 'date' && typeof value === 'string') return value.slice(0, 10);
  if (field.type === 'choice') return field.options?.find((o) => o.value === value)?.label ?? String(value);
  if (field.type === 'phone') return displayPhone(String(value));
  return String(value);
}

/** The value as kept in the change log: the same as on screen, so the log reads naturally. */
export const logValue = (field: ModuleField, value: unknown) => displayValue(field, value)?.slice(0, 1000) ?? null;

/** Two values are the same detail (dates by day, text exactly). */
export const sameValue = (field: ModuleField, a: unknown, b: unknown) =>
  (displayValue(field, a) ?? null) === (displayValue(field, b) ?? null);

/** The name BEES uses day to day: preferred name (if any) with the last name, otherwise the full legal name. */
export function everydayName(person: { firstName: string; middleName?: string | null; lastName: string; preferredName?: string | null }) {
  const preferred = person.preferredName?.trim();
  if (preferred && !isNa(preferred)) return `${preferred} ${person.lastName}`.trim();
  return [person.firstName, person.middleName?.trim() && !isNa(person.middleName) ? person.middleName.trim() : null, person.lastName]
    .filter(Boolean).join(' ').trim();
}
