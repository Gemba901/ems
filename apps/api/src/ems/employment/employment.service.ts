// Module 4 data access. Every query scoped to request.tenant.organizationId; reporting/department edits also write the dated reporting history.
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, Prisma } from 'db';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { Role } from 'src/common/enum/role.enum';
import { EmsService } from '../ems.service';
import { ACTIVE_EMPLOYMENT_STATUSES, isActiveEmployment } from '../employment-status';
import { isReportingBody, REPORTING_BODIES, reportingBodyLabel } from '../reporting-bodies';
import { retryOnboardingTransaction } from '../onboarding-transaction';
import { companyToday, contractStatus } from './contract-status';
import { backdatedReportingProblem } from './reporting-order';
import { displayJobTitle, holdsPosition, positionKey } from './position-key';
import {
  canManageJobDescriptionsFor,
  employmentPermissions,
  jobDescriptionScope,
  requirePermission,
  type EmploymentViewer,
} from './employment-access';
import type {
  IssueJobDescriptionDto,
  PublishJobDescriptionVersionDto,
  ReportingChangeDto,
  UpdateEmploymentContractDto,
  UpdateEmploymentRoleDto,
} from './dto/employment.dto';

const SERIALIZABLE = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  timeout: 20000,
};

const PERSON_SELECT = {
  id: true,
  firstName: true,
  middleName: true,
  lastName: true,
  employeeCode: true,
  employmentStatus: true,
  employmentType: true,
  dateJoined: true,
  departmentId: true,
  department: { select: { id: true, name: true } },
  jobTitle: true,
  level: true,
  grade: true,
  reportingManagerId: true,
  reportsToBoard: true,
  reportingBody: true,
  reportingManager: { select: { id: true, firstName: true, middleName: true, lastName: true } },
} as const;

type Person = Prisma.EmployeeGetPayload<{ select: typeof PERSON_SELECT }>;

const fullName = (p: { firstName: string; lastName: string; middleName?: string | null }) =>
  [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');

/** "employee:<id>" or a reporting body, as the reporting screens use it. */
function currentReporting(p: Person): { value: string | null; label: string | null } {
  if (p.reportingManager)
    return { value: `employee:${p.reportingManager.id}`, label: fullName(p.reportingManager) };
  if (p.reportsToBoard) return { value: 'BOARD', label: reportingBodyLabel('BOARD') };
  if (p.reportingBody) return { value: p.reportingBody, label: reportingBodyLabel(p.reportingBody) };
  return { value: null, label: null };
}

/** "YYYY-MM-DD" → midnight UTC, the value a @db.Date column holds. */
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDay = (value: Date | null | undefined) => (value ? value.toISOString().slice(0, 10) : null);

/** Where an employee reads and acknowledges their JD (the page shows their own record). */
const JD_ACTION_URL = '/ems/lifecycle/employment-organisation-job';

@Injectable()
export class EmsEmploymentService {
  constructor(
    private readonly db: PrismaService,
    private readonly ems: EmsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** The signed-in person, with their own employee record (needed for self and HOD scope). */
  async viewer(organizationId: string, userId: string, role: Role | undefined): Promise<EmploymentViewer> {
    const own = await this.db.employee.findFirst({
      where: { userId, organizationId },
      select: { id: true, departmentId: true },
    });
    return { organizationId, userId, role, employeeId: own?.id ?? null, departmentId: own?.departmentId ?? null };
  }

  /** Today in the company's time zone, so late-night work in Kenya doesn't count as yesterday. */
  private async today(organizationId: string) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId }, select: { timeZone: true } });
    return companyToday(org?.timeZone);
  }

  private async person(db: Prisma.TransactionClient | PrismaService, organizationId: string, employeeId: string) {
    const person = await db.employee.findFirst({ where: { id: employeeId, organizationId }, select: PERSON_SELECT });
    if (!person) throw new NotFoundException('Employee not found');
    return person;
  }

  // ── Read ────────────────────────────────────────────────────────────────

  /** GET me: your own Module 4 record. */
  async mine(viewer: EmploymentViewer) {
    if (!viewer.employeeId) throw new ForbiddenException('No employee profile linked to your account');
    return this.record(viewer, viewer.employeeId);
  }

  /** One person's Module 4 record: contract, reporting and history, role and their JD. */
  async record(viewer: EmploymentViewer, employeeId: string) {
    const { organizationId } = viewer;
    const person = await this.person(this.db, organizationId, employeeId);
    const can = employmentPermissions(viewer, person);
    requirePermission(can.view, 'You can only see your own record or, as a HOD, your department.');

    const [today, contract, history, jd, issues] = await Promise.all([
      this.today(organizationId),
      this.db.emsEmploymentContract.findFirst({ where: { employeeId, organizationId } }),
      this.db.emsReportingChange.findMany({
        where: { employeeId, organizationId },
        orderBy: [{ effectiveDate: 'desc' }, { changedAt: 'desc' }],
        take: 100,
      }),
      this.positionJobDescription(organizationId, person.departmentId, person.jobTitle),
      this.db.emsJobDescriptionIssue.findMany({
        where: { employeeId, organizationId },
        orderBy: { issuedAt: 'desc' },
        include: { version: { include: { jobDescription: { select: { jobTitle: true } } } } },
      }),
    ]);

    const latest = jd?.versions[0] ?? null;
    const latestIssue = latest ? issues.find((i) => i.versionId === latest.id) ?? null : null;
    return {
      employeeId: person.id,
      name: fullName(person),
      employeeCode: person.employeeCode,
      employmentStatus: person.employmentStatus,
      can,
      /** Today in the company's time zone, the latest allowed effective date. */
      today: isoDay(today),
      contract: {
        employmentType: person.employmentType,
        dateJoined: isoDay(person.dateJoined),
        recorded: !!contract,
        startDate: isoDay(contract?.startDate),
        endDate: isoDay(contract?.endDate),
        // No contract recorded yet: no status rather than "No end date".
        ...(contract ? contractStatus(contract.endDate, today) : { renewalStatus: null, daysRemaining: null }),
      },
      reporting: {
        department: person.department,
        manager: currentReporting(person),
        history: history.map((h) => ({
          id: h.id,
          effectiveDate: isoDay(h.effectiveDate),
          from: { reporting: h.fromReportingLabel, department: h.fromDepartmentName },
          to: { reporting: h.toReportingLabel, department: h.toDepartmentName },
          reason: h.reason,
          changedAt: h.changedAt,
        })),
      },
      role: {
        jobTitle: person.jobTitle,
        level: person.level,
        grade: person.grade,
        jobDescription:
          latest && jd
            ? {
                jobDescriptionId: jd.id,
                versionId: latest.id,
                version: latest.version,
                publishedAt: latest.publishedAt,
                fileUrl: latest.fileUrl,
                fileName: latest.fileName,
                body: latest.body,
                issue: latestIssue
                  ? { id: latestIssue.id, issuedAt: latestIssue.issuedAt, acknowledgedAt: latestIssue.acknowledgedAt }
                  : null,
              }
            : null,
        /** Every version issued to this person, newest first, with acknowledgement. */
        issues: issues.map((i) => ({
          id: i.id,
          jobTitle: i.version.jobDescription.jobTitle,
          version: i.version.version,
          issuedAt: i.issuedAt,
          acknowledgedAt: i.acknowledgedAt,
          current: i.versionId === latest?.id,
        })),
      },
    };
  }

  private async positionJobDescription(organizationId: string, departmentId: string | null, jobTitle: string | null) {
    const key = positionKey(jobTitle);
    if (!departmentId || !key) return null;
    return this.db.emsJobDescription.findUnique({
      where: { organizationId_departmentId_positionKey: { organizationId, departmentId, positionKey: key } },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
  }

  /** GET people: the Module 4 list. HR sees everyone; a HOD their own department. */
  async people(viewer: EmploymentViewer) {
    const { organizationId } = viewer;
    const scope = jobDescriptionScope(viewer);
    const [people, contracts, jds] = await Promise.all([
      this.db.employee.findMany({
        where: { organizationId, ...(scope.departmentId ? { departmentId: scope.departmentId } : {}) },
        select: PERSON_SELECT,
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      this.db.emsEmploymentContract.findMany({
        where: { organizationId },
        select: { employeeId: true, startDate: true, endDate: true },
      }),
      this.db.emsJobDescription.findMany({
        where: { organizationId, ...scope },
        select: {
          departmentId: true,
          positionKey: true,
          versions: {
            orderBy: { version: 'desc' },
            take: 1,
            select: { version: true, issues: { select: { employeeId: true, acknowledgedAt: true } } },
          },
        },
      }),
    ]);
    const contractOf = new Map(contracts.map((c) => [c.employeeId, c]));
    const jdOf = new Map(jds.map((jd) => [`${jd.departmentId}\u0000${jd.positionKey}`, jd.versions[0] ?? null]));
    const today = await this.today(organizationId);

    return people.map((p) => {
      const contract = contractOf.get(p.id);
      const key = positionKey(p.jobTitle);
      // No department or title: no position, so no JD to speak of.
      let jobDescription: 'NO_POSITION' | 'NO_JD' | 'NOT_ISSUED' | 'PENDING' | 'ACKNOWLEDGED' = 'NO_POSITION';
      let jobDescriptionVersion: number | null = null;
      if (p.departmentId && key) {
        const latest = jdOf.get(`${p.departmentId}\u0000${key}`);
        if (!latest) jobDescription = 'NO_JD';
        else {
          jobDescriptionVersion = latest.version;
          const issue = latest.issues.find((i) => i.employeeId === p.id);
          jobDescription = !issue ? 'NOT_ISSUED' : issue.acknowledgedAt ? 'ACKNOWLEDGED' : 'PENDING';
        }
      }
      return {
        employeeId: p.id,
        name: fullName(p),
        employeeCode: p.employeeCode,
        employmentStatus: p.employmentStatus,
        employmentType: p.employmentType,
        department: p.department,
        jobTitle: p.jobTitle,
        level: p.level,
        grade: p.grade,
        manager: currentReporting(p).label,
        contractEndDate: isoDay(contract?.endDate),
        ...(contract ? contractStatus(contract.endDate, today) : { renewalStatus: null, daysRemaining: null }),
        jobDescription,
        jobDescriptionVersion,
      };
    });
  }

  /** GET employees/:id/reporting-options: who this person can report to, and (HR) which departments they can move to. */
  async reportingOptions(viewer: EmploymentViewer, employeeId: string) {
    const { organizationId } = viewer;
    const person = await this.person(this.db, organizationId, employeeId);
    const can = employmentPermissions(viewer, person);
    requirePermission(can.changeManager || can.changeDepartment, 'You cannot change who this person reports to.');
    const [employees, departments] = await Promise.all([
      can.changeManager
        ? this.db.employee.findMany({
            where: { organizationId, id: { not: employeeId }, employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES } },
            select: { id: true, firstName: true, middleName: true, lastName: true, jobTitle: true, department: { select: { name: true } } },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
          })
        : [],
      can.changeDepartment
        ? this.db.department.findMany({ where: { organizationId }, select: { id: true, name: true }, orderBy: { name: 'asc' } })
        : [],
    ]);
    return {
      managers: employees.map((e) => ({
        value: `employee:${e.id}`,
        label: fullName(e),
        jobTitle: e.jobTitle,
        department: e.department?.name ?? null,
      })),
      reportingBodies: can.changeManager ? REPORTING_BODIES.map((b) => ({ value: b.value, label: b.label })) : [],
      departments,
    };
  }

  // ── 4.1 Contract ────────────────────────────────────────────────────────

  async updateContract(viewer: EmploymentViewer, employeeId: string, dto: UpdateEmploymentContractDto) {
    const { organizationId, userId } = viewer;
    const person = await this.person(this.db, organizationId, employeeId);
    requirePermission(employmentPermissions(viewer, person).editContract, 'Only HR can change contract dates.');
    const startDate = day(dto.startDate);
    const endDate = dto.endDate ? day(dto.endDate) : null;
    if (endDate && endDate < startDate) throw new BadRequestException('The end date cannot be before the start date.');
    await this.db.emsEmploymentContract.upsert({
      where: { employeeId },
      create: { organizationId, employeeId, startDate, endDate, updatedByUserId: userId },
      update: { startDate, endDate, updatedByUserId: userId },
    });
    return this.record(viewer, employeeId);
  }

  // ── 4.2 Reporting ───────────────────────────────────────────────────────

  /** Change manager and/or department now, recorded with its effective date. Future dates are not scheduled in v1. */
  async changeReporting(viewer: EmploymentViewer, employeeId: string, dto: ReportingChangeDto) {
    const { organizationId, userId } = viewer;
    if (dto.reporting === undefined && dto.departmentId === undefined)
      throw new BadRequestException('Choose a new manager or department.');
    const effectiveDate = day(dto.effectiveDate);
    if (effectiveDate > (await this.today(organizationId))) throw new BadRequestException('The effective date cannot be in the future.');

    await retryOnboardingTransaction(() =>
      this.db.$transaction(async (tx) => {
        await this.ems.lockReporting(tx, organizationId);
        const person = await this.person(tx, organizationId, employeeId);
        const can = employmentPermissions(viewer, person);
        const before = currentReporting(person);

        const managerChanges = dto.reporting !== undefined && dto.reporting !== before.value;
        const departmentChanges = dto.departmentId !== undefined && dto.departmentId !== person.departmentId;
        if (!managerChanges && !departmentChanges)
          throw new BadRequestException('Nothing changes: this is already the manager and department.');
        if (managerChanges)
          requirePermission(can.changeManager, 'Only HR, or the HOD of this department, can change the manager.');
        if (departmentChanges) requirePermission(can.changeDepartment, 'Only HR can move someone to another department.');

        // Only the latest-dated change can become "current"; refuse one dated before it.
        const latest = await tx.emsReportingChange.findFirst({
          where: { organizationId, employeeId },
          orderBy: { effectiveDate: 'desc' },
          select: { effectiveDate: true },
        });
        const outOfOrder = backdatedReportingProblem(isoDay(effectiveDate)!, isoDay(latest?.effectiveDate));
        if (outOfOrder) throw new BadRequestException(outOfOrder);

        const data: Prisma.EmployeeUncheckedUpdateInput = {};
        let toReporting = before;
        if (managerChanges) {
          const target = dto.reporting!;
          // Same checks as the profile's reporting change: exists in this company, not self, no cycle.
          Object.assign(data, await this.ems.reportingAssignmentData(tx, organizationId, employeeId, target));
          toReporting = isReportingBody(target)
            ? { value: target, label: reportingBodyLabel(target) }
            : { value: target, label: await this.employeeName(tx, organizationId, target.slice('employee:'.length)) };
        }
        let toDepartment = person.department;
        if (departmentChanges) {
          toDepartment = await tx.department.findFirst({
            where: { id: dto.departmentId, organizationId },
            select: { id: true, name: true },
          });
          if (!toDepartment) throw new BadRequestException('Choose a department in this company.');
          data.departmentId = toDepartment.id;
        }

        await tx.employee.update({ where: { id: employeeId, organizationId }, data });
        if (managerChanges) await this.ems.resolvePendingAssignments(tx, organizationId);
        await tx.emsReportingChange.create({
          data: {
            organizationId,
            employeeId,
            fromReporting: managerChanges ? before.value : null,
            fromReportingLabel: managerChanges ? before.label : null,
            toReporting: managerChanges ? toReporting.value : null,
            toReportingLabel: managerChanges ? toReporting.label : null,
            fromDepartmentId: departmentChanges ? person.departmentId : null,
            fromDepartmentName: departmentChanges ? person.department?.name ?? null : null,
            toDepartmentId: departmentChanges ? toDepartment?.id ?? null : null,
            toDepartmentName: departmentChanges ? toDepartment?.name ?? null : null,
            effectiveDate,
            reason: dto.reason || null,
            changedByUserId: userId,
          },
        });
      }, SERIALIZABLE),
    );
    // Moved department: they now hold a different position, so they get its JD.
    if (dto.departmentId !== undefined) await this.issueCurrentJobDescription(viewer, employeeId);
    return this.record(viewer, employeeId);
  }

  private async employeeName(tx: Prisma.TransactionClient, organizationId: string, id: string) {
    const e = await tx.employee.findFirst({
      where: { id, organizationId },
      select: { firstName: true, middleName: true, lastName: true },
    });
    return e ? fullName(e) : null;
  }

  // ── 4.3 Role, level, grade ──────────────────────────────────────────────

  async updateRole(viewer: EmploymentViewer, employeeId: string, dto: UpdateEmploymentRoleDto) {
    const { organizationId } = viewer;
    const person = await this.person(this.db, organizationId, employeeId);
    const can = employmentPermissions(viewer, person);
    requirePermission(can.view, 'You can only see your own record or, as a HOD, your department.');
    const data: Prisma.EmployeeUncheckedUpdateInput = {};
    if (dto.jobTitle !== undefined && displayJobTitle(dto.jobTitle) !== displayJobTitle(person.jobTitle)) {
      requirePermission(can.editJobTitle, 'Only HR can change the job title.');
      data.jobTitle = displayJobTitle(dto.jobTitle);
    }
    for (const field of ['level', 'grade'] as const) {
      const value = dto[field];
      if (value === undefined || (value || null) === person[field]) continue;
      requirePermission(can.editLevelGrade, 'Only HR, or the HOD of this department, can change level and grade.');
      data[field] = value || null;
    }
    if (Object.keys(data).length) await this.db.employee.update({ where: { id: employeeId, organizationId }, data });
    // New job title: a different position, so they get its JD.
    if (data.jobTitle !== undefined) await this.issueCurrentJobDescription(viewer, employeeId);
    return this.record(viewer, employeeId);
  }

  // ── 4.3 Job description library ─────────────────────────────────────────

  /**
   * Positions in scope (HR: all departments, HOD: their own): every department + title held by an
   * active employee, and every position with a JD. Latest version and who hasn't acknowledged it.
   */
  async jobDescriptions(viewer: EmploymentViewer) {
    const { organizationId } = viewer;
    const scope = jobDescriptionScope(viewer);
    const [people, jds, departments] = await Promise.all([
      this.db.employee.findMany({
        where: {
          organizationId,
          employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES },
          departmentId: scope.departmentId ?? { not: null },
        },
        select: { id: true, firstName: true, middleName: true, lastName: true, employeeCode: true, departmentId: true, jobTitle: true },
      }),
      this.db.emsJobDescription.findMany({
        where: { organizationId, ...scope },
        include: {
          versions: {
            orderBy: { version: 'desc' },
            include: { issues: { select: { employeeId: true, acknowledgedAt: true, issuedAt: true } } },
          },
        },
      }),
      this.db.department.findMany({
        where: { organizationId, ...(scope.departmentId ? { id: scope.departmentId } : {}) },
        select: { id: true, name: true },
      }),
    ]);
    const departmentName = new Map(departments.map((d) => [d.id, d.name]));

    type Position = { departmentId: string; positionKey: string; jobTitle: string };
    const positions = new Map<string, Position>();
    const keyOf = (departmentId: string, key: string) => `${departmentId}\u0000${key}`;
    for (const jd of jds) positions.set(keyOf(jd.departmentId, jd.positionKey), jd);
    for (const p of people) {
      const key = positionKey(p.jobTitle);
      if (!p.departmentId || !key) continue;
      const k = keyOf(p.departmentId, key);
      if (!positions.has(k)) positions.set(k, { departmentId: p.departmentId, positionKey: key, jobTitle: displayJobTitle(p.jobTitle) });
    }

    return [...positions.values()]
      .map((position) => {
        const jd = jds.find((j) => j.departmentId === position.departmentId && j.positionKey === position.positionKey);
        const latest = jd?.versions[0] ?? null;
        const holders = people.filter((p) => holdsPosition(p, position));
        const issueOf = (id: string) => latest?.issues.find((i) => i.employeeId === id);
        return {
          jobDescriptionId: jd?.id ?? null,
          departmentId: position.departmentId,
          departmentName: departmentName.get(position.departmentId) ?? null,
          jobTitle: position.jobTitle,
          holderCount: holders.length,
          latestVersion: latest
            ? {
                id: latest.id,
                version: latest.version,
                publishedAt: latest.publishedAt,
                fileUrl: latest.fileUrl,
                fileName: latest.fileName,
                body: latest.body,
              }
            : null,
          versions: (jd?.versions ?? []).map((v) => ({
            id: v.id,
            version: v.version,
            publishedAt: v.publishedAt,
            fileUrl: v.fileUrl,
            fileName: v.fileName,
          })),
          holders: holders.map((p) => {
            const issue = issueOf(p.id);
            return {
              employeeId: p.id,
              name: fullName(p),
              employeeCode: p.employeeCode,
              issuedAt: issue?.issuedAt ?? null,
              acknowledgedAt: issue?.acknowledgedAt ?? null,
            };
          }),
          notIssued: latest ? holders.filter((p) => !issueOf(p.id)).length : 0,
          notAcknowledged: latest ? holders.filter((p) => issueOf(p.id) && !issueOf(p.id)!.acknowledgedAt).length : 0,
        };
      })
      .sort((a, b) => (a.departmentName ?? '').localeCompare(b.departmentName ?? '') || a.jobTitle.localeCompare(b.jobTitle));
  }

  /** Publish the next version of a position's JD (creating the JD on first publish). */
  async publishJobDescriptionVersion(viewer: EmploymentViewer, dto: PublishJobDescriptionVersionDto) {
    const { organizationId, userId } = viewer;
    const hasFile = !!dto.fileUrl;
    const hasText = !!dto.body;
    if (hasFile === hasText) throw new BadRequestException('Upload a file or type the job description, not both.');
    requirePermission(
      canManageJobDescriptionsFor(viewer, dto.departmentId),
      'Only HR, or the HOD of this department, can publish its job descriptions.',
    );
    const key = positionKey(dto.jobTitle);
    if (!key) throw new BadRequestException('Job title is required.');

    const published = await retryOnboardingTransaction(() =>
      this.db.$transaction(async (tx) => {
        const department = await tx.department.findFirst({
          where: { id: dto.departmentId, organizationId },
          select: { id: true },
        });
        if (!department) throw new BadRequestException('Choose a department in this company.');
        const jd = await tx.emsJobDescription.upsert({
          where: { organizationId_departmentId_positionKey: { organizationId, departmentId: dto.departmentId, positionKey: key } },
          create: { organizationId, departmentId: dto.departmentId, positionKey: key, jobTitle: displayJobTitle(dto.jobTitle) },
          update: {},
        });
        const last = await tx.emsJobDescriptionVersion.findFirst({
          where: { jobDescriptionId: jd.id },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        return tx.emsJobDescriptionVersion.create({
          data: {
            organizationId,
            jobDescriptionId: jd.id,
            version: (last?.version ?? 0) + 1,
            fileUrl: hasFile ? dto.fileUrl : null,
            fileName: hasFile ? dto.fileName || null : null,
            body: hasText ? dto.body : null,
            publishedByUserId: userId,
          },
          select: { id: true, version: true, jobDescriptionId: true, publishedAt: true },
        });
      }, SERIALIZABLE),
    );
    // Publishing issues it: everyone active in the position is asked to read and acknowledge it.
    const holders = await this.activeHolders(organizationId, { departmentId: dto.departmentId, positionKey: key });
    const { issued } = await this.issueVersion(viewer, published.id, displayJobTitle(dto.jobTitle), holders);
    return { ...published, issued };
  }

  /** Issue a version to named people in the position, or to everyone in it who doesn't have it yet. */
  async issueJobDescription(viewer: EmploymentViewer, versionId: string, dto: IssueJobDescriptionDto) {
    const { organizationId } = viewer;
    const version = await this.db.emsJobDescriptionVersion.findFirst({
      where: { id: versionId, organizationId },
      include: { jobDescription: true },
    });
    if (!version) throw new NotFoundException('Job description version not found');
    const position = version.jobDescription;
    requirePermission(
      canManageJobDescriptionsFor(viewer, position.departmentId),
      'Only HR, or the HOD of this department, can issue its job descriptions.',
    );

    const holderIds = new Set(await this.activeHolders(organizationId, position));
    const requested = dto.employeeIds ? [...new Set(dto.employeeIds)] : [...holderIds];
    if (requested.some((id) => !holderIds.has(id)))
      throw new BadRequestException('A job description can only be issued to active people in that position.');
    return this.issueVersion(viewer, versionId, position.jobTitle, requested);
  }

  /** Active people whose department and job title make them holders of this position. */
  private async activeHolders(organizationId: string, position: { departmentId: string; positionKey: string }) {
    const people = await this.db.employee.findMany({
      where: { organizationId, departmentId: position.departmentId, employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES } },
      select: { id: true, departmentId: true, jobTitle: true },
    });
    return people.filter((p) => holdsPosition(p, position)).map((p) => p.id);
  }

  /**
   * Issue a version to these people (skipping anyone who already has it) and tell each newly issued
   * person, as ACTION_REQUIRED, that they need to read and acknowledge it.
   */
  private async issueVersion(viewer: EmploymentViewer, versionId: string, jobTitle: string, employeeIds: string[]) {
    const { organizationId, userId } = viewer;
    const already = new Set(
      (
        await this.db.emsJobDescriptionIssue.findMany({
          where: { versionId, employeeId: { in: employeeIds } },
          select: { employeeId: true },
        })
      ).map((i) => i.employeeId),
    );
    const toIssue = employeeIds.filter((id) => !already.has(id));
    if (!toIssue.length) return { issued: 0, alreadyIssued: employeeIds.length };

    await this.db.emsJobDescriptionIssue.createMany({
      data: toIssue.map((employeeId) => ({ organizationId, versionId, employeeId, issuedByUserId: userId })),
      skipDuplicates: true,
    });
    const issues = await this.db.emsJobDescriptionIssue.findMany({
      where: { versionId, employeeId: { in: toIssue } },
      select: { id: true, employeeId: true, version: { select: { version: true } } },
    });
    try {
      await this.notifications.createMany(
        issues.map((i) => ({
          employeeId: i.employeeId,
          type: NotificationType.ACTION_REQUIRED,
          module: 'EMS',
          title: 'Please read your job description',
          message:
            i.version.version > 1
              ? `Your job description for ${jobTitle} has been updated (version ${i.version.version}). Please read it and acknowledge it.`
              : `Your job description for ${jobTitle} is ready. Please read it and acknowledge it.`,
          actionUrl: JD_ACTION_URL,
          metadata: { kind: 'JOB_DESCRIPTION_ISSUED', issueId: i.id, versionId },
        })),
      );
    } catch {
      // The issue is recorded either way; a failed alert must not undo it (it still shows on their record).
    }
    return { issued: toIssue.length, alreadyIssued: employeeIds.length - toIssue.length };
  }

  /** After a move into a new position: issue that position's latest JD to the person, if there is one. */
  private async issueCurrentJobDescription(viewer: EmploymentViewer, employeeId: string) {
    const { organizationId } = viewer;
    const person = await this.db.employee.findFirst({
      where: { id: employeeId, organizationId },
      select: { departmentId: true, jobTitle: true, employmentStatus: true },
    });
    if (!person?.departmentId || !isActiveEmployment(person.employmentStatus)) return;
    const key = positionKey(person.jobTitle);
    if (!key) return;
    const latest = await this.db.emsJobDescriptionVersion.findFirst({
      where: { organizationId, jobDescription: { departmentId: person.departmentId, positionKey: key } },
      orderBy: { version: 'desc' },
      select: { id: true, jobDescription: { select: { jobTitle: true } } },
    });
    if (latest) await this.issueVersion(viewer, latest.id, latest.jobDescription.jobTitle, [employeeId]);
  }

  /** "I've read and accept this": only the person it was issued to, once. */
  async acknowledge(viewer: EmploymentViewer, issueId: string) {
    const { organizationId } = viewer;
    const issue = await this.db.emsJobDescriptionIssue.findFirst({ where: { id: issueId, organizationId } });
    if (!issue || !viewer.employeeId || issue.employeeId !== viewer.employeeId)
      throw new NotFoundException('Job description not found');
    await this.db.emsJobDescriptionIssue.updateMany({
      where: { id: issueId, organizationId, acknowledgedAt: null },
      data: { acknowledgedAt: new Date() },
    });
    return this.mine(viewer);
  }
}
