import { ForbiddenException } from '@nestjs/common';
import { Role } from 'src/common/enum/role.enum';
import { LIFECYCLE_CATALOGUE } from './lifecycle-catalogue';
import {
  lifecycleCompletion,
  isFieldFilled,
  COMPLETION_GROUPS,
} from './lifecycle-completion';
import { recordOrigin } from './lifecycle-origin';
import {
  EmsLifecycleService,
  importedShare,
  suppliedDetails,
} from './lifecycle.service';

const complete = {
  firstName: 'Amina',
  lastName: 'Kamau',
  employeeCode: 'E1',
  whatsappNumber: '254700201101',
  // The company registers people by WhatsApp, so the WhatsApp number is required and the email isn't.
  organization: { communicationChannel: 'WHATSAPP' },
  phone: '254700201101',
  email: 'amina@example.com',
  gender: 'FEMALE',
  nationality: 'Kenyan',
  departmentId: 'd1',
  department: { name: 'Injection Moulding' },
  hodName: 'Peter Mwangi',
  hodDesignation: 'Production Manager',
  workStation: 'Line A',
  subSection: 'Moulds',
  jobTitle: 'Supervisor',
  level: 'L5',
  beesAccessLevel: 'Supervisor',
  shift: 'Shift A',
  reportingManagerId: 'm1',
  reportingManager: { firstName: 'Peter', lastName: 'Mwangi' },
  employmentStatus: 'ACTIVE',
  employmentType: 'PERMANENT',
  plantBranch: 'Nairobi',
  dateJoined: new Date('2022-02-01'),
  dateOfBirth: new Date('1992-05-14'),
  homeAddress: 'Thika Road',
  emergencyContactName: 'Joseph',
  emergencyContactRelationship: 'Spouse',
  emergencyContactPhone: '254722410110',
  section: 'Injection',
  grade: 'G5',
  jobDescription: 'Runs line A',
  nationalId: '28900111',
  skillLevel: 'ADVANCED',
  trainingNeeded: false,
  // Module 2's own details, as the database returns them.
  emsPersonalDetails: {
    preferredName: null,
    countryOfBirth: 'Kenya',
    personalEmail: 'N/A',
    workMobile: '254711000222',
    currentAddress: 'Kasarani, Nairobi',
    countryOfResidence: 'Kenya',
    residenceStatus: 'CITIZEN',
  },
  // Module 3: married with a guarantor HR has called, so every conditional detail applies; 0 dependants is an answer.
  emsFamilyDetails: {
    maritalStatus: 'MARRIED',
    spouseName: 'Peter Kamau',
    dependants: 0,
    nextOfKinName: 'Mary Wanjiru',
    nextOfKinRelationship: 'Mother',
    nextOfKinPhone: '254722000111',
    guarantorRequired: true,
    guarantorName: 'John Mwangi',
    guarantorRelationship: 'Uncle',
    guarantorPhone: '254733000222',
    guarantorAddress: 'Nyeri',
    guarantorHrContacted: true,
    guarantorContactDate: new Date('2026-11-20'),
    guarantorVerification: 'CONFIRMED',
  },
};

describe('life-cycle completion', () => {
  it('scores a complete record at 100% with no required gaps', () => {
    const result = lifecycleCompletion(complete);
    expect(result.overall).toBe(100);
    expect(result.requiredMissing).toEqual([]);
    expect(result.modules.every((module) => module.percent === 100)).toBe(true);
  });

  it('reports onboarding required details apart from the score, with who fills them', () => {
    const result = lifecycleCompletion({
      ...complete,
      whatsappNumber: null,
      departmentId: null,
    });
    expect(result.requiredMissing.map((gap) => gap.label)).toEqual([
      'WhatsApp number',
      'Department',
    ]);
    expect(
      result.requiredMissing.every((gap) => gap.owners.includes('HR')),
    ).toBe(true);
    expect(result.overall).toBeGreaterThan(90);
  });

  it("requires only the contact of the company's channel, as registration does", () => {
    const missing = (communicationChannel: 'WHATSAPP' | 'EMAIL' | null) =>
      lifecycleCompletion({
        ...complete,
        organization: { communicationChannel },
        whatsappNumber: null,
        email: null,
      }).requiredMissing.map((gap) => gap.label);
    expect(missing('WHATSAPP')).toEqual(['WhatsApp number']);
    expect(missing('EMAIL')).toEqual(['Email']);
    // No channel chosen yet: neither contact holds anyone back.
    expect(missing(null)).toEqual([]);
    // A WhatsApp company does not list a missing email as required.
    expect(
      lifecycleCompletion({ ...complete, email: null }).requiredMissing,
    ).toEqual([]);
  });

  it('counts a detail listed under two modules once in the overall score', () => {
    const fields = new Set(Object.values(COMPLETION_GROUPS).flat());
    const withoutGender = lifecycleCompletion({ ...complete, gender: null });
    expect(withoutGender.total).toBe(fields.size);
    expect(withoutGender.filled).toBe(fields.size - 1);
    expect(withoutGender.groups.onboarding).toBeLessThan(100);
    expect(withoutGender.groups['personal-contact-address']).toBeLessThan(100);
  });

  it('only counts modules that hold details in BEES (not Attendance & leave or unbuilt ones)', () => {
    const counted = lifecycleCompletion(complete).modules.map(
      (module) => module.slug,
    );
    expect(counted).toEqual(
      LIFECYCLE_CATALOGUE.filter((module) => module.fields.length).map(
        (module) => module.slug,
      ),
    );
    expect(counted).not.toContain('attendance-leave');
    expect(counted).not.toContain('exit-separation');
  });

  it('accepts a Board or reporting body as a reporting line, and ignores blank text', () => {
    expect(isFieldFilled('reportingLine', { reportsToBoard: true })).toBe(true);
    expect(isFieldFilled('reportingLine', { reportingBody: 'OWNER' })).toBe(
      true,
    );
    expect(isFieldFilled('reportingLine', { reportingBody: 'Somebody' })).toBe(
      false,
    );
    expect(isFieldFilled('jobTitle', { jobTitle: '   ' })).toBe(false);
    expect(isFieldFilled('trainingNeeded', { trainingNeeded: false })).toBe(
      true,
    );
  });

  it('names the lowest module, earliest in the life cycle on ties', () => {
    expect(lifecycleCompletion({}).lowestGroup).toBe('onboarding');
    expect(
      lifecycleCompletion({ ...complete, nationalId: null }).lowestGroup,
    ).toBe('identity-statutory-licences');
  });
});

const imported = {
  plantBranchCode: 'Nairobi',
  employeeCode: 'E1',
  firstName: 'Amina',
  lastName: 'Kamau',
  whatsappNumber: '+254 700 201 101',
  mobileNumber: '0700201101',
  workEmail: 'AMINA@example.com',
  gender: 'female',
  nationality: 'Kenyan',
  currentDepartment: 'Injection moulding',
  hodName: 'Peter  Mwangi',
  hodDesignation: 'Production Manager',
  workArea: 'Line A',
  subSection: 'N/A',
  jobDesignation: 'Operator',
  beesAccessLevel: 'Supervisor',
  shift: 'Shift A',
  reportingToName: 'Peter Mwangi',
  reportingToEmployeeId: 'm1',
  employmentStatus: 'Active',
  employmentType: 'Permanent',
};

describe('record origin', () => {
  it("shows today's values, and the import's value only for a changed detail", () => {
    const byField = Object.fromEntries(
      recordOrigin(imported as never, complete as never).map((d) => [
        d.field,
        d,
      ]),
    );
    expect(byField.jobTitle).toMatchObject({
      origin: 'CHANGED',
      value: 'Supervisor',
      wasValue: 'Operator',
    });
    expect(byField.department).toMatchObject({
      origin: 'FROM_SETUP',
      value: 'Injection Moulding',
    });
    expect(byField.department.wasValue).toBeUndefined();
    expect(byField.reportingLine.value).toBe('Peter Mwangi');
    expect(byField.whatsappNumber.value).toBe('+254700201101');
    expect(byField.employmentType.value).toBe('Permanent');
    expect(
      recordOrigin(
        imported as never,
        { ...complete, shift: null } as never,
      ).find((d) => d.field === 'shift')!.value,
    ).toBeNull();
    const board = recordOrigin(
      {
        ...imported,
        reportingToEmployeeId: null,
        reportingToName: null,
        reportingToBoard: true,
      } as never,
      { ...complete, reportingManagerId: 'm1' } as never,
    ).find((d) => d.field === 'reportingLine')!;
    expect(board).toMatchObject({
      origin: 'CHANGED',
      wasValue: 'Board',
      value: 'Peter Mwangi',
    });
  });

  const origin = (rec: object | null, emp: object) =>
    Object.fromEntries(
      recordOrigin(rec as never, emp as never).map((detail) => [
        detail.field,
        detail.origin,
      ]),
    );

  it('keeps imported details as from setup despite case, spacing and phone formatting', () => {
    const result = origin(imported, complete);
    for (const field of [
      'employeeCode',
      'fullName',
      'whatsappNumber',
      'phone',
      'email',
      'gender',
      'department',
      'hodName',
      'reportingLine',
      'employmentStatus',
      'employmentType',
    ])
      expect([field, result[field]]).toEqual([field, 'FROM_SETUP']);
  });

  it('marks a clearly different value as changed since setup', () => {
    expect(origin(imported, complete).jobTitle).toBe('CHANGED');
    expect(
      origin({ ...imported, reportingToEmployeeId: 'someone-else' }, complete)
        .reportingLine,
    ).toBe('CHANGED');
  });

  it('treats N/A and details outside the import template as added later', () => {
    const result = origin(imported, complete);
    expect(result.subSection).toBe('ADDED');
    expect(result.level).toBe('ADDED');
  });

  it('shows empty details as missing and a record without an import as added', () => {
    expect(origin(imported, { ...complete, shift: null }).shift).toBe(
      'MISSING',
    );
    expect(
      Object.values(origin(null, complete)).every((value) => value === 'ADDED'),
    ).toBe(true);
  });

  it('measures how much an import supplied, never counting level against it', () => {
    expect(suppliedDetails(imported)).toBe(18);
    expect(importedShare([imported])).toBe(95);
    expect(importedShare([])).toBe(0);
  });
});

function service(overrides: Record<string, any> = {}) {
  const db: any = {
    employee: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    emsOnboardingRecord: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    emsOnboardingBatch: { findMany: jest.fn().mockResolvedValue([]) },
    department: { findMany: jest.fn().mockResolvedValue([]) },
    user: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'u-import', name: 'Jane HR' },
        { id: 'u-reg', name: 'Sam Admin' },
      ]),
    },
    ...overrides,
  };
  return { db, lifecycle: new EmsLifecycleService(db) };
}

const source = {
  ...imported,
  id: 'rec1',
  rowNumber: 7,
  registeredAt: new Date('2026-11-12'),
  registeredById: 'u-reg',
  batch: {
    id: 'b1',
    label: 'Plastics main',
    sourceFileName: 'staff.csv',
    createdAt: new Date('2026-11-10'),
    uploadedById: 'u-import',
  },
};

describe('life-cycle service', () => {
  it('gives staff their setup date only, never the import or who handled it', async () => {
    const { db, lifecycle } = service();
    db.employee.findFirst.mockResolvedValue({
      id: 'me',
      ...complete,
      createdAt: new Date('2026-11-12'),
    });
    db.emsOnboardingRecord.findFirst.mockResolvedValue(source);
    const result = await lifecycle.mine('user', 'org');
    expect(result.setup).toEqual({
      setUpOn: source.registeredAt,
      fromImport: true,
    });
    expect(JSON.stringify(result)).not.toMatch(
      /Plastics main|staff\.csv|Jane HR|Sam Admin/,
    );
    expect(db.user.findMany).not.toHaveBeenCalled();
  });

  it('lists the manager, teammates and direct reports, current staff only, work email only', async () => {
    const { db, lifecycle } = service();
    db.employee.findFirst.mockResolvedValue({
      id: 'me',
      ...complete,
      reportingManagerId: 'm1',
      createdAt: new Date(),
    });
    db.employee.findMany.mockResolvedValue([
      {
        id: 'm1',
        firstName: 'Peter',
        lastName: 'Mwangi',
        jobTitle: 'Manager',
        avatarUrl: null,
        email: 'p@x.com',
        reportingManagerId: null,
        department: { name: 'IM' },
      },
      {
        id: 't1',
        firstName: 'Ann',
        lastName: 'Wanjiru',
        jobTitle: 'Operator',
        avatarUrl: null,
        email: null,
        reportingManagerId: 'm1',
        department: null,
      },
      {
        id: 'r1',
        firstName: 'Bob',
        lastName: 'Otieno',
        jobTitle: 'Helper',
        avatarUrl: null,
        email: null,
        reportingManagerId: 'me',
        department: null,
      },
    ]);
    const { team } = await lifecycle.mine('user', 'org');
    expect(team.map((p) => [p.id, p.relation])).toEqual([
      ['m1', 'MANAGER'],
      ['t1', 'TEAMMATE'],
      ['r1', 'REPORT'],
    ]);
    const where = db.employee.findMany.mock.calls[0][0].where;
    expect(where.employmentStatus).toEqual({ in: ['ACTIVE', 'PROBATION'] });
    expect(
      Object.keys(db.employee.findMany.mock.calls[0][0].select),
    ).not.toEqual(expect.arrayContaining(['phone', 'whatsappNumber']));
  });

  it('gives HR who imported and who registered a person', async () => {
    const { db, lifecycle } = service();
    db.employee.findFirst.mockResolvedValue({
      id: 'e1',
      ...complete,
      createdAt: new Date(),
    });
    db.emsOnboardingRecord.findFirst.mockResolvedValue(source);
    const { setup } = await lifecycle.forEmployee('e1', 'org');
    expect(setup.import).toMatchObject({
      label: 'Plastics main',
      rowNumber: 7,
      importedBy: { id: 'u-import', name: 'Jane HR' },
      registeredBy: { id: 'u-reg', name: 'Sam Admin' },
    });
    expect(db.user.findMany.mock.calls[0][0].where.organizations).toEqual({
      some: { organizationId: 'org' },
    });
  });

  it("limits a HOD's overview to their department, without HR's onboarding picture", async () => {
    const { db, lifecycle } = service();
    db.employee.findFirst.mockResolvedValue({ departmentId: 'd1' });
    db.employee.findMany.mockResolvedValue([
      { id: 'e1', ...complete },
      { id: 'e2', ...complete, departmentId: 'd1', whatsappNumber: null },
    ]);
    const result = await lifecycle.overview('org', 'user', Role.HOD);
    expect(db.employee.findMany.mock.calls[0][0].where).toMatchObject({
      organizationId: 'org',
      departmentId: 'd1',
    });
    expect(result.scope).toBe('department');
    expect(result.onboarding).toBeNull();
    expect(result.completion).toMatchObject({ people: 2, requiredComplete: 1 });
    expect(result.completion.requiredMissingByDetail).toEqual([
      { field: 'whatsappNumber', label: 'WhatsApp number', people: 1 },
    ]);
    expect(result.completion.everyone).toHaveLength(2);
    expect(result.completion.everyone[0]).toMatchObject({
      id: 'e2',
      departmentId: 'd1',
      requiredMissing: ['WhatsApp number'],
    });
  });

  it("reads each record's company channel: an email company isn't held back by a missing WhatsApp number", async () => {
    const { db, lifecycle } = service();
    db.employee.findFirst.mockResolvedValue({ departmentId: 'd1' });
    db.employee.findMany.mockResolvedValue([
      {
        id: 'e2',
        ...complete,
        organization: { communicationChannel: 'EMAIL' },
        departmentId: 'd1',
        whatsappNumber: null,
      },
    ]);
    const result = await lifecycle.overview('org', 'user', Role.HOD);
    expect(db.employee.findMany.mock.calls[0][0].select.organization).toEqual({
      select: { communicationChannel: true },
    });
    expect(result.completion).toMatchObject({ people: 1, requiredComplete: 1 });
    expect(result.completion.requiredMissingByDetail).toEqual([]);
  });

  it('refuses the overview to regular staff', async () => {
    const { lifecycle } = service();
    await expect(
      lifecycle.overview('org', 'user', Role.EMPLOYEE),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('gives HR registered this month, logins, changes since import and departments without a HOD', async () => {
    const { db, lifecycle } = service();
    const people = [
      { id: 'e1', ...complete, userId: 'u1' },
      { id: 'e2', ...complete, userId: null },
      { id: 'e3', ...complete, userId: null },
    ];
    db.employee.findMany.mockResolvedValue(people);
    db.emsOnboardingRecord.findMany.mockResolvedValue([
      { ...source, employeeId: 'e1', registeredAt: new Date() },
      {
        ...source,
        employeeId: 'e2',
        jobDesignation: 'Supervisor',
        registeredAt: new Date('2020-01-01'),
      },
    ]);
    db.emsOnboardingBatch.findMany.mockResolvedValue([
      {
        id: 'b1',
        label: 'Plastics main',
        sourceFileName: 'staff.csv',
        status: 'REGISTERED',
        createdAt: new Date(),
        uploadedById: 'u-import',
        records: [
          { ...imported, status: 'REGISTERED' },
          { ...imported, status: 'EXCLUDED' },
        ],
      },
    ]);
    db.department.findMany.mockResolvedValue([
      {
        id: 'd1',
        name: 'Injection Moulding',
        hodAssignments: [{ employeeId: 'e1' }],
      },
      { id: 'd2', name: 'Stores', hodAssignments: [{ employeeId: null }] },
    ]);
    const { onboarding, scope } = await lifecycle.overview(
      'org',
      'user',
      Role.HR,
    );
    expect(scope).toBe('company');
    expect(onboarding).toMatchObject({
      registeredThisMonth: 1,
      withoutLogin: 2,
      notFromImport: 1,
      changedSinceRegistration: 1,
      departmentsWithoutHod: [{ id: 'd2', name: 'Stores' }],
    });
    expect(onboarding!.imports[0]).toMatchObject({
      records: 1,
      registered: 1,
      importedBy: 'Jane HR',
      supplied: 95,
    });
  });
});
