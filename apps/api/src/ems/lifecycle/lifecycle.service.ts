import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from 'db';
import { PrismaService } from 'src/prisma/prisma.service';
import { Role } from 'src/common/enum/role.enum';
import { ACTIVE_EMPLOYMENT_STATUSES } from '../employment-status';
import {
  lifecycleCompletion,
  type CompletionGap,
} from './lifecycle-completion';
import { recordOrigin, type ImportedValues } from './lifecycle-origin';
import { LIFECYCLE_CATALOGUE } from './lifecycle-catalogue';
import { FAMILY_DETAILS_SELECT, PERSONAL_DETAILS_SELECT, everydayName } from './record-modules';

/** What completion and record origin need from an employee. */
export const RECORD_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  middleName: true,
  avatarUrl: true,
  userId: true,
  createdAt: true,
  email: true,
  phone: true,
  whatsappNumber: true,
  // The company's channel decides whether the WhatsApp number or the email is required.
  organization: { select: { communicationChannel: true } },
  employeeCode: true,
  gender: true,
  nationality: true,
  dateOfBirth: true,
  nationalId: true,
  homeAddress: true,
  emergencyContactName: true,
  emergencyContactRelationship: true,
  emergencyContactPhone: true,
  departmentId: true,
  department: { select: { id: true, name: true } },
  plantBranch: true,
  workStation: true,
  section: true,
  subSection: true,
  shift: true,
  jobTitle: true,
  level: true,
  grade: true,
  jobDescription: true,
  beesAccessLevel: true,
  hodName: true,
  hodDesignation: true,
  employmentStatus: true,
  employmentType: true,
  dateJoined: true,
  reportingManagerId: true,
  reportsToBoard: true,
  reportingBody: true,
  reportingManager: { select: { id: true, firstName: true, lastName: true } },
  skillLevel: true,
  trainingNeeded: true,
  emsPersonalDetails: { select: PERSONAL_DETAILS_SELECT },
  emsFamilyDetails: { select: FAMILY_DETAILS_SELECT },
} as const;

/** The import values compared with today's record. */
export const IMPORT_SELECT = {
  id: true,
  rowNumber: true,
  registeredAt: true,
  registeredById: true,
  plantBranchCode: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  whatsappNumber: true,
  mobileNumber: true,
  workEmail: true,
  gender: true,
  nationality: true,
  currentDepartment: true,
  hodName: true,
  hodDesignation: true,
  workArea: true,
  subSection: true,
  jobDesignation: true,
  beesAccessLevel: true,
  shift: true,
  reportingToName: true,
  reportingToEmployeeId: true,
  reportingToBoard: true,
  reportingToBody: true,
  employmentStatus: true,
  employmentType: true,
  batch: {
    select: {
      id: true,
      label: true,
      sourceFileName: true,
      createdAt: true,
      uploadedById: true,
    },
  },
} as const;

const MANAGERS = [Role.SUPER_ADMIN, Role.ADMIN, Role.HR];
type OverviewPerson = Prisma.EmployeeGetPayload<{
  select: typeof RECORD_SELECT;
}>;
const fullName = (p?: { firstName: string; lastName: string } | null) =>
  p ? `${p.firstName} ${p.lastName}`.trim() : null;
const average = (values: number[]) =>
  values.length
    ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length)
    : 0;

@Injectable()
export class EmsLifecycleService {
  constructor(private readonly db: PrismaService) {}

  private async userNames(
    organizationId: string,
    ids: (string | null | undefined)[],
  ) {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    if (!wanted.length) return new Map<string, string>();
    const users = await this.db.user.findMany({
      where: {
        id: { in: wanted },
        organizations: { some: { organizationId } },
      },
      select: { id: true, name: true },
    });
    return new Map(users.map((user) => [user.id, user.name]));
  }

  private sourceOf(employeeId: string, organizationId: string) {
    return this.db.emsOnboardingRecord.findFirst({
      where: {
        employeeId,
        organizationId,
        status: 'REGISTERED',
        batch: { organizationId },
      },
      select: IMPORT_SELECT,
    });
  }

  /** The person's own life cycle: their record's completion, where it came from, and their team. */
  async mine(userId: string, organizationId: string) {
    const emp = await this.db.employee.findFirst({
      where: { userId, organizationId },
      select: RECORD_SELECT,
    });
    if (!emp)
      throw new ForbiddenException(
        'No employee profile linked to your account',
      );
    const source = await this.sourceOf(emp.id, organizationId);
    return {
      employeeId: emp.id,
      // Staff see when HR set the record up, never which import or who.
      setup: {
        setUpOn: source?.registeredAt ?? emp.createdAt,
        fromImport: !!source,
      },
      // The person's own score leaves out HR's own checks (guarantor contacted, result).
      completion: lifecycleCompletion(emp, 'self'),
      origin: recordOrigin(source as ImportedValues | null, emp),
      team: await this.team(emp, organizationId),
    };
  }

  /** HR's view of one person's life cycle, including who imported and registered them. */
  async forEmployee(employeeId: string, organizationId: string) {
    const emp = await this.db.employee.findFirst({
      where: { id: employeeId, organizationId },
      select: RECORD_SELECT,
    });
    if (!emp) throw new NotFoundException('Employee not found');
    const source = await this.sourceOf(emp.id, organizationId);
    const names = await this.userNames(organizationId, [
      source?.batch.uploadedById,
      source?.registeredById,
    ]);
    const person = (id?: string | null) =>
      id ? { id, name: names.get(id) ?? 'A former user' } : null;
    return {
      employeeId: emp.id,
      setup: {
        setUpOn: source?.registeredAt ?? emp.createdAt,
        fromImport: !!source,
        import: source
          ? {
              batchId: source.batch.id,
              recordId: source.id,
              rowNumber: source.rowNumber,
              label: source.batch.label,
              sourceFileName: source.batch.sourceFileName,
              importedAt: source.batch.createdAt,
              importedBy: person(source.batch.uploadedById),
              registeredAt: source.registeredAt,
              registeredBy: person(source.registeredById),
            }
          : null,
      },
      completion: lifecycleCompletion(emp),
      origin: recordOrigin(source as ImportedValues | null, emp),
    };
  }

  /** Manager, teammates (same manager) and direct reports; current staff only. */
  private async team(
    emp: { id: string; reportingManagerId: string | null },
    organizationId: string,
  ) {
    const current = {
      organizationId,
      employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES },
    };
    const select = {
      id: true,
      firstName: true,
      lastName: true,
      jobTitle: true,
      avatarUrl: true,
      email: true,
      reportingManagerId: true,
      department: { select: { name: true } },
      emsPersonalDetails: { select: { preferredName: true } },
    } as const;
    const people = await this.db.employee.findMany({
      where: {
        ...current,
        id: { not: emp.id },
        OR: [
          ...(emp.reportingManagerId
            ? [
                { id: emp.reportingManagerId },
                { reportingManagerId: emp.reportingManagerId },
              ]
            : []),
          { reportingManagerId: emp.id },
        ],
      },
      select,
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 200,
    });
    // Work email only, the company default; phone and personal details stay off.
    return people.map((p) => ({
      id: p.id,
      // Preferred name day to day ("Wanjiku Mwangi"), the legal name otherwise.
      name: everydayName({ ...p, preferredName: p.emsPersonalDetails?.preferredName }),
      jobTitle: p.jobTitle,
      department: p.department?.name ?? null,
      photoUrl: p.avatarUrl,
      workEmail: p.email,
      relation:
        p.id === emp.reportingManagerId
          ? ('MANAGER' as const)
          : p.reportingManagerId === emp.id
            ? ('REPORT' as const)
            : ('TEAMMATE' as const),
    }));
  }

  /**
   * Completion across the company (HR, Admin) or a HOD's department, plus HR's onboarding picture.
   * Current staff only, like the rest of EMS's figures.
   */
  async overview(
    organizationId: string,
    userId: string,
    role: Role | undefined,
  ) {
    const manager = !!role && MANAGERS.includes(role);
    let departmentId: string | null = null;
    if (!manager) {
      if (role !== Role.HOD)
        throw new ForbiddenException(
          'Only HR, Admin or a HOD can see record completeness.',
        );
      const own = await this.db.employee.findFirst({
        where: { userId, organizationId },
        select: { departmentId: true },
      });
      if (!own?.departmentId)
        throw new ForbiddenException('Your profile has no department yet.');
      departmentId = own.departmentId;
    }
    const people = await this.db.employee.findMany({
      where: {
        organizationId,
        employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES },
        ...(departmentId ? { departmentId } : {}),
      },
      select: RECORD_SELECT,
    });
    const scored = people.map((emp) => ({
      emp,
      completion: lifecycleCompletion(emp),
    }));
    const modules = LIFECYCLE_CATALOGUE.filter(
      (module) => module.fields.length > 0,
    ).map((module) => ({
      slug: module.slug,
      average: average(
        scored.map(({ completion }) => completion.groups[module.slug] ?? 0),
      ),
    }));
    const byDepartment = new Map<
      string,
      {
        departmentId: string | null;
        name: string;
        scores: number[];
        requiredMissing: number;
      }
    >();
    for (const { emp, completion } of scored) {
      const key = emp.departmentId ?? 'none';
      const row = byDepartment.get(key) ?? {
        departmentId: emp.departmentId,
        name: emp.department?.name ?? 'No department',
        scores: [],
        requiredMissing: 0,
      };
      row.scores.push(completion.overall);
      if (completion.requiredMissing.length) row.requiredMissing += 1;
      byDepartment.set(key, row);
    }
    const missingCounts = new Map<string, { label: string; count: number }>();
    for (const { completion } of scored)
      for (const gap of completion.requiredMissing) {
        const seen = missingCounts.get(gap.field) ?? {
          label: gap.label,
          count: 0,
        };
        seen.count += 1;
        missingCounts.set(gap.field, seen);
      }
    const completion = {
      people: scored.length,
      average: average(scored.map(({ completion }) => completion.overall)),
      requiredComplete: scored.filter(
        ({ completion }) => !completion.requiredMissing.length,
      ).length,
      requiredMissingByDetail: [...missingCounts.entries()]
        .map(([field, v]) => ({ field, label: v.label, people: v.count }))
        .sort((a, b) => b.people - a.people),
      modules,
      departments: [...byDepartment.values()]
        .map(({ scores, ...row }) => ({
          ...row,
          people: scores.length,
          average: average(scores),
        }))
        .sort((a, b) => a.average - b.average || a.name.localeCompare(b.name)),
      // Everyone in scope, those missing the most required details first, then the lowest records. The page
      // shows the first few as "needs attention" and the rest in a searchable table.
      everyone: scored
        .sort(
          (a, b) =>
            b.completion.requiredMissing.length -
              a.completion.requiredMissing.length ||
            a.completion.overall - b.completion.overall ||
            (fullName(a.emp) ?? '').localeCompare(fullName(b.emp) ?? ''),
        )
        .map(({ emp, completion }) => ({
          id: emp.id,
          name: fullName(emp)!,
          jobTitle: emp.jobTitle ?? null,
          departmentId: emp.departmentId ?? null,
          department: emp.department?.name ?? null,
          overall: completion.overall,
          requiredMissing: completion.requiredMissing.map(
            (gap: CompletionGap) => gap.label,
          ),
        })),
    };
    return {
      scope: manager ? ('company' as const) : ('department' as const),
      completion,
      onboarding: manager
        ? await this.onboarding(organizationId, people)
        : null,
    };
  }

  /** HR's onboarding picture beyond the imports list. */
  private async onboarding(organizationId: string, people: OverviewPerson[]) {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [batches, registeredRecords, departments] = await Promise.all([
      this.db.emsOnboardingBatch.findMany({
        where: { organizationId },
        select: {
          id: true,
          label: true,
          sourceFileName: true,
          status: true,
          createdAt: true,
          uploadedById: true,
          records: { select: { ...IMPORT_SELECT, status: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.db.emsOnboardingRecord.findMany({
        where: {
          organizationId,
          status: 'REGISTERED',
          employeeId: { in: people.map((p) => p.id) },
        },
        select: { ...IMPORT_SELECT, employeeId: true },
      }),
      this.db.department.findMany({
        where: { organizationId },
        select: {
          id: true,
          name: true,
          hodAssignments: { select: { employeeId: true } },
        },
        orderBy: { name: 'asc' },
      }),
    ]);
    const names = await this.userNames(
      organizationId,
      batches.map((batch) => batch.uploadedById),
    );
    const imports = batches.map((batch) => {
      const active = batch.records.filter(
        (record) => record.status !== 'EXCLUDED',
      );
      return {
        id: batch.id,
        label: batch.label,
        sourceFileName: batch.sourceFileName,
        status: batch.status,
        importedAt: batch.createdAt,
        importedBy: batch.uploadedById
          ? (names.get(batch.uploadedById) ?? 'A former user')
          : null,
        records: active.length,
        registered: active.filter((record) => record.status === 'REGISTERED')
          .length,
        supplied: importedShare(active),
      };
    });
    const byEmployee = new Map(
      registeredRecords.map((record) => [record.employeeId, record]),
    );
    return {
      registeredThisMonth: registeredRecords.filter(
        (record) => record.registeredAt && record.registeredAt >= monthStart,
      ).length,
      imports,
      withoutLogin: people.filter((p) => !p.userId).length,
      notFromImport: people.filter((p) => !byEmployee.has(p.id)).length,
      // Onboarding details someone has changed since the import (spelling fixes included).
      changedSinceRegistration: people.filter((p) => {
        const record = byEmployee.get(p.id);
        return (
          !!record &&
          recordOrigin(record as ImportedValues, p).some(
            (detail) => detail.origin === 'CHANGED',
          )
        );
      }).length,
      departmentsWithoutHod: departments
        .filter(
          (department) =>
            !department.hodAssignments.some((hod) => hod.employeeId),
        )
        .map((department) => ({ id: department.id, name: department.name })),
    };
  }
}

/** Share of onboarding details an import supplied across its records (as a percentage). */
export function importedShare(records: ImportedValues[]): number {
  // Level isn't in the import template, so it never counts against an import.
  const total = LIFECYCLE_CATALOGUE[0].fields.filter(
    (detail) => detail.field !== 'level',
  ).length;
  if (!records.length) return 0;
  // Judge each record against a full record, so only whether the import had a value matters.
  const supplied = records.reduce(
    (sum, record) => sum + suppliedDetails(record),
    0,
  );
  return Math.round((supplied / (records.length * total)) * 100);
}

/** How many onboarding details an import record carried. */
export function suppliedDetails(record: ImportedValues): number {
  const full: Record<string, unknown> = {
    firstName: 'x',
    lastName: 'x',
    departmentId: 'x',
    reportingManagerId: 'x',
    ...Object.fromEntries(
      LIFECYCLE_CATALOGUE[0].fields.map((detail) => [detail.field, 'x']),
    ),
  };
  return recordOrigin(record, full).filter(
    (detail) => detail.origin !== 'ADDED',
  ).length;
}
