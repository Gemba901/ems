import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  createEmsDepartment,
  deleteEmsDepartment,
  renameEmsDepartment,
} from './ems-department-admin';

const counts = (over: Record<string, number> = {}) => ({
  employees: 0,
  suggestions: 0,
  tasks: 0,
  alerts: 0,
  kaizens: 0,
  activities: 0,
  scopedActivities: 0,
  sgasMain: 0,
  sgasOther: 0,
  sgasVerifying: 0,
  fiveSAreas: 0,
  ...over,
});

function setup(
  departments: { id: string; name: string; isPlatformTeam?: boolean }[] = [],
  openRecords: { id: string; currentDepartment: string }[] = [],
) {
  const tx: any = {
    $queryRaw: jest.fn(),
    department: {
      findMany: jest.fn(async ({ where }: any) =>
        departments.filter((d) => d.id !== where?.id?.not),
      ),
      findFirst: jest.fn(async ({ where }: any) => {
        const d = departments.find((row) => row.id === where.id);
        return d
          ? {
              isPlatformTeam: false,
              ...d,
              _count: counts(),
              hodAssignments: [],
            }
          : null;
      }),
      create: jest.fn(async ({ data }: any) => ({
        id: 'new',
        name: data.name,
      })),
      update: jest.fn(async ({ where, data }: any) => ({
        id: where.id,
        name: data.name,
      })),
      delete: jest.fn(),
    },
    emsOnboardingRecord: {
      findMany: jest.fn(async () => openRecords),
      updateMany: jest.fn(),
    },
    emsDepartmentHod: { deleteMany: jest.fn() },
  };
  const db: any = { $transaction: jest.fn((fn: any) => fn(tx)) };
  return { db, tx };
}

describe('EMS department actions', () => {
  it('creates a department under the company lock, tidying the name', async () => {
    const { db, tx } = setup([{ id: 'a', name: 'Stores' }]);
    await expect(
      createEmsDepartment(db, 'org', '  Blow   Moulding '),
    ).resolves.toEqual({ id: 'new', name: 'Blow Moulding' });
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.department.create.mock.calls[0][0].data).toEqual({
      name: 'Blow Moulding',
      organizationId: 'org',
    });
  });

  it('refuses duplicates, names imports cannot tell apart, and placeholders', async () => {
    const { db } = setup([{ id: 'a', name: 'Tool Room / Moulds' }]);
    await expect(
      createEmsDepartment(db, 'org', 'tool room / moulds'),
    ).rejects.toThrow('already exists');
    await expect(
      createEmsDepartment(db, 'org', 'Tool-Room Moulds'),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(createEmsDepartment(db, 'org', 'N/A')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('renames and moves open import records naming the old name to the new one', async () => {
    const { db, tx } = setup(
      [
        { id: 'a', name: 'Stores' },
        { id: 'b', name: 'Quality' },
      ],
      [
        { id: 'r1', currentDepartment: 'stores' },
        { id: 'r2', currentDepartment: 'Quality' },
      ],
    );
    const result = await renameEmsDepartment(
      db,
      'org',
      'a',
      'Stores & Logistics',
    );
    expect(result).toMatchObject({
      name: 'Stores & Logistics',
      importRecordsUpdated: 1,
    });
    expect(tx.emsOnboardingRecord.updateMany.mock.calls[0][0]).toEqual({
      where: {
        id: { in: ['r1'] },
        organizationId: 'org',
        status: { not: 'REGISTERED' },
      },
      data: { currentDepartment: 'Stores & Logistics' },
    });
    const openWhere = tx.emsOnboardingRecord.findMany.mock.calls[0][0].where;
    expect(openWhere.batch.status).toEqual({
      notIn: ['REGISTERED', 'CANCELLED'],
    });
  });

  it('leaves records already registered in a partly registered import as they were imported', async () => {
    const { db, tx } = setup([{ id: 'a', name: 'Stores' }], []);
    await renameEmsDepartment(db, 'org', 'a', 'Stores & Logistics');
    const where = tx.emsOnboardingRecord.findMany.mock.calls[0][0].where;
    // Registered rows keep the department they were imported with, so "Changed since import" stays truthful.
    expect(where.status).toEqual({ not: 'REGISTERED' });
    expect(where.batch.status).toEqual({ notIn: ['REGISTERED', 'CANCELLED'] });
  });

  it('won’t rename onto another department’s name or rename the platform team', async () => {
    const { db } = setup([
      { id: 'a', name: 'Stores' },
      { id: 'b', name: 'Quality' },
      { id: 'p', name: 'BEES', isPlatformTeam: true },
    ]);
    await expect(
      renameEmsDepartment(db, 'org', 'a', 'quality'),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      renameEmsDepartment(db, 'org', 'p', 'Platform'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('deletes an unused department, clearing its "No HOD" settings', async () => {
    const { db, tx } = setup([{ id: 'a', name: 'Old Stores' }]);
    await expect(deleteEmsDepartment(db, 'org', 'a')).resolves.toEqual({
      id: 'a',
      name: 'Old Stores',
    });
    expect(tx.emsDepartmentHod.deleteMany).toHaveBeenCalledWith({
      where: { departmentId: 'a' },
    });
    expect(tx.department.delete).toHaveBeenCalledWith({ where: { id: 'a' } });
  });

  it('refuses to delete with people, a HOD, an open import naming it, or linked work, and says why', async () => {
    const { db, tx } = setup(
      [{ id: 'a', name: 'Stores' }],
      [{ id: 'r1', currentDepartment: 'STORES' }],
    );
    tx.department.findFirst.mockResolvedValue({
      name: 'Stores',
      isPlatformTeam: false,
      _count: counts({ employees: 3, tasks: 2 }),
      hodAssignments: [{ id: 'h' }],
    });
    const error = await deleteEmsDepartment(db, 'org', 'a').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toMatch(/3 people are in it/);
    expect(error.message).toMatch(/a HOD is assigned/);
    expect(error.message).toMatch(/1 record in an open import/);
    expect(error.message).toMatch(/other modules have work linked/);
    expect(tx.department.delete).not.toHaveBeenCalled();
  });
});
