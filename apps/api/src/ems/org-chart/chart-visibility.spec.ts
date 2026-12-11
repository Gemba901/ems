import { EmsOrgChartService } from './org-chart.service';
import { Role } from 'src/common/enum/role.enum';
const row = (
  id: string,
  status: string,
  manager: string | null = null,
  departmentId: string | null = null,
) => ({
  id,
  firstName: id,
  lastName: 'Person',
  middleName: null,
  employeeCode: 'E-' + id,
  employmentStatus: status,
  reportingManagerId: manager,
  departmentId,
  plantBranch: null,
  jobTitle: 'Technician',
  reportsToBoard: false,
  reportingBody: null,
  avatarUrl: null,
  shift: 'Private shift',
  phone: 'private phone',
});
describe('chart employment visibility', () => {
  function setup(
    all = [row('one', 'PROBATION', 'two'), row('two', 'SUSPENDED')],
    ownDepartment: string | null = null,
  ) {
    const tx = {
      $executeRaw: jest.fn(),
      employee: {
        findMany: jest.fn(async ({ where }) =>
          where.employmentStatus
            ? all.filter((p) =>
                where.employmentStatus.in.includes(p.employmentStatus),
              )
            : all,
        ),
        findFirst: jest.fn(async () => ({ departmentId: ownDepartment })),
      },
      department: { findMany: jest.fn(async () => []) },
    };
    return {
      tx,
      service: new EmsOrgChartService({
        $transaction: jest.fn((fn) => fn(tx)),
      } as any),
    };
  }
  it.each([undefined, Role.EMPLOYEE, Role.HOD])(
    'keeps %s chart reads current-only and removes precise status and shifts',
    async (role) => {
      const { service } = setup();
      const data = await service.read('company', role);
      expect(data.people).toHaveLength(1);
      expect(data.people[0]).toMatchObject({
        id: 'one',
        status: null,
        employeeCode: null,
        active: true,
        managerId: null,
      });
      expect(data.capabilities).toEqual({
        employmentDetails: false,
        inactivePeople: false,
        reportingIssues: 'none',
      });
      expect(JSON.stringify(data)).not.toMatch(
        /PROBATION|SUSPENDED|Private shift|private phone|MANAGER_INACTIVE/,
      );
      // Reporting problems are HR's to fix: staff (and a HOD without a department) see none.
      expect(data.issues).toEqual([]);
    },
  );
  it("shows a HOD their own department's reporting issues only", async () => {
    const { service, tx } = setup(
      [
        row('a', 'ACTIVE', null, 'stores'),
        row('b', 'ACTIVE', null, 'quality'),
        row('c', 'ACTIVE', 'c', 'stores'),
      ],
      'stores',
    );
    const data = await service.read('company', Role.HOD, 'user-hod');
    expect(tx.employee.findFirst).toHaveBeenCalledWith({
      where: { organizationId: 'company', userId: 'user-hod' },
      select: { departmentId: true },
    });
    expect(data.issues.map((issue) => issue.employeeId).sort()).toEqual([
      'a',
      'c',
    ]);
    expect(data.capabilities.reportingIssues).toBe('department');
  });
  it.each([Role.ADMIN, Role.SUPER_ADMIN, Role.HR, Role.MANAGEMENT])(
    'keeps employment filters for %s without adding shifts or contacts',
    async (role) => {
      const { service } = setup();
      const data = await service.read('company', role);
      expect(data.people.map((p) => p.status)).toEqual([
        'PROBATION',
        'SUSPENDED',
      ]);
      expect(data.capabilities.inactivePeople).toBe(true);
      expect(data.capabilities.reportingIssues).toBe('all');
      expect(data.issues).toContainEqual({
        employeeId: 'one',
        kind: 'MANAGER_INACTIVE',
      });
      expect(data.people.map((p) => p.employeeCode)).toEqual([
        'E-one',
        'E-two',
      ]);
      expect(JSON.stringify(data)).not.toMatch(/Private shift|private phone/);
    },
  );
});
