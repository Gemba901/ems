import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { Prisma } from 'db';
import { Role } from '../../common/enum/role.enum';
import { PrismaService } from '../../prisma/prisma.service';
import {
  documentExpiry,
  IDENTITY_EXPIRY_WARNING_DAYS,
} from './document-expiry';
import { IdentityExpiryAlertsDto } from './identity-expiry-alerts';
import { EmsIdentityExpiryAlertsService } from './identity-expiry-alerts.service';

const hr = { role: Role.HR, userId: 'hr-account', organizationId: 'org-a' };
const self = { ...hr, role: Role.EMPLOYEE, userId: 'employee-account' };
function fixture(rows: object[]) {
  const tx = {
    $executeRaw: jest.fn(),
    $queryRaw: jest
      .fn<Promise<object[]>, [Prisma.Sql]>()
      .mockResolvedValue(rows),
    organization: {
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ timeZone: 'Africa/Nairobi' }),
    },
  };
  const db = {
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) =>
      work(tx),
    ),
  };
  return {
    tx,
    db,
    alerts: new EmsIdentityExpiryAlertsService(db as unknown as PrismaService),
  };
}

describe('identity expiry warnings', () => {
  it('validates status, bounded pagination and search', () => {
    const valid = plainToInstance(IdentityExpiryAlertsDto, {
      status: 'due_today',
      page: '2',
      search: ' Grace ',
    });
    expect(validateSync(valid)).toEqual([]);
    expect(valid).toMatchObject({ limit: 20, page: 2, search: 'Grace' });
    const invalid = plainToInstance(IdentityExpiryAlertsDto, {
      status: 'valid',
      limit: '101',
      page: '0',
    });
    expect(
      validateSync(invalid)
        .map((e) => e.property)
        .sort(),
    ).toEqual(['limit', 'page', 'status']);
  });

  it.each([
    Role.EMPLOYEE,
    Role.HOD,
    Role.ADMIN,
    Role.SUPER_ADMIN,
    Role.MANAGEMENT,
  ])('limits the shared register to HR even for %s', (role) => {
    const { alerts, db } = fixture([]);
    expect(() =>
      alerts.list({ ...self, role }, new IdentityExpiryAlertsDto(), false),
    ).toThrow(ForbiddenException);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('uses the company calendar date, scopes self queries, and binds search and status', async () => {
    jest.useFakeTimers().setSystemTime(Date.parse('2026-12-07T22:30:00Z'));
    try {
      const { alerts, tx } = fixture([{ total: 0, page: 1, employeeId: null }]);
      const result = await alerts.list(
        self,
        { page: 100, limit: 5, status: 'expired', search: 'X% A_' },
        true,
      );
      expect(result).toEqual({
        data: [],
        pagination: { page: 1, pages: 0, limit: 5, total: 0 },
      });
      expect(tx.organization.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: self.organizationId },
        select: { timeZone: true },
      });
      const query = tx.$queryRaw.mock.calls[0][0];
      expect(query.values).toEqual(
        expect.arrayContaining([
          self.organizationId,
          self.userId,
          '2026-12-08',
          'ACTIVE',
          'PROBATION',
          IDENTITY_EXPIRY_WARNING_DAYS,
          'expired',
          'X%',
          'A_',
        ]),
      );
      expect(query.text).toMatch(/e\."userId" = \$\d+/);
      expect(query.text).not.toContain('X%');
    } finally {
      jest.useRealTimers();
    }
  });

  it('excludes inapplicable documents without dropping dates recorded before the applicability flags existed', async () => {
    const { alerts, tx } = fixture([{ total: 0, page: 1, employeeId: null }]);
    await alerts.list(hr, new IdentityExpiryAlertsDto(), false);
    const query = tx.$queryRaw.mock.calls[0][0];
    expect(query.text).toContain('WHEN i."passportRequired" IS NOT FALSE THEN i."passportExpiryDate"');
    expect(query.text).toContain('WHEN i."occupationalLicenceRequired" IS NOT FALSE THEN i."occupationalLicenceExpiryDate"');
  });

  it('returns a stable date-only public projection, including zero remaining days', async () => {
    const sample = {
      employeeId: 'emp',
      employeeName: 'Demo Person',
      employeeCode: null,
      documentType: 'policeClearance',
      expiryDate: new Date('2026-12-08T00:00:00Z'),
      daysRemaining: 0,
      status: 'due_today',
    };
    const { alerts, tx } = fixture([
      {
        ...sample,
        total: 3,
        page: 2,
        employeeUserId: 'secret-user',
        nationalId: 'private',
        policeClearanceCertificateNumber: 'private',
        proofAssetId: 'private',
      },
    ]);
    const result = await alerts.list(hr, { page: 2, limit: 2 }, false);
    expect(result).toEqual({
      data: [
        {
          ...sample,
          documentLabel: 'Police clearance',
          expiryDate: '2026-12-08',
        },
      ],
      pagination: { total: 3, limit: 2, page: 2, pages: 2 },
    });
    expect(tx.$queryRaw.mock.calls[0][0].values).not.toContain(hr.userId);
  });

  it('uses the same inclusive warning horizon as the private record', () => {
    expect(IDENTITY_EXPIRY_WARNING_DAYS).toBe(30);
    expect(documentExpiry(new Date('2027-01-07'), '2026-12-08').status).toBe(
      'expiring_soon',
    );
    expect(documentExpiry(new Date('2027-01-08'), '2026-12-08').status).toBe(
      'valid',
    );
  });
});
