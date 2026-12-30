import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Role } from 'src/common/enum/role.enum';
import { lifecycleCompletion } from './lifecycle-completion';
import { catalogueModule } from './lifecycle-catalogue';
import {
  cleanFieldValue,
  displayValue,
  logValue,
  withoutHrOnly,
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
    emsFamilyDetails: { upsert: jest.fn() },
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
      { label: 'Personal email address', missing: 1, applies: 2, condition: null },
      { label: 'Work mobile number', missing: 1, applies: 2, condition: null },
      { label: 'First and last name', missing: 0, applies: 2, condition: null },
    ]);
    expect(result.changedThisWeek).toBe(4);
    expect(db.employee.findMany.mock.calls[0][0].where.employmentStatus).toEqual({ in: ['ACTIVE', 'PROBATION'] });
    await expect(modules.people(slug, { ...hr, role: Role.HOD })).rejects.toBeInstanceOf(ForbiddenException);
  });
});

// ─── Module 3: family, next of kin and emergency contact, guarantor ───────────────────────────────────────────
const family = recordModule('family-emergency-guarantor')!;
const famField = (key: string) => family.fields.find((f) => f.key === key)!;
const famSlug = 'family-emergency-guarantor';
const wanjiru = {
  ...amina,
  id: 'e3',
  userId: 'u-wanjiru',
  emergencyContactName: 'Joseph Otieno',
  emergencyContactRelationship: 'Brother',
  emergencyContactPhone: '254722410110',
  emsFamilyDetails: {
    maritalStatus: 'SINGLE', spouseName: null, dependants: 0,
    nextOfKinName: 'Mary Wanjiru', nextOfKinRelationship: 'Mother', nextOfKinPhone: '254722000111',
    guarantorRequired: false, guarantorName: null, guarantorRelationship: null, guarantorPhone: null, guarantorAddress: null,
    guarantorHrContacted: null, guarantorContactDate: null, guarantorVerification: null,
  },
};
const module3 = (record: Record<string, unknown>, audience: 'hr' | 'self' = 'hr') =>
  lifecycleCompletion(record, audience).modules.find((m) => m.slug === famSlug)!;

describe('Module 3: conditional details and HR-only checks', () => {
  it('Wanjiru (single, 0 dependants, no guarantor needed) is complete without spouse or guarantor details', () => {
    const result = module3(wanjiru);
    expect(result.percent).toBe(100);
    // Marital status, dependants, 6 contact details, guarantor required = 9; spouse and the guarantor's 7 are skipped.
    expect(result.total).toBe(9);
  });

  it('married → spouse name counts; guarantor required → its details count; HR\'s checks only for HR', () => {
    const record = { ...wanjiru, emsFamilyDetails: { ...wanjiru.emsFamilyDetails, maritalStatus: 'MARRIED', guarantorRequired: true } };
    const forHr = module3(record);
    expect(forHr.gaps.map((g) => g.label)).toEqual([
      'Spouse name', 'Guarantor name', 'Guarantor relationship', 'Guarantor mobile number', 'Guarantor address', 'Guarantor contacted by HR',
    ]);
    // The person never sees (or is scored on) HR's checks.
    expect(module3(record, 'self').gaps.map((g) => g.label)).not.toContain('Guarantor contacted by HR');
    // Once HR has called, the date and result count too.
    const called = { ...record, emsFamilyDetails: { ...record.emsFamilyDetails, guarantorHrContacted: true } };
    expect(module3(called).gaps.map((g) => g.label)).toEqual(expect.arrayContaining(['Guarantor contact date', 'Guarantor verification result']));
  });

  it('an empty marital status is the gap, not the spouse name', () => {
    const record = { ...wanjiru, emsFamilyDetails: { ...wanjiru.emsFamilyDetails, maritalStatus: null } };
    expect(module3(record).gaps.map((g) => g.label)).toEqual(['Marital status']);
  });

  it('each detail\'s kind, condition and HR-only flag agree with what the score counts', () => {
    const counted = new Map(catalogueModule(famSlug)!.fields.map((f) => [f.field as string, f]));
    expect(counted.size).toBe(17);
    for (const f of family.fields) {
      const c = counted.get(f.key)!;
      expect(c).toBeDefined();
      expect(f.kind === 'conditional').toBe(!!c.appliesWhen);
      expect(!!f.hrOnly).toBe(!!c.hrOnly);
      if (f.appliesWhen) expect(f.appliesWhen.key).toBe(c.appliesWhen!.field);
    }
  });

  it('reads yes/no and counts; 0 dependants is kept, not cleared', () => {
    expect(cleanFieldValue(famField('guarantorRequired'), 'yes')).toBe(true);
    expect(cleanFieldValue(famField('guarantorRequired'), 'NO')).toBe(false);
    expect(() => cleanFieldValue(famField('guarantorRequired'), 'maybe')).toThrow(/Yes or No/);
    expect(cleanFieldValue(famField('dependants'), '0')).toBe(0);
    expect(() => cleanFieldValue(famField('dependants'), '2.5')).toThrow(/whole number/);
    expect(() => cleanFieldValue(famField('dependants'), '31')).toThrow(/30 or fewer/);
    expect(displayValue(famField('guarantorRequired'), false)).toBe('No');
    expect(editValue(famField('guarantorRequired'), false)).toBe('NO');
    expect(displayValue(famField('dependants'), 0)).toBe('0');
  });

  it('the person\'s own copy of their record drops HR\'s checks', () => {
    const own = withoutHrOnly({ id: 'e3', emsFamilyDetails: { guarantorName: 'John', guarantorHrContacted: true, guarantorVerification: 'CONFIRMED' } });
    expect(own.emsFamilyDetails).toEqual({ guarantorName: 'John' });
  });
});

describe('Module 3 people list: a conditional detail is counted out of the people it applies to', () => {
  it('spouse name: 1 missing out of the 1 married person, not out of everyone', async () => {
    const { db, modules } = service();
    db.emsRecordChange.count = jest.fn().mockResolvedValue(0);
    const married = { ...wanjiru, id: 'm', emsFamilyDetails: { ...wanjiru.emsFamilyDetails, maritalStatus: 'MARRIED' } };
    db.employee.findMany.mockResolvedValue([married, { ...wanjiru, id: 's1' }, { ...wanjiru, id: 's2' }]);
    const { gaps } = await modules.people(famSlug, hr);
    expect(gaps.find((g) => g.label === 'Spouse name')).toEqual({ label: 'Spouse name', missing: 1, applies: 1, condition: 'marital status is Married' });
    expect(gaps.find((g) => g.label === 'Guarantor name')).toEqual({ label: 'Guarantor name', missing: 0, applies: 0, condition: 'guarantor required is Yes' });
    expect(gaps.find((g) => g.label === 'Marital status')).toMatchObject({ missing: 0, applies: 3, condition: null });
  });
});

describe('Module 3 page: who sees what', () => {
  const withGuarantor = { ...wanjiru, emsFamilyDetails: { ...wanjiru.emsFamilyDetails, guarantorRequired: true, guarantorName: 'John Mwangi', guarantorHrContacted: true, guarantorVerification: 'CONFIRMED' } };

  it('HR sees every detail, with which ones apply today', async () => {
    const { modules } = service(withGuarantor);
    const view = await modules.forEmployee(famSlug, 'e3', hr);
    const details = Object.fromEntries(view.sections.flatMap((s) => s.fields).map((f) => [f.key, f]));
    expect(details.spouseName).toMatchObject({ applies: false, appliesWhen: { key: 'maritalStatus', in: ['MARRIED'] } });
    expect(details.guarantorName).toMatchObject({ applies: true, display: 'John Mwangi' });
    expect(details.guarantorVerification).toMatchObject({ hrOnly: true, display: 'Confirmed the guarantee', applies: true });
    expect(details.dependants.display).toBe('0');
  });

  it('the person sees who their guarantor is, but not HR\'s checks', async () => {
    const { modules } = service(withGuarantor);
    const view = await modules.mine(famSlug, { organizationId: 'org', userId: 'u-wanjiru', role: Role.EMPLOYEE });
    const keys = view.sections.flatMap((s) => s.fields).map((f) => f.key);
    expect(keys).toContain('guarantorName');
    expect(keys).not.toEqual(expect.arrayContaining(['guarantorHrContacted']));
    expect(JSON.stringify(view)).not.toContain('CONFIRMED');
  });

  it('a HOD sees only next of kin and emergency contact, for their own department', async () => {
    const { db, modules } = service(withGuarantor);
    db.employee.findFirst
      .mockResolvedValueOnce(withGuarantor) // the person
      .mockResolvedValueOnce({ departmentId: 'd1' }); // the HOD's own department
    const view = await modules.forEmployee(famSlug, 'e3', { organizationId: 'org', userId: 'u-hod', role: Role.HOD });
    expect(view.access).toBe('hod');
    expect(view.sections.map((s) => s.code)).toEqual(['3.2']);
    expect(view.completion).toBeNull();
    db.employee.findFirst.mockResolvedValueOnce(withGuarantor).mockResolvedValueOnce({ departmentId: 'd-other' });
    await expect(modules.forEmployee(famSlug, 'e3', { organizationId: 'org', userId: 'u-hod2', role: Role.HOD })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("lists a HOD's department contacts, A to Z, and nothing else", async () => {
    const { db, modules } = service(withGuarantor);
    db.employee.findFirst.mockResolvedValue({ departmentId: 'd1', department: { name: 'Moulding' } });
    db.employee.findMany.mockResolvedValue([withGuarantor, { ...amina, firstName: 'Brian', lastName: 'Otieno', emsPersonalDetails: null, emsFamilyDetails: null }]);
    const list = await modules.contacts(famSlug, { organizationId: 'org', userId: 'u-hod', role: Role.HOD });
    expect(list.department).toBe('Moulding');
    expect(list.people.map((p) => p.name)).toEqual(['Brian Otieno', 'Mina Kamau']);
    expect(list.people[1].details.map((d) => d.key)).toEqual([
      'nextOfKinName', 'nextOfKinRelationship', 'nextOfKinPhone', 'emergencyContactName', 'emergencyContactRelationship', 'emergencyContactPhone',
    ]);
    expect(db.employee.findMany.mock.calls[0][0].where.departmentId).toBe('d1');
    await expect(modules.contacts(famSlug, hr)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(modules.contacts(slug, { organizationId: 'org', userId: 'u-hod', role: Role.HOD })).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('Module 3: HR saving a section', () => {
  it('saves the guarantor in its own table, with yes/no as true/false, and logs it in words', async () => {
    const { tx, modules } = service(wanjiru);
    await modules.updateSection(famSlug, 'e3', '3.3', {
      values: { guarantorRequired: 'YES', guarantorName: 'John Mwangi' },
      expected: { guarantorRequired: 'NO', guarantorName: null },
    }, hr);
    expect(tx.emsFamilyDetails.upsert.mock.calls[0][0].update).toEqual({ guarantorRequired: true, guarantorName: 'John Mwangi' });
    expect(tx.emsRecordChange.createMany.mock.calls[0][0].data[0]).toMatchObject({ field: 'guarantorRequired', oldValue: 'No', newValue: 'Yes' });
  });

  it('edits the emergency contact BEES already had, on Employee (no copy)', async () => {
    const { tx, modules } = service(wanjiru);
    await modules.updateSection(famSlug, 'e3', '3.2', {
      values: { emergencyContactRelationship: 'Sister' }, expected: { emergencyContactRelationship: 'Brother' },
    }, hr);
    expect(tx.employee.update.mock.calls[0][0].data).toEqual({ emergencyContactRelationship: 'Sister' });
    expect(tx.emsFamilyDetails.upsert).not.toHaveBeenCalled();
  });

  it("refuses a guarantor contact date that hasn't come yet", async () => {
    const { modules } = service(wanjiru);
    await expect(modules.updateSection(famSlug, 'e3', '3.3', {
      values: { guarantorContactDate: '2999-01-01' }, expected: { guarantorContactDate: null },
    }, hr)).rejects.toThrow(/future/);
  });
});
