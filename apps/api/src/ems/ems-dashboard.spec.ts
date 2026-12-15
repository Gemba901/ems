import type { PrismaService } from 'src/prisma/prisma.service';
import { EmsController } from './ems.controller';
import { calcEmployeeCompletion, EmsService } from './ems.service';

describe('EMS dashboard', () => {
  const prisma = {
    employee: { findMany: jest.fn() },
    department: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
  };
  const service = new EmsService(prisma as unknown as PrismaService);
  const organizationId = 'org-a';

  beforeEach(() => {
    prisma.employee.findMany.mockReset().mockResolvedValue([]);
    prisma.department.findMany.mockReset().mockResolvedValue([]);
    prisma.$queryRaw.mockReset().mockImplementation((query: TemplateStringsArray) => {
      if (query.join('').includes('WITH staff')) return Promise.resolve([{
        total: 0, avgBirthYear: null, avgJoinedSeconds: null, statusCounts: null, genderCounts: null, skillCounts: null,
      }]);
      return Promise.resolve([]);
    });
  });

  it('uses all employees for completion and headcount while limiting priority rows to 20', async () => {
    const department = { id: 'dept-a', name: 'Production' };
    const staff = Array.from({ length: 24 }, (_, index) => ({
      id: String(index), employeeCode: `EMP-${index}`, firstName: 'Test', lastName: `Employee ${index}`,
      departmentId: index < 12 ? department.id : null,
      employmentStatus: index % 2 === 0 ? 'ACTIVE' : 'RESIGNED',
      nationalId: 'private-id', identityStatutory: { taxPinNumber: 'private-pin' },
    }));
    prisma.employee.findMany.mockResolvedValue(staff);
    prisma.department.findMany.mockResolvedValue([department, { id: 'unused', name: 'Other' }]);
    prisma.$queryRaw.mockImplementation((query: TemplateStringsArray) => {
      const sql = query.join('');
      if (sql.includes('WITH staff')) return Promise.resolve([{
        total: 24, avgBirthYear: null, avgJoinedSeconds: null,
        statusCounts: { ACTIVE: 11, PROBATION: 1, RESIGNED: 12 },
        genderCounts: { UNKNOWN: 24 }, skillCounts: { NONE: 24 },
      }]);
      if (sql.includes('FROM "Department"')) return Promise.resolve([{ ...department, totalCount: 12, activeCount: 6 }]);
      if (sql.includes('FROM "SteeringCommittee"')) return Promise.resolve([
        { id: 'c', name: 'Training', type: 'OTHER', memberCount: 6, employeeCount: 24 },
      ]);
      throw Error('Unexpected query');
    });

    const data = await service.getDashboard(organizationId);
    const expectedAverage = Math.round(staff.reduce((sum, employee) => sum + calcEmployeeCompletion(employee).overall, 0) / staff.length);
    expect(data.summary).toMatchObject({ total: 24, activeOrProbation: 12, overallAvg: expectedAverage, recordsNeedingUpdate: 24 });
    expect(data.priorityEmployees).toHaveLength(20);
    expect(data.priorityEmployees.map(row => row.department)).toContainEqual(department);
    expect(data.priorityEmployees.map(row => row.department)).toContain(null);
    expect(data.deptBreakdown).toEqual([{ ...department, totalCount: 12, activeCount: 6, pct: 50 }]);
    expect(data.committeeSummary).toEqual([{ id: 'c', name: 'Training', type: 'OTHER', memberCount: 6, pctOfEmployees: 25 }]);
    expect(JSON.stringify(data)).not.toContain('private-');
    expect(prisma.employee.findMany).toHaveBeenCalledTimes(1);
    const employeeQuery = prisma.employee.findMany.mock.calls[0][0];
    expect(employeeQuery.where).toEqual({ organizationId });
    expect(employeeQuery.select.identityStatutory.select.taxPinNumber).toBe(true);
    expect(employeeQuery.select).not.toHaveProperty('committeeMembers');
    expect(employeeQuery.select).not.toHaveProperty('reportingManager');
    expect(prisma.department.findMany).toHaveBeenCalledWith({ where: { organizationId }, select: { id: true, name: true } });
    for (const [, ...parameters] of prisma.$queryRaw.mock.calls) expect(parameters).toContain(organizationId);
  });

  it('distinguishes missing demographic averages from zero headcount for an empty organisation', async () => {
    const result = await service.getDashboard(organizationId);
    expect(result.summary).toEqual({ total: 0, activeOrProbation: 0, overallAvg: 0, recordsNeedingUpdate: 0, avgAge: null, avgService: null });
    expect(result.deptBreakdown).toEqual([]);
    expect(result.priorityEmployees).toEqual([]);
    expect(result.groupSummary.every(group => group.avgCompletion === 0)).toBe(true);
    expect(result.genderCounts).toEqual({ MALE: 0, FEMALE: 0, OTHER: 0, UNKNOWN: 0 });
    expect(result.skillCounts.NONE).toBe(0);
  });

  it('loads workforce independently while completion cannot be read', async () => {
    prisma.employee.findMany.mockRejectedValue(new Error('Completion unavailable'));
    const workforce = await service.getDashboardWorkforce(organizationId);
    expect(prisma.employee.findMany).not.toHaveBeenCalled();
    expect(prisma.department.findMany).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(workforce.total).toBe(0);
    await expect(service.getDashboardCompletion(organizationId)).rejects.toThrow('Completion unavailable');
    await expect(service.getDashboardDepartments(organizationId)).resolves.toEqual({ deptBreakdown: [] });
    await expect(service.getDashboardCommittees(organizationId)).resolves.toEqual({ committeeSummary: [] });
  });

  it('protects all section routes with the same roles as the legacy dashboard', () => {
    const routes = EmsController.prototype;
    for (const route of [routes.getDashboardWorkforce, routes.getDashboardCompletion, routes.getDashboardDepartments, routes.getDashboardCommittees]) {
      expect(Reflect.getMetadata('roles', route)).toEqual(Reflect.getMetadata('roles', routes.getDashboard));
    }
  });
});
