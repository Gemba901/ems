import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'db';
import { PrismaService } from 'src/prisma/prisma.service';
import { Role } from 'src/common/enum/role.enum';
import { ACTIVE_EMPLOYMENT_STATUSES } from '../employment-status';
import { assertProfileBirthDate } from '../employee-profile-dates';
import { personFullName } from '../onboarding-text';
import { catalogueModule } from './lifecycle-catalogue';
import { moduleCompletion } from './lifecycle-completion';
import { recordOrigin, type ImportedValues } from './lifecycle-origin';
import { IMPORT_SELECT, RECORD_SELECT } from './lifecycle.service';
import {
  cleanFieldValue,
  displayValue,
  everydayName,
  isNa,
  NOT_APPLICABLE,
  logValue,
  recordModule,
  sameValue,
  type ModuleField,
  type RecordModule,
} from './record-modules';

const MANAGERS: Role[] = [Role.SUPER_ADMIN, Role.ADMIN, Role.HR];

export interface Viewer {
  organizationId: string;
  userId: string;
  role?: Role;
}

/** How a person sees a module: HR manages it, the person reads their own, a HOD reads some sections. */
export type ModuleAccess = 'manage' | 'self' | 'hod';

type Person = Prisma.EmployeeGetPayload<{ select: typeof RECORD_SELECT }>;

/** Onboarding's detail for a Module 2 detail, so an untouched imported value says "From import". */
const ONBOARDING_DETAIL: Record<string, string> = {
  firstName: 'fullName',
  middleName: 'fullName',
  lastName: 'fullName',
  phone: 'phone',
  email: 'email',
  gender: 'gender',
  nationality: 'nationality',
};

/** A value as HR edits it: dates as YYYY-MM-DD, phones as "+254 712 345 678", choices by code. */
export function editValue(field: ModuleField, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  // "They don't have one" edits as N/A (the tick box), whatever it reads as on screen.
  if (field.kind === 'none' && isNa(value)) return NOT_APPLICABLE;
  if (field.type === 'choice') return String(value);
  return displayValue(field, value);
}

/** Today's value of a detail on the person's record. */
export function storedValue(field: ModuleField, person: Record<string, unknown>): unknown {
  if (field.store === 'personal') {
    const own = person.emsPersonalDetails as Record<string, unknown> | null | undefined;
    return own?.[field.key] ?? null;
  }
  return person[field.key] ?? null;
}

@Injectable()
export class EmsRecordModulesService {
  constructor(private readonly db: PrismaService) {}

  private module(slug: string) {
    const module = recordModule(slug);
    const counted = catalogueModule(slug);
    if (!module || !counted) throw new NotFoundException('That part of the record has no page yet.');
    return { module, counted };
  }

  /** Who may see this person's module, and how. Throws when nobody should. */
  private async accessFor(module: RecordModule, person: { userId: string | null; departmentId: string | null }, viewer: Viewer): Promise<ModuleAccess> {
    if (viewer.role && MANAGERS.includes(viewer.role)) return 'manage';
    if (person.userId && person.userId === viewer.userId) return 'self';
    if (viewer.role === Role.HOD && module.sections.some((section) => section.hodSees)) {
      const own = await this.db.employee.findFirst({
        where: { userId: viewer.userId, organizationId: viewer.organizationId },
        select: { departmentId: true },
      });
      if (own?.departmentId && own.departmentId === person.departmentId) return 'hod';
    }
    throw new ForbiddenException("You can't see this part of their record.");
  }

  private async person(where: Prisma.EmployeeWhereInput) {
    return this.db.employee.findFirst({ where, select: RECORD_SELECT });
  }

  /** Each detail's latest change (who, when, how), from the change log. */
  private async latestChanges(organizationId: string, employeeId: string, module: RecordModule) {
    const rows = await this.db.emsRecordChange.findMany({
      where: { organizationId, employeeId, module: module.slug },
      orderBy: { createdAt: 'desc' },
      select: { field: true, source: true, changedByName: true, createdAt: true },
      take: 500,
    });
    const latest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) if (!latest.has(row.field)) latest.set(row.field, row);
    return latest;
  }

  private async view(module: RecordModule, person: Person, access: ModuleAccess, organizationId: string) {
    const counted = catalogueModule(module.slug)!;
    const [latest, source] = await Promise.all([
      this.latestChanges(organizationId, person.id, module),
      this.db.emsOnboardingRecord.findFirst({
        where: { employeeId: person.id, organizationId, status: 'REGISTERED', batch: { organizationId } },
        select: IMPORT_SELECT,
      }),
    ]);
    const onboarding = new Map(
      recordOrigin(source as ImportedValues | null, person as unknown as Record<string, unknown>).map((detail) => [detail.field as string, detail.origin]),
    );
    const record = person as unknown as Record<string, unknown>;
    const sections = module.sections
      .filter((section) => access !== 'hod' || section.hodSees)
      .map((section) => ({
        code: section.code,
        title: section.title,
        canEdit: access === 'manage' && module.fields.some((field) => field.section === section.code && field.editable),
        fields: module.fields
          .filter((field) => field.section === section.code)
          .map((field) => {
            const value = storedValue(field, record);
            const change = latest.get(field.key);
            const fromImport = !change && value !== null && onboarding.get(ONBOARDING_DETAIL[field.key]) === 'FROM_SETUP';
            return {
              key: field.key,
              label: field.label,
              type: field.type,
              options: field.options ?? null,
              editable: access === 'manage' && field.editable,
              readOnlyReason: field.editable ? null : (field.readOnlyReason ?? null),
              kind: field.kind,
              noneLabel: field.noneLabel ?? null,
              hint: field.hint ?? null,
              value: editValue(field, value),
              display: displayValue(field, value),
              origin: change
                ? {
                    kind: 'CHANGE' as const,
                    source: change.source,
                    at: change.createdAt,
                    // Staff see when a detail changed, not who changed it.
                    by: access === 'manage' ? change.changedByName : null,
                  }
                : fromImport
                  ? { kind: 'IMPORT' as const, source: 'IMPORT', at: source?.registeredAt ?? null, by: null }
                  : value !== null
                    ? { kind: 'EARLIER' as const, source: null, at: null, by: null }
                    : null,
            };
          }),
      }));
    const completion = moduleCompletion(counted, record);
    return {
      module: { slug: module.slug, number: module.number, title: module.title, shortTitle: module.shortTitle },
      access,
      person: {
        id: person.id,
        legalName: personFullName(person),
        name: everydayName({ ...person, preferredName: person.emsPersonalDetails?.preferredName }),
        employeeCode: access === 'manage' ? person.employeeCode : null,
        jobTitle: person.jobTitle,
        department: person.department?.name ?? null,
        photoUrl: person.avatarUrl,
      },
      // A HOD sees some sections only, so the module's score would mislead them.
      completion: access === 'hod' ? null : completion,
      sections,
    };
  }

  /** GET me/modules/:slug: the person's own module, read-only in Phase 1. */
  async mine(slug: string, viewer: Viewer) {
    const { module } = this.module(slug);
    const person = await this.person({ userId: viewer.userId, organizationId: viewer.organizationId });
    if (!person) throw new ForbiddenException('No employee profile linked to your account');
    return this.view(module, person, 'self', viewer.organizationId);
  }

  /** GET employees/:id/modules/:slug */
  async forEmployee(slug: string, employeeId: string, viewer: Viewer) {
    const { module } = this.module(slug);
    const person = await this.person({ id: employeeId, organizationId: viewer.organizationId });
    if (!person) throw new NotFoundException('Employee not found');
    const access = await this.accessFor(module, person, viewer);
    return this.view(module, person, access, viewer.organizationId);
  }

  /**
   * PATCH employees/:id/modules/:slug/sections/:code (HR, Admin, Super Admin).
   * Saves the section's changed details and logs each one (old → new, who, when) in the same transaction.
   */
  async updateSection(
    slug: string,
    employeeId: string,
    code: string,
    body: { values: Record<string, unknown>; expected: Record<string, unknown> },
    viewer: Viewer,
  ) {
    const { module } = this.module(slug);
    if (!viewer.role || !MANAGERS.includes(viewer.role)) throw new ForbiddenException('Only HR or an Admin can change this.');
    const section = module.sections.find((s) => s.code === code);
    if (!section) throw new NotFoundException('That section is not part of this module.');
    const fields = new Map(module.fields.filter((f) => f.section === code).map((f) => [f.key, f]));
    const keys = Object.keys(body.values ?? {});
    if (!keys.length) throw new BadRequestException('Nothing to save.');
    for (const key of keys) {
      const field = fields.get(key);
      if (!field) throw new BadRequestException(`"${key}" is not a detail of ${section.title}.`);
      if (!field.editable) throw new BadRequestException(`${field.label}: ${field.readOnlyReason ?? 'not changed here.'}`);
      if (!(key in (body.expected ?? {}))) throw new BadRequestException('Reopen the dialog and try again.');
    }

    const [owner, organization] = await Promise.all([
      this.db.user.findFirst({ where: { id: viewer.userId }, select: { name: true } }),
      this.db.organization.findFirst({ where: { id: viewer.organizationId }, select: { timeZone: true } }),
    ]);

    return this.db.$transaction(async (tx) => {
      // One save at a time per person, so two HR users can't both pass the "unchanged since" check.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Employee" WHERE id = ${employeeId} AND "organizationId" = ${viewer.organizationId} FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Employee not found');
      const person = (await tx.employee.findFirst({
        where: { id: employeeId, organizationId: viewer.organizationId },
        select: RECORD_SELECT,
      }))!;
      const record = person as unknown as Record<string, unknown>;

      const stale = keys.filter((key) => {
        const field = fields.get(key)!;
        const expected = body.expected[key];
        return editValue(field, storedValue(field, record)) !== (expected === '' || expected === undefined ? null : expected);
      });
      if (stale.length)
        throw new ConflictException({
          message: 'Someone changed this since you opened it. Close the dialog to see the latest, then make your change again.',
          fields: stale,
        });

      const employeeData: Record<string, unknown> = {};
      const personalData: Record<string, unknown> = {};
      const changes: Prisma.EmsRecordChangeCreateManyInput[] = [];
      for (const key of keys) {
        const field = fields.get(key)!;
        const next = cleanFieldValue(field, body.values[key], person.phone);
        if (field.key === 'dateOfBirth' && next instanceof Date)
          assertProfileBirthDate(next.toISOString().slice(0, 10), organization?.timeZone);
        const before = storedValue(field, record);
        if (sameValue(field, before, next)) continue;
        (field.store === 'personal' ? personalData : employeeData)[key] = next;
        changes.push({
          organizationId: viewer.organizationId,
          employeeId,
          module: module.slug,
          field: key,
          oldValue: logValue(field, before),
          newValue: logValue(field, next),
          source: 'HR_EDIT',
          changedByUserId: viewer.userId,
          changedByName: owner?.name?.slice(0, 200) ?? null,
        });
      }
      if (Object.keys(employeeData).length)
        await tx.employee.update({ where: { id: employeeId, organizationId: viewer.organizationId }, data: employeeData });
      if (Object.keys(personalData).length)
        await tx.emsPersonalDetails.upsert({
          where: { employeeId },
          create: { organizationId: viewer.organizationId, employeeId, ...personalData },
          update: personalData,
        });
      if (changes.length) await tx.emsRecordChange.createMany({ data: changes });
      return { saved: changes.map((change) => change.field) };
    });
  }

  /** GET employees/:id/changes: the record's change log, newest first (HR, Admin, Super Admin). */
  async changes(employeeId: string, viewer: Viewer, slug?: string) {
    if (!viewer.role || !MANAGERS.includes(viewer.role)) throw new ForbiddenException('Only HR or an Admin can see the change history.');
    const exists = await this.db.employee.findFirst({ where: { id: employeeId, organizationId: viewer.organizationId }, select: { id: true } });
    if (!exists) throw new NotFoundException('Employee not found');
    const rows = await this.db.emsRecordChange.findMany({
      where: { organizationId: viewer.organizationId, employeeId, ...(slug ? { module: slug } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, module: true, field: true, oldValue: true, newValue: true, source: true, changedByName: true, createdAt: true },
    });
    const label = (moduleSlug: string, field: string) =>
      recordModule(moduleSlug)?.fields.find((f) => f.key === field)?.label ?? field;
    return rows.map((row) => ({ ...row, label: label(row.module, row.field) }));
  }

  /**
   * GET modules/:slug/people: everyone's score for this module, lowest first (HR: the company's current staff), with
   * each detail's gap count, each department's score and how many changes were saved this week.
   * HODs get this for modules with sections they may see, in a later module.
   */
  async people(slug: string, viewer: Viewer) {
    const { module, counted } = this.module(slug);
    if (!viewer.role || !MANAGERS.includes(viewer.role)) throw new ForbiddenException('Only HR or an Admin can see everyone\'s details.');
    const people = await this.db.employee.findMany({
      where: { organizationId: viewer.organizationId, employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES } },
      select: RECORD_SELECT,
      take: 5000,
    });
    const rows = people.map((person) => {
      const completion = moduleCompletion(counted, person as unknown as Record<string, unknown>);
      return {
        id: person.id,
        name: personFullName(person),
        preferredName: person.emsPersonalDetails?.preferredName ?? null,
        employeeCode: person.employeeCode,
        department: person.department?.name ?? null,
        jobTitle: person.jobTitle,
        photoUrl: person.avatarUrl,
        percent: completion.percent,
        filled: completion.filled,
        total: completion.total,
        missing: completion.gaps.map((gap) => gap.label),
      };
    });
    rows.sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));
    const averageOf = (list: typeof rows) => (list.length ? Math.round(list.reduce((sum, row) => sum + row.percent, 0) / list.length) : 0);
    const gapCounts = new Map<string, number>();
    for (const row of rows) for (const gap of row.missing) gapCounts.set(gap, (gapCounts.get(gap) ?? 0) + 1);
    // Each department's score, lowest first ("No department" last), so HR sees where to start.
    const byDepartment = new Map<string, typeof rows>();
    for (const row of rows) byDepartment.set(row.department ?? '', [...(byDepartment.get(row.department ?? '') ?? []), row]);
    const departments = [...byDepartment.entries()]
      .map(([name, list]) => ({ name: name || null, people: list.length, average: averageOf(list), complete: list.filter((row) => row.percent === 100).length }))
      .sort((a, b) => (a.name === null ? 1 : 0) - (b.name === null ? 1 : 0) || a.average - b.average || (a.name ?? '').localeCompare(b.name ?? ''));
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const changedThisWeek = await this.db.emsRecordChange.count({
      where: { organizationId: viewer.organizationId, module: module.slug, createdAt: { gte: weekAgo } },
    });
    return {
      module: { slug: module.slug, number: module.number, title: module.title, shortTitle: module.shortTitle },
      average: averageOf(rows),
      complete: rows.filter((row) => row.percent === 100).length,
      changedThisWeek,
      // Every counted detail with how many people miss it, most missed first (ties keep the module's order).
      gaps: counted.fields
        .map((field, order) => ({ label: field.label, missing: gapCounts.get(field.label) ?? 0, order }))
        .sort((a, b) => b.missing - a.missing || a.order - b.order)
        .map(({ label, missing }) => ({ label, missing })),
      departments,
      people: rows,
    };
  }
}
