import type { Prisma } from 'db';
import { Role } from '../../common/enum/role.enum';
import type { PrismaService } from '../../prisma/prisma.service';
import { listIdentityCalendarExpiries } from './identity-calendar-expiries';

const hr = { organizationId: 'company', userId: 'account', roleLevel: Role.HR };
const start = '2027-12-01';
const end = '2027-12-31';
const licence = {
  employeeId: 'demo', employeeName: 'Demo HR', documentType: 'occupationalLicence', expiryDate: end,
};

function fixture() {
  const tx = {
    $executeRaw: jest.fn(),
    organization: { findFirst: jest.fn().mockResolvedValue({ id: hr.organizationId }) },
    $queryRaw: jest.fn<Promise<object[]>, [Prisma.Sql]>().mockResolvedValue([licence]),
  };
  const db = { $transaction: (work: (txClient: typeof tx) => unknown) => work(tx) };
  const list = (viewer = hr) => listIdentityCalendarExpiries(db as unknown as PrismaService, viewer, start, end);
  return { list, tx };
}

describe('EMS expiry dates in Calendar', () => {
  it('reads the requested date range in the current active EMS workspace', async () => {
    const { list, tx } = fixture();
    await list();
    expect(tx.organization.findFirst).toHaveBeenCalledWith({
      where: { id: hr.organizationId, status: 'ACTIVE', OR: [{ isAdminOrg: true }, { modules: { has: 'EMS' } }] },
      select: { id: true },
    });
    const query = tx.$queryRaw.mock.calls[0][0];
    expect(query.values).toEqual(expect.arrayContaining([hr.organizationId, 'ACTIVE', 'PROBATION', start, end]));
    expect(query.values).not.toContain(hr.userId);
    expect(query.text).toMatch(/"expiryDate" BETWEEN \$\d+::date AND \$\d+::date/);
  });

  it.each([Role.EMPLOYEE, Role.HOD, Role.MANAGEMENT, Role.ADMIN, Role.SUPER_ADMIN])(
    'restricts %s to records linked to their own user account', async roleLevel => {
      const { list, tx } = fixture();
      await list({ ...hr, roleLevel });
      const query = tx.$queryRaw.mock.calls[0][0];
      expect(query.text).toMatch(/e\."userId" = \$\d+/);
      expect(query.values).toContain(hr.userId);
    },
  );

  it('does not read identities when EMS is disabled or the workspace is inactive', async () => {
    const { list, tx } = fixture();
    tx.organization.findFirst.mockResolvedValue(null);
    expect(await list()).toEqual([]);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns no events for an absent viewer ID', async () => {
    const { list, tx } = fixture();
    expect(await list({ ...hr, userId: '' })).toEqual([]);
    expect(tx.organization.findFirst).not.toHaveBeenCalled();
  });

  it('recognises a renewal as the same calendar item and only returns calendar fields', async () => {
    const { list, tx } = fixture();
    tx.$queryRaw.mockResolvedValueOnce([{ ...licence, occupationalLicence: 'private certificate', employeeCode: 'private' }]);
    const expected = { ...licence, id: 'ems-expiry:demo:occupationalLicence', documentLabel: 'Occupational licence or certificate' };
    expect(await list()).toEqual([expected]);
    tx.$queryRaw.mockResolvedValueOnce([{ ...licence, expiryDate: '2027-12-30' }]);
    expect(await list()).toEqual([{ ...expected, expiryDate: '2027-12-30' }]);
  });
});
