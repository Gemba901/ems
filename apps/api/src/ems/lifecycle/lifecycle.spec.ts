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
  avatarUrl: '/sample-profile-photo.jpg',
  identityStatutory: {
    nationalIdExpiryDate: new Date('2028-05-01'),
    taxPinNumber: 'test-tax',
    socialSecurityNumber: 'test-social',
    healthInsuranceNumber: 'test-health',
    passportRequired: true,
    passportNumber: 'test-passport',
    passportIssuingCountry: 'Kenya',
    passportExpiryDate: new Date('2031-02-03'),
    workPermitRequired: true,
    workPermitNumber: 'test-permit',
    workPermitExpiryDate: new Date('2028-05-01'),
    policeClearanceSubmitted: true,
    policeClearanceCertificateNumber: 'test-clearance',
    policeClearanceIssueDate: new Date('2026-05-01'),
    policeClearanceNextDueDate: new Date('2028-05-01'),
    drivingLicenceRequired: true,
    drivingLicenceNumber: 'test-driving',
    drivingLicenceClass: 'B',
    drivingLicenceExpiryDate: new Date('2029-05-01'),
    occupationalLicenceRequired: true,
    occupationalLicence: 'Forklift operator',
    occupationalLicenceExpiryDate: new Date('2028-05-01'),
  },
  skillLevel: 'ADVANCED',
  trainingNeeded: false,
};

describe('life-cycle completion', () => {
  it('counts imported identity details before an employee has a statutory row', () => {
    const module = lifecycleCompletion({ nationalId: 'test-id' }).modules.find(
      (item) => item.number === 5,
    );
    expect(module).toMatchObject({ filled: 1, total: 11, inBees: 24 });
    expect(module?.gaps.map((gap) => gap.field)).toContain('taxPinNumber');
  });

  it.each([
    { required: null, total: 19, gaps: ['passportRequired', 'occupationalLicenceRequired'] },
    { required: false, total: 19, gaps: [] },
    { required: true, total: 24, gaps: ['passportNumber', 'passportIssuingCountry', 'passportExpiryDate',
      'occupationalLicence', 'occupationalLicenceExpiryDate'] },
  ])('counts only applicable passport and occupational licence details when required is $required', ({ required, total, gaps }) => {
    const result = lifecycleCompletion({
      ...complete,
      identityStatutory: {
        ...complete.identityStatutory,
        passportRequired: required, passportNumber: '  ', passportIssuingCountry: null, passportExpiryDate: null,
        occupationalLicenceRequired: required, occupationalLicence: null, occupationalLicenceExpiryDate: null,
      },
    });
    const identity = result.modules.find((item) => item.number === 5)!;
    expect(identity.gaps.map((gap) => gap.field)).toEqual(gaps);
    expect(identity).toMatchObject({ total, filled: total - gaps.length, inBees: 24 });
    expect(result.total - result.filled).toBe(gaps.length);
  });

  it('keeps scoring existing document details until HR marks them not applicable', () => {
    const legacy = {
      ...complete.identityStatutory,
      passportRequired: null,
      occupationalLicenceRequired: null,
    };
    const score = (identityStatutory: Record<string, unknown>) =>
      lifecycleCompletion({ ...complete, identityStatutory }).modules.find((item) => item.number === 5)!;
    expect(score(legacy)).toMatchObject({ total: 22, filled: 22, gaps: [] });
    const partial = { ...legacy, passportNumber: null, occupationalLicenceExpiryDate: null };
    expect(score(partial).gaps.map((gap) => gap.field)).toEqual(['passportNumber', 'occupationalLicenceExpiryDate']);
    expect(score({ ...partial, passportRequired: false, occupationalLicenceRequired: false }))
      .toMatchObject({ total: 19, filled: 19, gaps: [] });
  });

  it.each([
    { required: null, total: 22, gaps: ['workPermitRequired'] },
    { required: false, total: 22, gaps: [] },
    { required: true, total: 24, gaps: ['workPermitNumber', 'workPermitExpiryDate'] },
  ])('uses only applicable permit details when required is $required', ({ required, total, gaps }) => {
    const result = lifecycleCompletion({
      ...complete,
      identityStatutory: {
        ...complete.identityStatutory,
        workPermitRequired: required,
        workPermitNumber: null,
        workPermitExpiryDate: null,
      },
    });
    const identity = result.modules.find((item) => item.number === 5)!;
    expect(identity.gaps.map((gap) => gap.field)).toEqual(gaps);
    expect(identity).toMatchObject({ total, filled: total - gaps.length, inBees: 24 });
    const allFields = new Set(Object.values(COMPLETION_GROUPS).flat()).size;
    expect(result.total).toBe(required ? allFields : allFields - 2);
    expect(result.filled).toBe(result.total - gaps.length);
  });

  it.each([
    { submitted: null, driving: null, certificate: null, total: 16,
      gaps: ['policeClearanceSubmitted', 'drivingLicenceRequired'] },
    { submitted: false, driving: false, certificate: null, total: 16, gaps: [] },
    { submitted: true, driving: true, certificate: 'Forklift operator', total: 24,
      gaps: ['policeClearanceCertificateNumber', 'policeClearanceIssueDate', 'policeClearanceNextDueDate',
        'drivingLicenceNumber', 'drivingLicenceClass', 'drivingLicenceExpiryDate', 'occupationalLicenceExpiryDate'] },
  ])('counts applicable clearance and licence details for $submitted/$driving/$certificate', ({ submitted, driving, certificate, total, gaps }) => {
    const result = lifecycleCompletion({
      ...complete,
      identityStatutory: {
        ...complete.identityStatutory,
        policeClearanceSubmitted: submitted, policeClearanceCertificateNumber: null,
        policeClearanceIssueDate: null, policeClearanceNextDueDate: null,
        drivingLicenceRequired: driving, drivingLicenceNumber: null, drivingLicenceClass: null, drivingLicenceExpiryDate: null,
        occupationalLicenceRequired: certificate !== null, occupationalLicence: certificate, occupationalLicenceExpiryDate: null,
      },
    });
    const identity = result.modules.find(module => module.number === 5)!;
    expect(identity.gaps.map(gap => gap.field)).toEqual(gaps);
    expect(identity).toMatchObject({ total, filled: total - gaps.length, inBees: 24 });
    expect(result.total - result.filled).toBe(gaps.length);
  });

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
    const { setup } = await lifecycle.forEmployee('e1', 'org', 'hr', Role.HR);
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

  it('limits private identity gaps and exact counts to HR or the record owner', async () => {
    const { db, lifecycle } = service();
    db.employee.findFirst.mockResolvedValue({
      ...complete, id: 'e1', userId: 'owner', createdAt: new Date(),
      identityStatutory: { ...complete.identityStatutory, workPermitExpiryDate: null, drivingLicenceNumber: null },
    });
    const read = async (viewer: string, role: Role) =>
      (await lifecycle.forEmployee('e1', 'org', viewer, role)).completion;
    const hr = await read('hr', Role.HR);
    expect(hr.modules.find(module => module.number === 5)?.gaps.map(gap => gap.field)).toEqual(['workPermitExpiryDate', 'drivingLicenceNumber']);
    expect(await read('owner', Role.ADMIN)).toEqual(hr);
    for (const role of [Role.ADMIN, Role.SUPER_ADMIN]) {
      const admin = await read('other', role);
      expect(admin).toMatchObject({ filled: null, total: null, overall: hr.overall, groups: hr.groups });
      expect(admin.modules.find(module => module.number === 5)).toMatchObject({
        filled: null, total: null, gaps: [], percent: hr.groups['identity-statutory-licences'],
      });
      expect(admin.modules.filter(module => module.number !== 5)).toEqual(hr.modules.filter(module => module.number !== 5));
    }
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
