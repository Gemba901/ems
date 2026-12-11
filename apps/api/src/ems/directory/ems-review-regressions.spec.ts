import { EmsDirectoryService } from './ems-directory.service';
import { peopleIndex } from '../onboarding-people-links';
import { EmsStructureSource } from '../../leadership-excellence/organisation-framework/ems/ems-structure.source';
import { EmsCalendarPeopleSource } from '../../leadership-excellence/organisation-framework/ems/ems-calendar-people.source';
import { OrganogramService } from '../../leadership-excellence/organisation-framework/organogram/organogram.service';

const person = (id: string, plantBranch: string) => ({
  id,
  organizationId: 'a',
  firstName: id,
  middleName: null,
  lastName: 'Person',
  employeeCode: id,
  jobTitle: 'Operator',
  departmentId: 'd',
  plantBranch,
  section: null,
  avatarUrl: null,
  employmentStatus: 'ACTIVE',
  shift: null as string | null,
  workStation: null as string | null,
  reportingManagerId: null as string | null,
  reportsToBoard: false,
  reportingBody: null,
  pendingReportingRecordId: null,
});
function fixture(
  people = [person('east', 'Factory (East)'), person('west', 'Factory (West)')],
) {
  const tx = {
    $executeRaw: jest.fn(),
    organization: { findUnique: jest.fn(async () => ({ id: 'a', name: 'A' })) },
    department: {
      findMany: jest.fn(async () => [{ id: 'd', name: 'Production' }]),
      findFirst: jest.fn(async () => ({ id: 'd', name: 'Production' })),
    },
    employee: {
      findMany: jest.fn(async (args) =>
        args.where.userId ? [{ id: args.where.userId }] : people,
      ),
      findFirst: jest.fn(
        async (args) => people.find((p) => p.id === args.where.id) ?? null,
      ),
    },
    emsDepartmentHod: { findMany: jest.fn(async (): Promise<any[]> => []) },
    userOrganization: {
      findUnique: jest.fn(async () => ({
        role: { name: 'EMPLOYEE' },
        organization: { status: 'ACTIVE', modules: ['EMS'], isAdminOrg: false },
      })),
    },
  };
  const directory = new EmsDirectoryService({
    $transaction: (fn) => fn(tx),
  } as never);
  const structure = new EmsStructureSource(directory);
  return {
    people,
    tx,
    directory,
    structure,
    calendar: new EmsCalendarPeopleSource(directory),
    organogram: new OrganogramService(structure, directory),
  };
}

describe('PR 21 reported regressions', () => {
  it('keeps East and West separate and resolves the West employee’s My branch to West', async () => {
    const f = fixture();
    const view = await f.organogram.getView('a', 'west');
    const branches = view.units.filter((u) => u.type === 'BRANCH');
    expect(branches).toHaveLength(2);
    expect(branches.map((b) => [b.branch, b.people.active]).sort()).toEqual([
      ['Factory (East)', 1],
      ['Factory (West)', 1],
    ]);
    expect(view.viewer).toEqual({
      status: 'ASSIGNED',
      branchIds: [branches.find((b) => b.branch === 'Factory (West)')!.id],
    });
  });

  it('makes Calendar branch Select all match each organogram branch headcount, including qualifiers and spelling variants', async () => {
    const f = fixture([
      person('one', 'Head Office'),
      person('two', 'Head-office (Line 1)'),
      person('three', 'head-office'),
      person('four', 'HEAD OFFICE (LINE 1)'),
      { ...person('left', 'Head Office'), employmentStatus: 'RETIRED' },
    ]);
    const chart = await f.structure.getStructure('a');
    const calendar = await f.calendar.read(f.tx as never, 'a');
    const branches = chart.units.filter((u) => u.type === 'BRANCH');
    expect(branches).toHaveLength(2); // No guessed alias between Office and Office (Line 1).
    expect(new Set(calendar.people.map((p) => p.branch))).toEqual(
      new Set(branches.map((b) => b.branch)),
    );
    for (const branch of branches) {
      const selected = calendar.people.filter(
        (p) => p.active && p.branch === branch.branch,
      );
      expect(selected).toHaveLength(branch.people.active);
      expect(selected).toHaveLength(2);
    }
  });

  it.each([null, '', '   ', 'N/A', 'N.A.', 'Not Applicable'])(
    'matches the EMS HOD validator when the saved HOD title becomes %j, then recovers after correction',
    async (jobTitle) => {
      const f = fixture([person('lead', 'Head Office')]);
      f.tx.emsDepartmentHod.findMany.mockImplementation(async () => [
        {
          departmentId: 'd',
          branchKey: 'headoffice',
          branchLabel: 'Head Office',
          employeeId: 'lead',
          employee: f.people[0],
          pendingRecordId: null,
          pendingRecord: null,
          isUnassigned: false,
        },
      ]);
      const state = async () =>
        (await f.structure.getStructure('a')).units.find(
          (u) => u.type === 'DEPARTMENT',
        )!;
      expect((await state()).hodState).toBe('ASSIGNED');
      f.people[0].jobTitle = jobTitle as string;
      const chooser = peopleIndex([
        {
          target: 'employee:lead',
          name: 'lead Person',
          designation: jobTitle ?? '',
          employeeCode: 'lead',
          department: 'Production',
          branch: 'Head Office',
        },
      ]).resolve('employee:lead', 'Department HOD');
      expect(chooser.state).toBe('NEEDS_ATTENTION');
      expect(await state()).toMatchObject({
        hodState: chooser.state,
        lead: null,
      });
      f.people[0].jobTitle = 'Production Manager';
      expect(await state()).toMatchObject({
        hodState: 'ASSIGNED',
        lead: { employeeId: 'lead', basis: 'RECORDED_HOD' },
      });
    },
  );

  it('keeps Needs attention visible for a saved empty HOD scope whose label is missing', async () => {
    const f = fixture([person('lead', 'Head Office')]);
    f.tx.emsDepartmentHod.findMany.mockImplementation(async () => [
      {
        departmentId: 'd',
        branchKey: 'otherplant',
        branchLabel: '',
        employeeId: 'lead',
        employee: f.people[0],
        pendingRecordId: null,
        pendingRecord: null,
        isUnassigned: false,
      },
    ]);
    const chart = await f.structure.getStructure('a');
    const scope = chart.units.find((u) => u.id === 'dept:["d","otherplant"]');
    expect(scope).toMatchObject({
      branch: 'otherplant',
      hodState: 'NEEDS_ATTENTION',
      lead: null,
    });
  });

  it('retains MANAGER work details and the direct manager when only the senior retires', async () => {
    const f = fixture([
      person('senior', 'Office'),
      { ...person('manager', 'Office'), reportingManagerId: 'senior' },
      {
        ...person('worker', 'Office'),
        reportingManagerId: 'manager',
        shift: 'Day',
        workStation: 'Line 1',
      },
    ]);
    const before = await f.directory.getPerson('a', 'manager', 'worker');
    expect(before).toMatchObject({
      tier: 'MANAGER',
      work: { shift: 'Day', workStation: 'Line 1' },
    });
    f.people[0].employmentStatus = 'RETIRED';
    expect(await f.directory.getPerson('a', 'manager', 'worker')).toEqual(
      before,
    );
    // The retired senior and an unrelated employee still have no manager access.
    expect((await f.directory.getPerson('a', 'senior', 'worker')).tier).toBe(
      'BASIC',
    );
    expect((await f.directory.getPerson('a', 'outsider', 'worker')).tier).toBe(
      'BASIC',
    );
  });
});
