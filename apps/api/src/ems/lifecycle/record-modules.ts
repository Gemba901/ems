import { BadRequestException } from '@nestjs/common';
import parsePhoneNumber from 'libphonenumber-js/max';

/**
 * The life-cycle modules that have their own page in BEES: which details each holds, where each is stored, who
 * sees it and whether HR edits it here. Plain data and functions (no database), so they can be tested.
 *
 * Phase 1: HR, Admin and Super Admin edit; the person and (for some sections) their HOD see. Self-service edits
 * and approvals come later and write to the same change log.
 */

export type FieldType = 'text' | 'longText' | 'email' | 'phone' | 'date' | 'choice';
/** Where a value lives: an Employee column, or the module's own table. */
export type FieldStore = 'employee' | 'personal';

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
export type FieldKind = 'required' | 'none' | 'optional' | 'conditional';

const GENDERS = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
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

export const RECORD_MODULES: readonly RecordModule[] = [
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

export const recordModule = (slug: string) => RECORD_MODULES.find((module) => module.slug === slug);

/** Module 2's own-table columns, for selects. */
export const PERSONAL_DETAIL_KEYS = RECORD_MODULES.flatMap((module) =>
  module.fields.filter((field) => field.store === 'personal').map((field) => field.key));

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

export type StoredValue = string | Date | null;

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
  }
}

/** How a stored value reads on screen (dates as YYYY-MM-DD, choices by label, phones formatted). */
export function displayValue(field: ModuleField, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (isNa(value)) return field.kind === 'none' && field.noneLabel ? field.noneLabel : NOT_APPLICABLE;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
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
