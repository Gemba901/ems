import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Role } from 'src/common/enum/role.enum';
import { lifecycleCompletion } from './lifecycle-completion';
import { catalogueModule } from './lifecycle-catalogue';
import {
  cleanFieldValue,
  displayValue,
  logValue,
  everydayName,
  recordModule,
  type ModuleField,
} from './record-modules';
import { EmsRecordModulesService, editValue } from './record-modules.service';
import { EmsOrgChartService } from '../org-chart/org-chart.service';

const personal = recordModule('personal-contact-address')!;
const field = (key: string) => personal.fields.find((f) => f.key === key)! as ModuleField;

const amina = {
  id: 'e1',
  userId: 'u-amina',
  firstName: 'Amina',
  middleName: null,
  lastName: 'Kamau',
  employeeCode: 'E1',
  jobTitle: 'Supervisor',
  avatarUrl: null,
  departmentId: 'd1',
  department: { id: 'd1', name: 'Moulding' },
  phone: '254712345678',
  email: 'amina@work.example',
  gender: 'FEMALE',
  nationality: 'Kenyan',
  dateOfBirth: new Date('1992-05-14T00:00:00.000Z'),
  homeAddress: 'Nyeri',
  emsPersonalDetails: {
    preferredName: 'Mina',
    countryOfBirth: 'Kenya',
    personalEmail: null,
    workMobile: null,
    currentAddress: 'Kasarani, Nairobi',
    countryOfResidence: 'Kenya',
    residenceStatus: 'CITIZEN',
  },
};

describe('Module 2 details: checking what HR types', () => {
  it('reads a local number in the country of the person\'s own phone, and stores digits only', () => {
    // A: "0722 000 111" for someone with a Kenyan phone → Kenyan number.
    expect(cleanFieldValue(field('workMobile'), '0722 000 111', '254712345678')).toBe('254722000111');
    // B: "+44 7911 123456" → kept as a UK number, whatever their own phone is.
    expect(cleanFieldValue(field('workMobile'), '+44 7911 123456', '254712345678')).toBe('447911123456');
    // C: no country code and nothing to go by → asked for the code.
    expect(() => cleanFieldValue(field('workMobile'), '0722 000 111', null)).toThrow(/country code/);
  });

  it('accepts N/A where "none" is a real answer, and empty as clearing the detail', () => {
    expect(cleanFieldValue(field('personalEmail'), 'n/a')).toBe('N/A');
    expect(cleanFieldValue(field('workMobile'), ' N/A ')).toBe('N/A');
    expect(cleanFieldValue(field('personalEmail'), '   ')).toBeNull();
    // Country of birth has no "none": N/A is just text there.
    expect(cleanFieldValue(field('countryOfBirth'), 'N/A')).toBe('N/A');
  });

  it('refuses bad emails, impossible dates, unknown choices and long text, naming the detail', () => {
    expect(() => cleanFieldValue(field('personalEmail'), 'amina@')).toThrow('Personal email address: enter a valid email address.');
    expect(() => cleanFieldValue(field('dateOfBirth'), '1992-02-30')).toThrow(/does not exist/);
    expect(() => cleanFieldValue(field('dateOfBirth'), '14/05/1992')).toThrow(/1990-04-21/);
    expect(() => cleanFieldValue(field('residenceStatus'), 'Tourist')).toThrow(/choose one/);
    expect(() => cleanFieldValue(field('preferredName'), 'x'.repeat(81))).toThrow(/80 characters/);
  });

  it('tidies values: email lower case, choices by code or label, dates as calendar days', () => {
    expect(cleanFieldValue(field('personalEmail'), ' Amina@Mail.Example ')).toBe('amina@mail.example');
    expect(cleanFieldValue(field('residenceStatus'), 'work permit holder')).toBe('WORK_PERMIT');
    expect(cleanFieldValue(field('gender'), 'FEMALE')).toBe('FEMALE');
    expect((cleanFieldValue(field('dateOfBirth'), '1992-05-14') as Date).toISOString()).toBe('1992-05-14T00:00:00.000Z');
    expect(cleanFieldValue(field('currentAddress'), '  Kasarani,   Nairobi ')).toBe('Kasarani, Nairobi');
  });

  it('shows values as people read them, and as HR edits them', () => {
    expect(displayValue(field('phone'), '254712345678')).toBe('+254 712 345678');
    expect(displayValue(field('residenceStatus'), 'WORK_PERMIT')).toBe('Work permit holder');
    expect(editValue(field('residenceStatus'), 'WORK_PERMIT')).toBe('WORK_PERMIT');
    expect(editValue(field('dateOfBirth'), new Date('1992-05-14T00:00:00.000Z'))).toBe('1992-05-14');
  });
});

describe('the four kinds of empty', () => {
  it('"none" answers read in words and edit as the tick box', () => {
    expect(displayValue(field('workMobile'), 'N/A')).toBe('No work mobile');
    expect(displayValue(field('personalEmail'), 'N/A')).toBe('None besides the email used for work');
    expect(editValue(field('workMobile'), 'N/A')).toBe('N/A');
    expect(logValue(field('workMobile'), 'N/A')).toBe('No work mobile');
  });

  it('every detail has a kind, and the score counts exactly the required and "none" ones', () => {
    const counted = new Set(catalogueModule('personal-contact-address')!.fields.map((f) => f.field as string));
    // First and last name count together as one ("First and last name").
    const asCounted = (key: string) => (key === 'firstName' || key === 'lastName' ? 'fullName' : key);
    for (const f of personal.fields) {
      expect(['required', 'none', 'optional']).toContain(f.kind);
      expect(counted.has(asCounted(f.key))).toBe(f.kind !== 'optional');
      if (f.kind === 'none') expect(f.noneLabel).toBeTruthy();
    }
  });

  it('calls the existing email "Email used for work", company-issued or personal', () => {
    expect(field('email')).toMatchObject({ label: 'Email used for work', hint: expect.stringMatching(/Company-issued or personal/) });
  });
});

describe('preferred name', () => {
  it('is how BEES addresses someone day to day; the legal name otherwise', () => {
    expect(everydayName({ firstName: 'Amina', middleName: 'Wairimu', lastName: 'Kamau', preferredName: 'Mina' })).toBe('Mina Kamau');
    expect(everydayName({ firstName: 'Amina', middleName: 'Wairimu', lastName: 'Kamau', preferredName: null })).toBe('Amina Wairimu Kamau');
    expect(everydayName({ firstName: 'Amina', middleName: 'N/A', lastName: 'Kamau', preferredName: ' ' })).toBe('Amina Kamau');
  });

  it('shows on the org chart, with the legal name kept for search', async () => {
    const tx = {
      $executeRaw: jest.fn(),
      employee: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'a', employeeCode: 'E1', firstName: 'Amina', middleName: null, lastName: 'Kamau', jobTitle: null, departmentId: null,
            plantBranch: null, reportingManagerId: null, reportsToBoard: false, reportingBody: null, employmentStatus: 'ACTIVE',
            avatarUrl: null, emsPersonalDetails: { preferredName: 'Mina' } },
          { id: 'b', employeeCode: 'E2', firstName: 'Bob', middleName: null, lastName: 'Otieno', jobTitle: null, departmentId: null,
            plantBranch: null, reportingManagerId: null, reportsToBoard: false, reportingBody: null, employmentStatus: 'ACTIVE',
            avatarUrl: null, emsPersonalDetails: null },
        ]),
        findFirst: jest.fn(),
      },
      department: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const db = { $transaction: jest.fn((fn) => fn(tx)) };
    const { people } = await new EmsOrgChartService(db as any).read('org');
    expect(people.map((p) => [p.name, p.legalName])).toEqual([
      ['Mina Kamau', 'Amina Kamau'],
      ['Bob Otieno', null],
    ]);
  });
});

describe('Module 2 completion', () => {
  const module = (record: Record<string, unknown>) =>
    lifecycleCompletion(record).modules.find((m) => m.slug === 'personal-contact-address')!;

  it('counts the new details from their own table; N/A counts as answered', () => {
    const before = module(amina);
    expect(before.gaps.map((g) => g.label)).toEqual(['Personal email address', 'Work mobile number']);
    const after = module({ ...amina, emsPersonalDetails: { ...amina.emsPersonalDetails, personalEmail: 'N/A', workMobile: 'N/A' } });
    expect(after.percent).toBe(100);
  });

  it("doesn't count preferred name or middle name (many people have neither)", () => {
    const result = module({ ...amina, middleName: null, emsPersonalDetails: { ...amina.emsPersonalDetails, preferredName: null, personalEmail: 'N/A', workMobile: 'N/A' } });
    expect(result.percent).toBe(100);
    expect(result.total).toBe(13);
  });
});

function service(person: Record<string, unknown> = amina) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: person.id }]),
    employee: { findFirst: jest.fn().mockResolvedValue(person), update: jest.fn() },
    emsPersonalDetails: { upsert: jest.fn() },
    emsRecordChange: { createMany: jest.fn() },
  };
  const db = {
    employee: { findFirst: jest.fn().mockResolvedValue(person), findMany: jest.fn() },
    emsRecordChange: { findMany: jest.fn().mockResolvedValue([]) },
    emsOnboardingRecord: { findFirst: jest.fn().mockResolvedValue(null) },
    user: { findFirst: jest.fn().mockResolvedValue({ name: 'Jane HR' }) },
    organization: { findFirst: jest.fn().mockResolvedValue({ timeZone: 'Africa/Nairobi' }) },
    $transaction: jest.fn((fn) => fn(tx)),
  };
  return { db, tx, modules: new EmsRecordModulesService(db as any) };
}

const hr = { organizationId: 'org', userId: 'u-hr', role: Role.HR };
const slug = 'personal-contact-address';

describe('Module 2 page: who sees what', () => {
  it('gives HR every section, editable where HR edits, with who changed each detail', async () => {
    const { db, modules } = service();
    db.emsRecordChange.findMany.mockResolvedValue([
      { field: 'currentAddress', source: 'HR_EDIT', changedByName: 'Jane HR', createdAt: new Date('2026-12-01') },
    ]);
    const view = await modules.forEmployee(slug, 'e1', hr);
    expect(view.access).toBe('manage');
    expect(view.person).toMatchObject({ name: 'Mina Kamau', legalName: 'Amina Kamau', employeeCode: 'E1' });
    const details = Object.fromEntries(view.sections.flatMap((s) => s.fields).map((f) => [f.key, f]));
    expect(details.currentAddress.origin).toMatchObject({ kind: 'CHANGE', by: 'Jane HR' });
    expect(details.preferredName.editable).toBe(true);
    // Login details and names change elsewhere.
    expect(details.phone).toMatchObject({ editable: false, display: '+254 712 345678' });
    expect(details.firstName.readOnlyReason).toMatch(/supporting document/);
    expect(view.sections.every((s) => s.canEdit)).toBe(true);
  });

  it('lets a person read their own module, without edit buttons or who changed it', async () => {
    const { db, modules } = service();
    db.emsRecordChange.findMany.mockResolvedValue([
      { field: 'currentAddress', source: 'HR_EDIT', changedByName: 'Jane HR', createdAt: new Date('2026-12-01') },
    ]);
    const view = await modules.mine(slug, { organizationId: 'org', userId: 'u-amina', role: Role.EMPLOYEE });
    expect(view.access).toBe('self');
    expect(view.person.employeeCode).toBeNull();
    expect(view.sections.some((s) => s.canEdit)).toBe(false);
    expect(view.sections.flatMap((s) => s.fields).some((f) => f.editable)).toBe(false);
    expect(JSON.stringify(view)).not.toContain('Jane HR');
  });

  it("refuses a HOD Module 2 (their view is emergency numbers, in Module 3), and anyone else's record to staff", async () => {
    const { modules } = service();
    await expect(modules.forEmployee(slug, 'e1', { organizationId: 'org', userId: 'u-hod', role: Role.HOD })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(modules.forEmployee(slug, 'e1', { organizationId: 'org', userId: 'u-other', role: Role.EMPLOYEE })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('marks untouched imported details "From import", and other filled ones as on record before', async () => {
    const { db, modules } = service();
    db.emsOnboardingRecord.findFirst.mockResolvedValue({
      firstName: 'Amina', lastName: 'Kamau', mobileNumber: '0712345678', workEmail: 'amina@work.example', gender: 'Female',
      nationality: 'Kenyan', registeredAt: new Date('2026-11-12'), batch: { id: 'b', label: 'x', sourceFileName: 'x', createdAt: new Date(), uploadedById: null },
    });
    const view = await modules.forEmployee(slug, 'e1', hr);
    const origin = Object.fromEntries(view.sections.flatMap((s) => s.fields).map((f) => [f.key, f.origin?.kind ?? null]));
    expect(origin).toMatchObject({ firstName: 'IMPORT', gender: 'IMPORT', email: 'IMPORT', homeAddress: 'EARLIER', personalEmail: null });
  });
});

describe('Module 2 page: HR saving a section', () => {
  const save = (values: Record<string, unknown>, expected: Record<string, unknown>, viewer = hr, code = '2.3') =>
    service().modules.updateSection(slug, 'e1', code, { values, expected }, viewer);

  it('saves only what changed, in the right table, and logs old → new with who', async () => {
    const { tx, modules } = service();
    const result = await modules.updateSection(slug, 'e1', '2.3', {
      values: { currentAddress: 'Ruiru', homeAddress: 'Nyeri', residenceStatus: 'Work permit holder' },
      expected: { currentAddress: 'Kasarani, Nairobi', homeAddress: 'Nyeri', residenceStatus: 'CITIZEN' },
    }, hr);
    expect(result.saved).toEqual(['currentAddress', 'residenceStatus']);
    expect(tx.employee.update).not.toHaveBeenCalled();
    expect(tx.emsPersonalDetails.upsert.mock.calls[0][0]).toMatchObject({
      where: { employeeId: 'e1' },
      update: { currentAddress: 'Ruiru', residenceStatus: 'WORK_PERMIT' },
      create: { organizationId: 'org', employeeId: 'e1' },
    });
    expect(tx.emsRecordChange.createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({ field: 'currentAddress', oldValue: 'Kasarani, Nairobi', newValue: 'Ruiru', source: 'HR_EDIT', changedByName: 'Jane HR', module: slug }),
      expect.objectContaining({ field: 'residenceStatus', oldValue: 'Citizen', newValue: 'Work permit holder' }),
    ]);
  });

  it('writes Employee columns for details BEES already had (date of birth, gender…)', async () => {
    const { tx, modules } = service();
    await modules.updateSection(slug, 'e1', '2.1', {
      values: { dateOfBirth: '1992-05-15', gender: 'FEMALE' },
      expected: { dateOfBirth: '1992-05-14', gender: 'FEMALE' },
    }, hr);
    expect(tx.employee.update.mock.calls[0][0].data).toEqual({ dateOfBirth: new Date('1992-05-15T00:00:00.000Z') });
    expect(tx.emsPersonalDetails.upsert).not.toHaveBeenCalled();
  });

  it("stops when someone else saved first (A opens, B saves, A saves → A is told, B's change stays)", async () => {
    await expect(save({ currentAddress: 'Ruiru' }, { currentAddress: 'Thika' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses login details, names, other sections and unknown keys', async () => {
    await expect(save({ phone: '+254700000000' }, { phone: '+254 712 345678' }, hr, '2.2')).rejects.toThrow(/login/);
    await expect(save({ firstName: 'Ann' }, { firstName: 'Amina' }, hr, '2.1')).rejects.toThrow(/supporting document/);
    await expect(save({ preferredName: 'Mimi' }, { preferredName: 'Mina' }, hr, '2.3')).rejects.toBeInstanceOf(BadRequestException);
    await expect(save({}, {})).rejects.toThrow('Nothing to save.');
    await expect(save({ currentAddress: 'Ruiru' }, {})).rejects.toThrow(/Reopen/);
  });

  it('refuses a future date of birth (in the company time zone) and anyone but HR, Admin or Super Admin', async () => {
    await expect(save({ dateOfBirth: '2999-01-01' }, { dateOfBirth: '1992-05-14' }, hr, '2.1')).rejects.toThrow(/future/);
    await expect(save({ currentAddress: 'Ruiru' }, { currentAddress: 'Kasarani, Nairobi' }, { ...hr, role: Role.HOD })).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('Module 2 people list', () => {
  it('scores each department, lowest first, with "No department" last', async () => {
    const { db, modules } = service();
    const done = { ...amina.emsPersonalDetails, personalEmail: 'N/A', workMobile: 'N/A' };
    db.emsRecordChange.count = jest.fn().mockResolvedValue(0);
    db.employee.findMany.mockResolvedValue([
      { ...amina, id: 'a', department: { id: 'd1', name: 'Moulding' } },
      { ...amina, id: 'b', department: { id: 'd2', name: 'Packing' }, emsPersonalDetails: done },
      { ...amina, id: 'c', department: null, emsPersonalDetails: done },
    ]);
    const { departments } = await modules.people(slug, hr);
    expect(departments).toEqual([
      { name: 'Moulding', people: 1, average: 85, complete: 0 },
      { name: 'Packing', people: 1, average: 100, complete: 1 },
      { name: null, people: 1, average: 100, complete: 1 },
    ]);
  });

  it("lists current staff lowest score first, with each detail's gap count", async () => {
    const { db, modules } = service();
    const full = { ...amina, id: 'e2', firstName: 'Bob', emsPersonalDetails: { ...amina.emsPersonalDetails, personalEmail: 'N/A', workMobile: 'N/A' } };
    db.employee.findMany.mockResolvedValue([full, amina]);
    db.emsRecordChange.count = jest.fn().mockResolvedValue(4);
    const result = await modules.people(slug, hr);
    expect(result.people.map((p) => [p.id, p.percent])).toEqual([['e1', 85], ['e2', 100]]);
    expect(result.complete).toBe(1);
    // Ties stay together at the top, in the module's order.
    expect(result.gaps.slice(0, 3)).toEqual([
      { label: 'Personal email address', missing: 1 },
      { label: 'Work mobile number', missing: 1 },
      { label: 'First and last name', missing: 0 },
    ]);
    expect(result.changedThisWeek).toBe(4);
    expect(db.employee.findMany.mock.calls[0][0].where.employmentStatus).toEqual({ in: ['ACTIVE', 'PROBATION'] });
    await expect(modules.people(slug, { ...hr, role: Role.HOD })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
