import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { EmsOnboardingBatchStatus, Prisma } from 'db';
import type { PrismaService } from 'src/prisma/prisma.service';
import {
  cleanDepartmentName,
  departmentImportKey,
  departmentNameIssue,
  departmentNameKey,
} from 'src/departments/department-names';

/**
 * Creating, renaming and deleting departments from EMS → Organisation (Super Admin, Admin and HR).
 * Same name rules and company lock as the core departments service; delete adds EMS's own checks.
 */

const OPEN_IMPORT: { notIn: EmsOnboardingBatchStatus[] } = {
  notIn: ['REGISTERED', 'CANCELLED'],
};

function cleanName(value: unknown) {
  const issue = departmentNameIssue(value);
  if (issue) throw new BadRequestException(issue);
  const name = cleanDepartmentName(value as string);
  if (!departmentImportKey(name))
    throw new BadRequestException(
      'Use a department name with A–Z letters or numbers, so imports can match it.',
    );
  return name;
}

/** One short lock per company for department-name writes, shared with the core departments service. */
function write<T>(
  db: PrismaService,
  organizationId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('department-names'), hashtext(${organizationId}))::text`;
      return work(tx);
    },
    { maxWait: 5000, timeout: 10000 },
  );
}

/** Names that would clash with `name`: the same name, or one imports can't tell apart from it. */
function clash(name: string, others: { name: string }[]) {
  const same = others.find(
    (row) => departmentNameKey(row.name) === departmentNameKey(name),
  );
  if (same) return 'A department with this name already exists.';
  const lookalike = others.find(
    (row) => departmentImportKey(row.name) === departmentImportKey(name),
  );
  if (lookalike)
    return `Imports can't tell "${name}" apart from "${lookalike.name}". Choose a more distinct name.`;
  return null;
}

export async function createEmsDepartment(
  db: PrismaService,
  organizationId: string,
  value: unknown,
) {
  const name = cleanName(value);
  return write(db, organizationId, async (tx) => {
    const others = await tx.department.findMany({
      where: { organizationId },
      select: { name: true },
    });
    const problem = clash(name, others);
    if (problem) throw new ConflictException(problem);
    return tx.department.create({
      data: { name, organizationId },
      select: { id: true, name: true },
    });
  });
}

/**
 * Renames a department. Open imports match departments by name, so their waiting records naming the old name are moved
 * to the new one in the same step. Records already registered, and registered or cancelled imports, keep their history
 * as it was, so "Changed since import" still shows the department each person was imported with.
 */
export async function renameEmsDepartment(
  db: PrismaService,
  organizationId: string,
  id: string,
  value: unknown,
) {
  const name = cleanName(value);
  return write(db, organizationId, async (tx) => {
    const department = await tx.department.findFirst({
      where: { id, organizationId },
      select: { id: true, name: true, isPlatformTeam: true },
    });
    if (!department) throw new NotFoundException('Department not found');
    if (department.isPlatformTeam)
      throw new BadRequestException(
        'This is the BEES platform team and can’t be renamed here.',
      );
    const others = await tx.department.findMany({
      where: { organizationId, id: { not: id } },
      select: { name: true },
    });
    const problem = clash(name, others);
    if (problem) throw new ConflictException(problem);
    const oldKey = departmentImportKey(department.name);
    const open = await tx.emsOnboardingRecord.findMany({
      where: {
        organizationId,
        status: { not: 'REGISTERED' },
        batch: { organizationId, status: OPEN_IMPORT },
        currentDepartment: { not: null },
      },
      select: { id: true, currentDepartment: true },
    });
    const moved = open
      .filter(
        (record) => departmentImportKey(record.currentDepartment!) === oldKey,
      )
      .map((record) => record.id);
    if (moved.length)
      await tx.emsOnboardingRecord.updateMany({
        // Checked again at write time, in case a record was registered after it was read.
        where: { id: { in: moved }, organizationId, status: { not: 'REGISTERED' } },
        data: { currentDepartment: name },
      });
    const renamed = await tx.department.update({
      where: { id },
      data: { name },
      select: { id: true, name: true },
    });
    return { ...renamed, importRecordsUpdated: moved.length };
  });
}

/** Why a department can't be deleted, in plain words; empty when it can. */
export async function departmentDeleteBlockers(
  tx: Prisma.TransactionClient,
  organizationId: string,
  id: string,
) {
  const department = await tx.department.findFirst({
    where: { id, organizationId },
    select: {
      name: true,
      isPlatformTeam: true,
      _count: {
        select: {
          employees: true,
          suggestions: true,
          tasks: true,
          alerts: true,
          kaizens: true,
          activities: true,
          scopedActivities: true,
          sgasMain: true,
          sgasOther: true,
          sgasVerifying: true,
          fiveSAreas: true,
        },
      },
      hodAssignments: {
        where: {
          OR: [
            { employeeId: { not: null } },
            { pendingRecordId: { not: null } },
          ],
        },
        select: { id: true },
      },
    },
  });
  if (!department) throw new NotFoundException('Department not found');
  const reasons: string[] = [];
  const count = department._count;
  if (department.isPlatformTeam) reasons.push('it is the BEES platform team');
  if (count.employees)
    reasons.push(
      `${count.employees} ${count.employees === 1 ? 'person is' : 'people are'} in it (move them first)`,
    );
  if (department.hodAssignments.length)
    reasons.push('a HOD is assigned or waiting to register');
  const key = departmentImportKey(department.name);
  const open = await tx.emsOnboardingRecord.findMany({
    where: {
      organizationId,
      batch: { organizationId, status: OPEN_IMPORT },
      currentDepartment: { not: null },
    },
    select: { currentDepartment: true },
  });
  const named = open.filter(
    (record) => departmentImportKey(record.currentDepartment!) === key,
  ).length;
  if (named)
    reasons.push(
      `${named} record${named === 1 ? '' : 's'} in an open import name it`,
    );
  const linked =
    count.suggestions +
    count.tasks +
    count.alerts +
    count.kaizens +
    count.activities +
    count.scopedActivities +
    count.sgasMain +
    count.sgasOther +
    count.sgasVerifying +
    count.fiveSAreas;
  if (linked)
    reasons.push(
      'other modules have work linked to it (suggestions, tasks, alerts, Kaizen, SGA, 5S or activities)',
    );
  return { name: department.name, reasons };
}

export async function deleteEmsDepartment(
  db: PrismaService,
  organizationId: string,
  id: string,
) {
  return write(db, organizationId, async (tx) => {
    const { name, reasons } = await departmentDeleteBlockers(
      tx,
      organizationId,
      id,
    );
    if (reasons.length)
      throw new ConflictException(
        `“${name}” can’t be deleted: ${reasons.join('; ')}.`,
      );
    await tx.emsDepartmentHod.deleteMany({ where: { departmentId: id } });
    await tx.department.delete({ where: { id } });
    return { id, name };
  });
}
