import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Role } from '../../common/enum/role.enum';
import { PrismaService } from '../../prisma/prisma.service';
import { employeeListWhere } from '../ems-employee-list';
import { EmsIdentityService } from './identity.service';
import {
  employeeLicenceValidThrough,
  hasEmployeeLicenceForWork,
  LicenceEligibilityDto,
  meetsLicenceRequirement,
} from './licence-eligibility';

const today = '2026-12-08';
const driving: LicenceEligibilityDto = {
  kind: 'driving',
  requirement: 'Class B',
  page: 1,
  limit: 20,
};
const occupational: LicenceEligibilityDto = {
  ...driving,
  kind: 'occupational',
  requirement: 'Forklift operator',
};
const credentials = {
  drivingLicenceRequired: true,
  drivingLicenceNumber: 'DL-1234',
  drivingLicenceClass: 'Class B',
  drivingLicenceExpiryDate: new Date(today),
  occupationalLicenceRequired: null,
  occupationalLicence: 'FORKLIFT   OPERATOR',
  occupationalLicenceExpiryDate: new Date(today),
};

describe('licence eligibility query', () => {
  it('trims the requirement and supplies bounded directory defaults', () => {
    const dto = plainToInstance(LicenceEligibilityDto, {
      kind: 'driving',
      requirement: ' Class B ',
    });
    expect(validateSync(dto)).toEqual([]);
    expect(dto).toEqual(driving);
  });

  it.each<[string, unknown]>([
    ['kind', 'passport'],
    ['kind', undefined],
    ['requirement', undefined],
    ['requirement', '  '],
    ['requirement', ['Class B']],
    ['requirement', 'x'.repeat(101)],
    ['page', '0'],
    ['limit', '101'],
  ])('rejects invalid %s values', (property, value) => {
    const dto = plainToInstance(LicenceEligibilityDto, {
      ...driving,
      [property]: value,
    });
    expect(validateSync(dto).map((error) => error.property)).toContain(
      property,
    );
  });
});

describe('matching a licence requirement', () => {
  it('matches the complete driving class or occupation with normalised case and whitespace', () => {
    expect(
      meetsLicenceRequirement(
        credentials,
        { ...driving, requirement: ' class  b ' },
        today,
      ),
    ).toBe(true);
    expect(meetsLicenceRequirement(credentials, occupational, today)).toBe(
      true,
    );
    expect(
      meetsLicenceRequirement(
        credentials,
        { ...driving, requirement: 'B' },
        today,
      ),
    ).toBe(false);
    expect(
      meetsLicenceRequirement(
        credentials,
        { ...occupational, requirement: 'Forklift' },
        today,
      ),
    ).toBe(false);
  });

  it('requires an applicable driving licence, number, class and current expiry', () => {
    for (const patch of [
      { drivingLicenceRequired: false },
      { drivingLicenceRequired: null },
      { drivingLicenceNumber: '  ' },
      { drivingLicenceClass: null },
      { drivingLicenceExpiryDate: null },
      { drivingLicenceExpiryDate: new Date('2026-12-07') },
    ]) {
      expect(
        meetsLicenceRequirement({ ...credentials, ...patch }, driving, today),
      ).toBe(false);
    }
    expect(meetsLicenceRequirement(null, driving, today)).toBe(false);
  });

  it('checks the occupational credential independently and includes its last valid day', () => {
    const person = {
      ...credentials,
      drivingLicenceRequired: false,
      drivingLicenceNumber: null,
    };
    expect(meetsLicenceRequirement(person, occupational, today)).toBe(true);
    expect(meetsLicenceRequirement({ ...person, occupationalLicenceRequired: true }, occupational, today)).toBe(true);
    for (const patch of [
      { occupationalLicenceRequired: false },
      { occupationalLicence: null },
      { occupationalLicenceExpiryDate: null },
      { occupationalLicenceExpiryDate: new Date('2026-12-07') },
    ]) {
      expect(
        meetsLicenceRequirement({ ...person, ...patch }, occupational, today),
      ).toBe(false);
    }
  });
});

describe('checking an assigned employee on the scheduled work day', () => {
  function assignedEmployee(record: { identityStatutory: typeof credentials | null } | null) {
    const findFirst = jest.fn().mockResolvedValue(record);
    const db = { employee: { findFirst } } as unknown as PrismaService;
    return { db, findFirst };
  }

  it('reads only the current identity record for this active employee in this organisation', async () => {
    const { db, findFirst } = assignedEmployee({ identityStatutory: credentials });
    await expect(employeeLicenceValidThrough(db, 'org-a', 'emp-b', occupational)).resolves.toBe(today);
    expect(findFirst).toHaveBeenCalledWith({
      where: { organizationId: 'org-a', id: 'emp-b', employmentStatus: { in: ['ACTIVE', 'PROBATION'] } },
      select: { identityStatutory: { select: {
        drivingLicenceRequired: true, drivingLicenceNumber: true, drivingLicenceClass: true,
        drivingLicenceExpiryDate: true, occupationalLicenceRequired: true,
        occupationalLicence: true, occupationalLicenceExpiryDate: true,
      } } },
    });
  });

  it('does not qualify a previously recorded but inapplicable occupational licence for RTM work', async () => {
    const { db, findFirst } = assignedEmployee(null);
    findFirst.mockResolvedValue({ identityStatutory: { ...credentials, occupationalLicenceRequired: false } });
    await expect(hasEmployeeLicenceForWork(db, 'org', 'employee', occupational, today)).resolves.toBe(false);
    await expect(hasEmployeeLicenceForWork(db, 'org', 'employee', driving, today)).resolves.toBe(true);
  });

  it('applies inclusive expiry to the scheduled date and recognises a later HR renewal', async () => {
    const { db, findFirst } = assignedEmployee({ identityStatutory: credentials });
    await expect(hasEmployeeLicenceForWork(db, 'org', 'employee', driving, today)).resolves.toBe(true);
    const laterShift = '2027-01-04';
    await expect(hasEmployeeLicenceForWork(db, 'org', 'employee', driving, laterShift)).resolves.toBe(false);
    findFirst.mockResolvedValue({ identityStatutory: { ...credentials, drivingLicenceExpiryDate: new Date(laterShift) } });
    await expect(hasEmployeeLicenceForWork(db, 'org', 'employee', driving, laterShift)).resolves.toBe(true);
  });

  it('fails closed for missing tenant, identity, employee or matching qualification', async () => {
    const { db, findFirst } = assignedEmployee(null);
    await expect(hasEmployeeLicenceForWork(db, '', 'employee', driving, today)).resolves.toBe(false);
    expect(findFirst).not.toHaveBeenCalled();
    await expect(hasEmployeeLicenceForWork(db, 'org', 'employee', driving, today)).resolves.toBe(false);
    findFirst.mockResolvedValue({ identityStatutory: null });
    await expect(employeeLicenceValidThrough(db, 'org', 'employee', driving)).resolves.toBeNull();
    findFirst.mockResolvedValue({ identityStatutory: credentials });
    await expect(hasEmployeeLicenceForWork(db, 'org', 'employee', { ...driving, requirement: 'Class C' }, today)).resolves.toBe(false);
  });
});

const hr = { organizationId: 'org-a', userId: 'hr-user', role: Role.HR };
const safety = {
  organizationId: 'org-a',
  userId: 'safety-user',
  role: Role.EMPLOYEE,
};
const membershipScope = {
  committee: { organizationId: safety.organizationId, type: 'SAFETY' },
  employee: {
    organizationId: safety.organizationId,
    userId: safety.userId,
    employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
  },
};

function fixture() {
  const tx = {
    $executeRaw: jest.fn(),
    steeringCommitteeMember: { findFirst: jest.fn() },
    employee: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn() },
  };
  const db = {
    $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx),
  };
  return {
    tx,
    service: new EmsIdentityService(db as unknown as PrismaService),
  };
}

describe('licence eligibility directory', () => {
  it('allows HR to check active employees in their own organisation without a committee assignment', async () => {
    const { tx, service } = fixture();
    const query = { ...driving, search: 'Grace', page: 3 };
    await expect(service.eligibility(hr, query)).resolves.toEqual({
      data: [],
      pagination: { page: 1, pages: 0, total: 0, limit: 20 },
    });
    expect(tx.steeringCommitteeMember.findFirst).not.toHaveBeenCalled();
    expect(tx.employee.count).toHaveBeenCalledWith({
      where: {
        ...employeeListWhere(hr.organizationId, query),
        employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
      },
    });
    expect(tx.employee.findMany).not.toHaveBeenCalled();
  });

  it.each([
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.MANAGEMENT,
    Role.HOD,
    Role.EMPLOYEE,
  ])(
    'requires active Safety membership in the current organisation for %s before looking up anyone',
    async (role) => {
      const { tx, service } = fixture();
      tx.steeringCommitteeMember.findFirst.mockResolvedValue(null);
      await expect(
        service.eligibility({ ...safety, role }, driving),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tx.steeringCommitteeMember.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: membershipScope }),
      );
      expect(tx.employee.count).not.toHaveBeenCalled();
      expect(tx.employee.findMany).not.toHaveBeenCalled();
    },
  );

  it('returns only employee identifiers, names and eligibility to Safety members, using the organisation date', async () => {
    jest.useFakeTimers({ now: Date.parse('2026-12-07T22:30:00Z') }); // 8 December in Nairobi.
    try {
      const { tx, service } = fixture();
      tx.steeringCommitteeMember.findFirst.mockResolvedValue({
        employeeId: 'safety-employee',
      });
      tx.employee.count.mockResolvedValue(2);
      const person = {
        id: 'one',
        employeeCode: 'E01',
        firstName: 'Grace',
        middleName: null,
        lastName: 'Test',
        organization: { timeZone: 'Africa/Nairobi' },
        identityStatutory: credentials,
      };
      tx.employee.findMany.mockResolvedValue([
        person,
        {
          ...person,
          id: 'two',
          employeeCode: 'E02',
          firstName: 'Alex',
          identityStatutory: {
            ...credentials,
            drivingLicenceExpiryDate: new Date('2026-12-07'),
          },
        },
      ]);
      await expect(service.eligibility(safety, driving)).resolves.toEqual({
        data: [
          {
            id: 'one',
            employeeCode: 'E01',
            name: 'Grace Test',
            eligible: true,
          },
          {
            id: 'two',
            employeeCode: 'E02',
            name: 'Alex Test',
            eligible: false,
          },
        ],
        pagination: { page: 1, pages: 1, total: 2, limit: 20 },
      });
      expect(tx.steeringCommitteeMember.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: membershipScope }),
      );
      expect(tx.employee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            ...employeeListWhere(safety.organizationId, driving),
            employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
          },
        }),
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
