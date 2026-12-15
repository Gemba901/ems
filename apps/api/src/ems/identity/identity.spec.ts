import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ROLES_KEY } from '../../auth/decorators/roles.decorator';
import { Role } from '../../common/enum/role.enum';
import { PrismaService } from '../../prisma/prisma.service';
import type { TenantRequest } from '../../tenancy/tenant-context';
import { EmployeeDirectoryPageDto } from '../dto/ems.dto';
import { employeeListWhere, employeeNameOrder } from '../ems-employee-list';
import { EmsIdentityController } from './identity.controller';
import { EmsIdentityService } from './identity.service';
import { UpdateIdentityDto } from './update-identity.dto';

const hr = { organizationId: 'org-a', userId: 'hr-account', role: Role.HR };
const self = { ...hr, userId: 'my-account', role: Role.EMPLOYEE };
const sample = {
  id: 'employee-a', firstName: 'Grace', middleName: null, lastName: 'Test', employeeCode: '001',
  avatarUrl: null, nationalId: '000001234', organization: { timeZone: 'Africa/Nairobi' },
  identityStatutory: {
    nationalIdExpiryDate: new Date('2026-12-08'), taxPinNumber: '000123456', socialSecurityNumber: '0101', healthInsuranceNumber: null,
    passportNumber: 'P00123456', passportIssuingCountry: 'Kenya', passportExpiryDate: new Date('2027-01-07'),
    workPermitRequired: true, workPermitNumber: 'WP005678', workPermitExpiryDate: new Date('2026-12-07'),
    policeClearanceSubmitted: true, policeClearanceCertificateNumber: 'CLR001234',
    policeClearanceIssueDate: new Date('2026-01-01'), policeClearanceNextDueDate: new Date('2027-01-07'),
    drivingLicenceRequired: true, drivingLicenceNumber: 'DL002222', drivingLicenceClass: 'B',
    drivingLicenceExpiryDate: new Date('2026-12-07'),
    occupationalLicence: 'Forklift operator certificate', occupationalLicenceExpiryDate: new Date('2027-01-08'),
  },
};

function fixture() {
  const tx = {
    $executeRaw: jest.fn(), $queryRaw: jest.fn().mockResolvedValue([{ id: sample.id }]),
    employee: {
      findFirst: jest.fn().mockResolvedValue(sample), update: jest.fn().mockResolvedValue(sample),
      count: jest.fn(), findMany: jest.fn(),
    },
    fileAsset: { findFirst: jest.fn() },
    emsIdentityStatutory: { findUnique: jest.fn() },
  };
  const db = { $transaction: jest.fn((work) => work(tx)) };
  return { tx, service: new EmsIdentityService(db as unknown as PrismaService) };
}

describe('EMS identity and statutory records', () => {
  it('lists only the requested company and search matches, with a stable order and no identity numbers', async () => {
    const { tx, service } = fixture();
    const query = { search: 'Grace Test', page: 2, limit: 20 };
    const match = { id: sample.id, firstName: 'Grace', middleName: null, lastName: 'Test', employeeCode: '001', department: null };
    tx.employee.count.mockResolvedValue(21);
    tx.employee.findMany.mockResolvedValue([match]);
    await expect(service.listEmployees(hr, query)).resolves.toEqual({
      data: [match], pagination: { page: 2, limit: 20, total: 21, pages: 2 },
    });
    const where = employeeListWhere(hr.organizationId, query);
    expect(where).toMatchObject({ organizationId: hr.organizationId, AND: expect.any(Array) });
    expect(tx.employee.count).toHaveBeenCalledWith({ where });
    expect(tx.employee.findMany).toHaveBeenCalledWith({
      where, orderBy: employeeNameOrder(), skip: 20, take: 20,
      select: { id: true, firstName: true, middleName: true, lastName: true, employeeCode: true, department: { select: { name: true } } },
    });
  });

  it('returns an empty directory for a company with no matching employees', async () => {
    const { tx, service } = fixture();
    tx.employee.count.mockResolvedValue(0);
    await expect(service.listEmployees(hr, { page: 7, limit: 20 })).resolves.toEqual({
      data: [], pagination: { page: 1, limit: 20, total: 0, pages: 0 },
    });
    expect(tx.employee.findMany).not.toHaveBeenCalled();
  });

  it('reads the signed-in employee within the verified company and masks their numbers by default', async () => {
    const { tx, service } = fixture();
    const record = await service.read(self);
    expect(tx.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: self.organizationId, userId: self.userId } }));
    expect(record).toMatchObject({ nationalId: '•••• 1234', taxPinNumber: '•••• 3456', socialSecurityNumber: '••••', healthInsuranceNumber: null, canEdit: false });
    expect(record).toMatchObject({ passportNumber: '•••• 3456', passportIssuingCountry: 'Kenya', workPermitNumber: '•••• 5678' });
    expect(await service.read(self, undefined, true)).toMatchObject({
      nationalId: sample.nationalId, passportNumber: 'P00123456', workPermitNumber: 'WP005678',
      policeClearanceCertificateNumber: 'CLR001234', drivingLicenceNumber: 'DL002222',
    });
    expect(record).toMatchObject({ policeClearanceCertificateNumber: '•••• 1234', drivingLicenceNumber: '•••• 2222' });
  });

  it('handles onboarding-only records and keeps missing dates distinct from zero days remaining', async () => {
    const { tx, service } = fixture();
    tx.employee.findFirst.mockResolvedValue({ ...sample, identityStatutory: null });
    await expect(service.read(hr, sample.id)).resolves.toMatchObject({
      nationalId: '•••• 1234', status: 'missing', daysRemaining: null, taxPinNumber: null,
      passportRequired: null, passportNumber: null, passportIssuingCountry: null, passportExpiryDate: null, passportStatus: 'missing', passportDaysRemaining: null,
      workPermitRequired: null, workPermitNumber: null, workPermitExpiryDate: null, workPermitStatus: 'missing', workPermitDaysRemaining: null,
      policeClearanceSubmitted: null, policeClearanceCertificateNumber: null, policeClearanceIssueDate: null,
      policeClearanceNextDueDate: null, policeClearanceDaysRemaining: null, policeClearanceStatus: 'missing',
      drivingLicenceRequired: null, drivingLicenceNumber: null, drivingLicenceClass: null, drivingLicenceExpiryDate: null,
      drivingLicenceDaysRemaining: null, drivingLicenceStatus: 'missing', occupationalLicenceRequired: null, occupationalLicence: null,
      occupationalLicenceExpiryDate: null, occupationalLicenceDaysRemaining: null, occupationalLicenceStatus: 'missing',
    });
    expect(tx.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: hr.organizationId, id: sample.id } }));
  });

  it.each([
    ['2026-12-07', -1, 'expired'], ['2026-12-08', 0, 'expiring_soon'], ['2027-01-07', 30, 'expiring_soon'], ['2027-01-08', 31, 'valid'],
  ])('calculates expiry %s in the organisation time zone', async (expiry, daysRemaining, status) => {
    jest.useFakeTimers({ now: Date.parse('2026-12-07T22:30:00Z') }); // Already 8 December in Nairobi.
    try {
      const { tx, service } = fixture();
      tx.employee.findFirst.mockResolvedValue({ ...sample, identityStatutory: { ...sample.identityStatutory, nationalIdExpiryDate: new Date(expiry) } });
      await expect(service.read(self)).resolves.toMatchObject({
        daysRemaining, status, passportDaysRemaining: 30, passportStatus: 'expiring_soon',
        workPermitDaysRemaining: -1, workPermitStatus: 'expired',
        policeClearanceDaysRemaining: 30, policeClearanceStatus: 'expiring_soon', drivingLicenceDaysRemaining: -1,
        drivingLicenceStatus: 'expired', occupationalLicenceDaysRemaining: 31, occupationalLicenceStatus: 'valid',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([false, null])('omits any stored permit details for requirement %s, even on reveal', async required => {
    const { service, tx } = fixture();
    tx.employee.findFirst.mockResolvedValue({ ...sample, identityStatutory: { ...sample.identityStatutory, workPermitRequired: required } });
    await expect(service.read(hr, sample.id, true)).resolves.toMatchObject({
      workPermitRequired: required, workPermitStatus: required === false ? 'not_required' : 'missing',
      workPermitNumber: null, workPermitDaysRemaining: null, workPermitExpiryDate: null,
    });
  });

  it('shows 5.2 expiry even when document numbers are missing and keeps 5.1 ID status unchanged', async () => {
    jest.useFakeTimers({ now: Date.parse('2026-12-07T22:30:00Z') });
    try {
      const { service, tx } = fixture();
      tx.employee.findFirst.mockResolvedValue({
        ...sample, nationalId: null, identityStatutory: { ...sample.identityStatutory, passportNumber: null, workPermitNumber: null },
      });
      await expect(service.read(self)).resolves.toMatchObject({
        status: 'missing', daysRemaining: 0,
        passportNumber: null, passportStatus: 'expiring_soon', passportDaysRemaining: 30,
        workPermitRequired: true, workPermitNumber: null, workPermitStatus: 'expired', workPermitDaysRemaining: -1,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('saves 5.2 fields independently and returns masked identifiers', async () => {
    const { tx, service } = fixture();
    const patch = {
      passportRequired: true, passportNumber: ' P00123456 ', passportIssuingCountry: ' Kenya ', passportExpiryDate: '2027-01-07',
      workPermitRequired: true, workPermitNumber: ' WP005678 ', workPermitExpiryDate: '2026-12-07',
    };
    const fields = {
      passportRequired: true, passportNumber: 'P00123456', passportIssuingCountry: 'Kenya', passportExpiryDate: new Date('2027-01-07'),
      workPermitRequired: true, workPermitNumber: 'WP005678', workPermitExpiryDate: new Date('2026-12-07'),
    };
    await expect(service.update(hr, sample.id, patch)).resolves.toMatchObject({
      passportNumber: '•••• 3456', workPermitNumber: '•••• 5678', canEdit: true,
    });
    expect(tx.emsIdentityStatutory.findUnique).not.toHaveBeenCalled();
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { identityStatutory: { upsert: { create: fields, update: fields } } },
    }));
  });

  it('marks documents inapplicable without clearing or returning their retained details', async () => {
    const { tx, service } = fixture();
    const fields = { passportRequired: false, workPermitRequired: false, drivingLicenceRequired: false, occupationalLicenceRequired: false };
    await service.update(hr, sample.id, fields);
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { identityStatutory: { upsert: { create: fields, update: fields } } },
    }));
    tx.employee.findFirst.mockResolvedValue({ ...sample, identityStatutory: { ...sample.identityStatutory, ...fields } });
    for (const viewer of [self, hr]) {
      await expect(service.read(viewer, undefined, true)).resolves.toMatchObject({
        ...fields, passportStatus: 'not_required', workPermitStatus: 'not_required',
        drivingLicenceStatus: 'not_required', occupationalLicenceStatus: 'not_required',
        passportNumber: null, passportIssuingCountry: null, passportExpiryDate: null, passportDaysRemaining: null,
        occupationalLicence: null, occupationalLicenceExpiryDate: null, occupationalLicenceDaysRemaining: null,
      });
    }
  });

  it('rejects edits to excluded details but allows legacy details and explicit reactivation', async () => {
    const { tx, service } = fixture();
    tx.emsIdentityStatutory.findUnique.mockResolvedValue({
      passportRequired: false, occupationalLicenceRequired: false, workPermitRequired: false, drivingLicenceRequired: false,
    });
    for (const patch of [
      { passportNumber: 'P123' }, { passportRequired: false, passportExpiryDate: '2028-06-01' },
      { occupationalLicence: 'Forklift' }, { occupationalLicenceExpiryDate: null },
      { drivingLicenceClass: null }, { workPermitNumber: null },
    ]) {
      await expect(service.update(hr, sample.id, patch)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(tx.employee.update).not.toHaveBeenCalled();
    await service.update(hr, sample.id, { passportRequired: true, passportNumber: 'P456' });
    tx.emsIdentityStatutory.findUnique.mockResolvedValue({ passportRequired: null, occupationalLicenceRequired: null });
    await service.update(hr, sample.id, { passportIssuingCountry: 'Kenya', occupationalLicence: 'Forklift' });
    expect(tx.employee.update).toHaveBeenCalledTimes(2);
  });

  it('rejects permit details without Yes and accepts partial edits when the saved requirement is Yes', async () => {
    const { tx, service } = fixture();
    await expect(service.update(hr, sample.id, { workPermitRequired: false, workPermitNumber: 'ABC' })).rejects.toBeInstanceOf(BadRequestException);
    tx.emsIdentityStatutory.findUnique.mockResolvedValueOnce({ workPermitRequired: null });
    await expect(service.update(hr, sample.id, { workPermitExpiryDate: '2027-05-01' })).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.employee.update).not.toHaveBeenCalled();
    tx.emsIdentityStatutory.findUnique.mockResolvedValueOnce({ workPermitRequired: true });
    await service.update(hr, sample.id, { workPermitNumber: '00012' });
    expect(tx.emsIdentityStatutory.findUnique).toHaveBeenCalledWith({
      where: { employeeId: sample.id }, select: expect.objectContaining({ workPermitRequired: true }),
    });
    const fields = { workPermitNumber: '00012' };
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { identityStatutory: { upsert: { create: fields, update: fields } } },
    }));
  });

  it.each([false, null])('hides retained 5.3 records when the flag is %s, including on explicit reveal', async flag => {
    const { service, tx } = fixture();
    tx.employee.findFirst.mockResolvedValue({
      ...sample, identityStatutory: { ...sample.identityStatutory, policeClearanceSubmitted: flag, drivingLicenceRequired: flag },
    });
    await expect(service.read(hr, sample.id, true)).resolves.toMatchObject({
      policeClearanceSubmitted: flag, policeClearanceCertificateNumber: null, policeClearanceIssueDate: null,
      policeClearanceNextDueDate: null, policeClearanceDaysRemaining: null, policeClearanceStatus: 'missing',
      drivingLicenceRequired: flag, drivingLicenceNumber: null, drivingLicenceClass: null,
      drivingLicenceExpiryDate: null, drivingLicenceDaysRemaining: null, drivingLicenceStatus: flag === false ? 'not_required' : 'missing',
      occupationalLicence: sample.identityStatutory.occupationalLicence, occupationalLicenceExpiryDate: '2027-01-08',
    });
    const patch = { drivingLicenceRequired: flag, policeClearanceSubmitted: flag };
    await service.update(hr, sample.id, patch);
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({ data: { identityStatutory: { upsert: { create: patch, update: patch } } } }));
  });

  it('saves all three 5.3 sections together under the employee lock', async () => {
    const { service, tx } = fixture();
    const submitted = {
      policeClearanceSubmitted: true, policeClearanceCertificateNumber: ' 00001234 ', policeClearanceIssueDate: '2026-01-01',
      policeClearanceNextDueDate: '2026-12-08', drivingLicenceRequired: true, drivingLicenceNumber: ' 00002222 ',
      drivingLicenceClass: ' B ', drivingLicenceExpiryDate: '2026-12-09',
      occupationalLicenceRequired: true, occupationalLicence: ' Forklift operator certificate ', occupationalLicenceExpiryDate: '2026-12-10',
    };
    const fields = {
      ...submitted, policeClearanceCertificateNumber: '00001234', policeClearanceIssueDate: new Date('2026-01-01'),
      policeClearanceNextDueDate: new Date('2026-12-08'), drivingLicenceNumber: '00002222', drivingLicenceClass: 'B',
      drivingLicenceExpiryDate: new Date('2026-12-09'), occupationalLicence: 'Forklift operator certificate',
      occupationalLicenceExpiryDate: new Date('2026-12-10'),
    };
    await expect(service.update(hr, sample.id, submitted)).resolves.toMatchObject({
      policeClearanceCertificateNumber: '•••• 1234', drivingLicenceNumber: '•••• 2222',
    });
    expect(tx.emsIdentityStatutory.findUnique).not.toHaveBeenCalled();
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: sample.id, organizationId: hr.organizationId },
      data: { identityStatutory: { upsert: { create: fields, update: fields } } },
    }));
  });

  it('validates flag conflicts and police due dates against the effective saved values', async () => {
    const { service, tx } = fixture();
    tx.emsIdentityStatutory.findUnique.mockResolvedValue({
      policeClearanceSubmitted: true, drivingLicenceRequired: false,
      policeClearanceIssueDate: new Date('2026-01-20'), policeClearanceNextDueDate: new Date('2026-12-20'),
    });
    for (const changes of [
      { policeClearanceSubmitted: false, policeClearanceCertificateNumber: '12345' },
      { drivingLicenceRequired: null, drivingLicenceNumber: '45678' },
      { drivingLicenceClass: 'B' },
      { policeClearanceIssueDate: '2027-01-01' },
      { policeClearanceNextDueDate: '2025-12-31' },
    ]) {
      await expect(service.update(hr, sample.id, changes)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(tx.employee.update).not.toHaveBeenCalled();
    await service.update(hr, sample.id, { policeClearanceNextDueDate: '2026-01-20' });
    const fields = { policeClearanceNextDueDate: new Date('2026-01-20') };
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({ data: { identityStatutory: { upsert: { create: fields, update: fields } } } }));
    await expect(service.update(hr, sample.id, { policeClearanceIssueDate: null, policeClearanceNextDueDate: '2025-12-31' })).resolves.toBeDefined();
  });

  it.each([Role.EMPLOYEE, Role.HOD, Role.MANAGEMENT, Role.ADMIN, Role.SUPER_ADMIN])('keeps role %s out of HR reads and edits', async role => {
    const { tx, service } = fixture();
    const viewer = { ...self, role };
    await expect(service.listEmployees(viewer, new EmployeeDirectoryPageDto())).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.read(viewer, sample.id, true)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.update(viewer, sample.id, { nationalId: '12345' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.employee.findFirst).not.toHaveBeenCalled();
    expect(tx.employee.count).not.toHaveBeenCalled();
    expect(tx.employee.findMany).not.toHaveBeenCalled();
    expect(tx.employee.update).not.toHaveBeenCalled();
  });

  it('patches only submitted fields and can clear a value without changing a different identifier', async () => {
    const { tx, service } = fixture();
    const fields = { nationalIdExpiryDate: new Date('2027-03-10'), taxPinNumber: '0009', healthInsuranceNumber: null };
    await expect(service.update(hr, sample.id, { nationalId: null, taxPinNumber: ' 0009 ', nationalIdExpiryDate: '2027-03-10', healthInsuranceNumber: null }))
      .resolves.toMatchObject({ canEdit: true, taxPinNumber: '•••• 3456' });
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: sample.id, organizationId: hr.organizationId },
      data: { nationalId: null, identityStatutory: { upsert: { create: fields, update: fields } } },
    }));
    expect(tx.$queryRaw.mock.calls[0].slice(1)).toEqual([sample.id, hr.organizationId]);
  });

  it('rejects a missing employee or a photo that is not a completed image uploaded by this HR user', async () => {
    const { tx, service } = fixture();
    const id = 'a1b2c3d4-aaaa-bbbb-cccc-123400005678';
    const photo = { avatarUrl: '/api/uploads/files/' + id };
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.update(hr, 'outside-org', photo)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.fileAsset.findFirst).not.toHaveBeenCalled();
    await expect(service.update(hr, sample.id, photo)).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.fileAsset.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: {
      id, organizationId: hr.organizationId, uploadedBy: hr.userId, folder: 'avatars', status: 'READY', contentType: { in: expect.arrayContaining(['image/png']) },
    } }));
    expect(tx.employee.update).not.toHaveBeenCalled();
    tx.fileAsset.findFirst.mockResolvedValue({ id });
    await service.update(hr, sample.id, photo);
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({ data: photo }));
  });

  it('rejects invalid calendar dates, timestamps, external photo references and empty patches', async () => {
    for (const fields of [{ nationalIdExpiryDate: '2025-02-29' }, { nationalIdExpiryDate: '2028-02-29T00:00:00Z' },
      { passportExpiryDate: '2027-02-29' }, { workPermitExpiryDate: '2028-02-29T00:00:00Z' },
      { passportNumber: '1'.repeat(101) }, { workPermitRequired: 'false' }, { avatarUrl: 'https://example.test/file' },
      { passportRequired: 'no' }, { occupationalLicenceRequired: 0 },
      { policeClearanceSubmitted: 'true' }, { drivingLicenceRequired: 'false' }, { occupationalLicence: 'x'.repeat(101) },
      { policeClearanceIssueDate: '2026-02-29' }, { policeClearanceNextDueDate: '2026-02-29' },
      { drivingLicenceExpiryDate: '2028-02-29T00:00:00Z' }, { occupationalLicenceExpiryDate: '2026-13-31' }]) {
      expect(validateSync(plainToInstance(UpdateIdentityDto, fields))).not.toHaveLength(0);
    }
    expect(validateSync(plainToInstance(UpdateIdentityDto, { nationalIdExpiryDate: '2028-02-29', taxPinNumber: null }))).toHaveLength(0);
    const { service } = fixture();
    await expect(service.update(hr, sample.id, {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires a matching tenant and guards the organization-wide routes as HR', () => {
    const { service } = fixture();
    const controller = new EmsIdentityController(service);
    const request = { tenant: { organizationId: 'org-b' }, user: { ...self, organizationId: 'org-a' } } as unknown as TenantRequest;
    expect(() => controller.mine(request)).toThrow(UnauthorizedException);
    expect(() => controller.employees(request, new EmployeeDirectoryPageDto())).toThrow(UnauthorizedException);
    for (const handler of [controller.employees, controller.employee, controller.update]) expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([Role.HR]);
  });
});
