/**
 * The employee life cycle from the GPMS EMS workbook ("EMS - List of all the Modules" and
 * "Edit & Work Employee Master New"), limited to the details BEES can hold today.
 *
 * Each module lists the workbook's fields that map to an employee record field. Modules with none
 * (Attendance & leave reads the Leave and Team Workspace modules; the rest aren't built yet) don't
 * count towards completion. As modules are built, their fields are added here and every score
 * adjusts on its own.
 */

/** A detail of an employee record that completion checks. Most are Employee columns; three are derived. */
export type RecordField =
  | 'fullName'
  | 'reportingLine'
  | 'department'
  | 'plantBranch'
  | 'employeeCode'
  | 'whatsappNumber'
  | 'phone'
  | 'email'
  | 'gender'
  | 'nationality'
  | 'hodName'
  | 'hodDesignation'
  | 'workStation'
  | 'subSection'
  | 'jobTitle'
  | 'level'
  | 'beesAccessLevel'
  | 'shift'
  | 'employmentStatus'
  | 'employmentType'
  | 'dateJoined'
  | 'dateOfBirth'
  | 'homeAddress'
  | 'emergencyContactName'
  | 'emergencyContactRelationship'
  | 'emergencyContactPhone'
  | 'section'
  | 'grade'
  | 'jobDescription'
  | 'nationalId'
  | 'skillLevel'
  | 'trainingNeeded'
  // Module 2's own details (EmsPersonalDetails), flattened onto the record before completion.
  | 'countryOfBirth'
  | 'personalEmail'
  | 'workMobile'
  | 'currentAddress'
  | 'countryOfResidence'
  | 'residenceStatus'
  // Module 3's own details (EmsFamilyDetails), flattened the same way.
  | 'maritalStatus'
  | 'spouseName'
  | 'dependants'
  | 'nextOfKinName'
  | 'nextOfKinRelationship'
  | 'nextOfKinPhone'
  | 'guarantorRequired'
  | 'guarantorName'
  | 'guarantorRelationship'
  | 'guarantorPhone'
  | 'guarantorAddress'
  | 'guarantorHrContacted'
  | 'guarantorContactDate'
  | 'guarantorVerification';

/** Who fills a detail, from the workbook's "Action Owner". */
export type Owner = 'EMPLOYEE' | 'HR' | 'HOD' | 'MANAGER';

export interface CatalogueField {
  field: RecordField;
  /** The workbook's wording for this module. */
  label: string;
  section: string;
  /** Onboarding's "Required" details, shown apart from the score. */
  required?: boolean;
  /**
   * A conditional detail: it counts only when another detail has one of these values (spouse name when married).
   * While the other detail is empty, this one doesn't count either; the other one is the gap.
   */
  appliesWhen?: { field: RecordField; in: readonly (string | boolean)[] };
  /** HR's own checks (guarantor contacted, result): counted for HR, never shown to or counted for the person. */
  hrOnly?: boolean;
}

export interface CatalogueSection {
  code: string;
  title: string;
  owners: Owner[];
}

export interface CatalogueModule {
  slug: string;
  number: number;
  title: string;
  sections: CatalogueSection[];
  fields: CatalogueField[];
  /** How many fields the workbook lists for this module, held in BEES or not. */
  workbookFieldCount: number;
}

const f = (
  field: RecordField,
  label: string,
  section: string,
  required = false,
): CatalogueField =>
  required ? { field, label, section, required } : { field, label, section };

// Module 3's guarantor: the details count only when the employee needs a guarantor, HR's checks once HR has called.
const NEEDS_GUARANTOR = { field: 'guarantorRequired', in: [true] } as const;
const CONTACTED = { field: 'guarantorHrContacted', in: [true] } as const;
const GUARANTOR_DETAILS: CatalogueField[] = [
  { ...f('guarantorName', 'Guarantor name', '3.3'), appliesWhen: NEEDS_GUARANTOR },
  { ...f('guarantorRelationship', 'Guarantor relationship', '3.3'), appliesWhen: NEEDS_GUARANTOR },
  { ...f('guarantorPhone', 'Guarantor mobile number', '3.3'), appliesWhen: NEEDS_GUARANTOR },
  { ...f('guarantorAddress', 'Guarantor address', '3.3'), appliesWhen: NEEDS_GUARANTOR },
];

export const LIFECYCLE_CATALOGUE: readonly CatalogueModule[] = [
  {
    slug: 'onboarding',
    number: 0,
    title: 'Employee onboarding information',
    workbookFieldCount: 25,
    sections: [
      { code: '1.1', title: 'Company & employee identity', owners: ['HR'] },
      { code: '1.2', title: 'Current work assignment', owners: ['HR'] },
      { code: '1.3', title: 'Reporting & employment', owners: ['HR'] },
    ],
    // Not counted: company code, middle name and relievers ("optional, N/A" in the workbook).
    fields: [
      f('plantBranch', 'Plant / branch', '1.1'),
      f('employeeCode', 'Employee code', '1.1', true),
      f('fullName', 'Full name', '1.1', true),
      f('whatsappNumber', 'WhatsApp number', '1.1', true),
      f('phone', 'Mobile number', '1.1'),
      f('email', 'Email', '1.1', true),
      f('gender', 'Gender', '1.1'),
      f('nationality', 'Nationality', '1.1'),
      f('department', 'Department', '1.2', true),
      f('hodName', 'HOD name', '1.2'),
      f('hodDesignation', 'HOD designation', '1.2'),
      f('workStation', 'Work area / station', '1.2'),
      f('subSection', 'Sub-section', '1.2'),
      f('jobTitle', 'Job designation', '1.2', true),
      f('level', 'Level (seniority)', '1.2'),
      f('beesAccessLevel', 'BEES access level', '1.2', true),
      f('shift', 'Shift', '1.2'),
      f('reportingLine', 'Reporting to', '1.3', true),
      f('employmentStatus', 'Employment status', '1.3'),
      f('employmentType', 'Employment type', '1.3'),
    ],
  },
  {
    slug: 'recruitment-joining',
    number: 1,
    title: 'Manpower requisition, recruitment, background & joining',
    workbookFieldCount: 36,
    sections: [
      {
        code: '1.1',
        title: 'Manpower requisition & requirement',
        owners: ['HOD', 'HR'],
      },
      {
        code: '1.2',
        title: 'Recruitment source & selection',
        owners: ['HR', 'HOD'],
      },
      {
        code: '1.3',
        title: 'Background & previous employment',
        owners: ['HR'],
      },
      {
        code: '1.4',
        title: 'Joining, induction & confirmation',
        owners: ['HR', 'MANAGER'],
      },
    ],
    fields: [f('dateJoined', 'Actual joining date', '1.4')],
  },
  {
    slug: 'personal-contact-address',
    number: 2,
    title: 'Personal, contact & address',
    workbookFieldCount: 16,
    sections: [
      {
        code: '2.1',
        title: 'Personal information',
        owners: ['EMPLOYEE', 'HR'],
      },
      { code: '2.2', title: 'Contact information', owners: ['EMPLOYEE'] },
      { code: '2.3', title: 'Address information', owners: ['EMPLOYEE'] },
    ],
    // Not counted: middle name and preferred name (many people have neither).
    // Personal email and work mobile accept "N/A" (none), which counts as answered.
    fields: [
      f('fullName', 'First and last name', '2.1'),
      f('dateOfBirth', 'Date of birth', '2.1'),
      f('gender', 'Gender', '2.1'),
      f('nationality', 'Nationality', '2.1'),
      f('countryOfBirth', 'Country of birth', '2.1'),
      f('phone', 'Personal mobile number', '2.2'),
      f('personalEmail', 'Personal email address', '2.2'),
      f('workMobile', 'Work mobile number', '2.2'),
      f('email', 'Email used for work', '2.2'),
      f('currentAddress', 'Current residential address', '2.3'),
      f('homeAddress', 'Permanent / home address', '2.3'),
      f('countryOfResidence', 'Country of residence', '2.3'),
      f('residenceStatus', 'Residence status', '2.3'),
    ],
  },
  {
    slug: 'family-emergency-guarantor',
    number: 3,
    title: 'Family, emergency & guarantor',
    workbookFieldCount: 17,
    sections: [
      { code: '3.1', title: 'Family & dependants', owners: ['EMPLOYEE'] },
      {
        code: '3.2',
        title: 'Next of kin & emergency',
        owners: ['EMPLOYEE', 'HR'],
      },
      { code: '3.3', title: 'Guarantor', owners: ['EMPLOYEE', 'HR'] },
    ],
    fields: [
      f('maritalStatus', 'Marital status', '3.1'),
      { ...f('spouseName', 'Spouse name', '3.1'), appliesWhen: { field: 'maritalStatus', in: ['MARRIED'] } },
      f('dependants', 'Number of dependants', '3.1'),
      f('nextOfKinName', 'Next of kin name', '3.2'),
      f('nextOfKinRelationship', 'Next of kin relationship', '3.2'),
      f('nextOfKinPhone', 'Next of kin number', '3.2'),
      f('emergencyContactName', 'Emergency contact name', '3.2'),
      f(
        'emergencyContactRelationship',
        'Emergency contact relationship',
        '3.2',
      ),
      f('emergencyContactPhone', 'Emergency contact number', '3.2'),
      f('guarantorRequired', 'Guarantor required', '3.3'),
      ...GUARANTOR_DETAILS,
      { ...f('guarantorHrContacted', 'Guarantor contacted by HR', '3.3'), appliesWhen: NEEDS_GUARANTOR, hrOnly: true },
      { ...f('guarantorContactDate', 'Guarantor contact date', '3.3'), appliesWhen: CONTACTED, hrOnly: true },
      { ...f('guarantorVerification', 'Guarantor verification result', '3.3'), appliesWhen: CONTACTED, hrOnly: true },
    ],
  },
  {
    slug: 'employment-organisation-job',
    number: 4,
    title: 'Employment, organisation & job control',
    workbookFieldCount: 20,
    sections: [
      { code: '4.1', title: 'Employment & contract', owners: ['HR'] },
      { code: '4.2', title: 'Organisation & reporting', owners: ['HR', 'HOD'] },
      {
        code: '4.3',
        title: 'Role, level, grade & job description',
        owners: ['HR', 'HOD'],
      },
    ],
    fields: [
      f('employmentType', 'Contract category', '4.1'),
      f('plantBranch', 'Work location', '4.2'),
      f('department', 'Department', '4.2'),
      f('hodName', 'HOD / functional head', '4.2'),
      f('section', 'Section / team', '4.2'),
      f('reportingLine', 'Reporting manager', '4.2'),
      f('jobTitle', 'Current position', '4.3'),
      f('level', 'Management level', '4.3'),
      f('grade', 'Job grade', '4.3'),
      f('jobDescription', 'Job description', '4.3'),
      f('shift', 'Standard working pattern', '4.3'),
    ],
  },
  {
    slug: 'identity-statutory-licences',
    number: 5,
    title: 'Identity, statutory, passport & licences',
    workbookFieldCount: 32,
    sections: [
      {
        code: '5.1',
        title: 'Identity & statutory',
        owners: ['EMPLOYEE', 'HR'],
      },
      {
        code: '5.2',
        title: 'Passport & work permit',
        owners: ['EMPLOYEE', 'HR'],
      },
      {
        code: '5.3',
        title: 'Police clearance & licences',
        owners: ['EMPLOYEE', 'HR'],
      },
    ],
    fields: [f('nationalId', 'National ID number', '5.1')],
  },
  {
    slug: 'education-skills',
    number: 6,
    title: 'Education, skills & capability',
    workbookFieldCount: 14,
    sections: [
      {
        code: '6.1',
        title: 'Education & professional qualification',
        owners: ['EMPLOYEE', 'HR'],
      },
      {
        code: '6.2',
        title: 'Skills & assessment',
        owners: ['EMPLOYEE', 'MANAGER'],
      },
    ],
    fields: [f('skillLevel', 'Current skill level', '6.2')],
  },
  {
    slug: 'training-development',
    number: 8,
    title: 'Training, development & succession',
    workbookFieldCount: 14,
    sections: [
      { code: '8.1', title: 'Training', owners: ['MANAGER', 'HR'] },
      {
        code: '8.2',
        title: 'Development & succession',
        owners: ['EMPLOYEE', 'MANAGER', 'HR'],
      },
    ],
    fields: [f('trainingNeeded', 'Current training need', '8.1')],
  },
];

export const catalogueModule = (slug: string) =>
  LIFECYCLE_CATALOGUE.find((module) => module.slug === slug);

/** Who fills a field: its section's action owners. */
export function fieldOwners(
  module: CatalogueModule,
  field: CatalogueField,
): Owner[] {
  return (
    module.sections.find((section) => section.code === field.section)
      ?.owners ?? ['HR']
  );
}
