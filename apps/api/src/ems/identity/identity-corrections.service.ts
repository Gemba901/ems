import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from 'db';
import { Role } from '../../common/enum/role.enum';
import { PrismaService } from '../../prisma/prisma.service';
import { tenantTransaction } from '../../prisma/tenant-transaction';
import { SAFE_IMAGE_TYPES } from '../../uploads/upload-policy';
import { employeeListWhere } from '../ems-employee-list';
import {
  ListIdentityCorrectionsDto,
  ReviewIdentityCorrectionDto,
  SubmitIdentityCorrectionDto,
} from './identity-correction.dto';
import {
  identityNumber,
  identitySelect,
  lockIdentityEmployee,
  prepareIdentityUpdate,
  requireHr,
  type IdentityRecord,
  type Viewer,
} from './identity.service';
import type { UpdateIdentityDto } from './update-identity.dto';

const summarySelect = {
  id: true,
  employeeId: true,
  fields: true,
  status: true,
  createdAt: true,
  acknowledgedAt: true,
  acknowledgerName: true,
  acknowledgementSeconds: true,
  reviewedAt: true,
  reviewerName: true,
  reason: true,
  employee: {
    select: {
      firstName: true,
      middleName: true,
      lastName: true,
      employeeCode: true,
    },
  },
} satisfies Prisma.EmsIdentityCorrectionSelect;
type Summary = Prisma.EmsIdentityCorrectionGetPayload<{
  select: typeof summarySelect;
}>;
type Patch = Record<string, string | boolean | null>;

// The employee's note belongs to the submitted JSON, never to the employee
// patch or the list of fields awaiting approval. Older requests omit it.
function readSubmission(payload: Prisma.JsonValue) {
  const { changeReason = null, ...changes } = payload as UpdateIdentityDto & {
    changeReason?: string;
  };
  return { changes, changeReason };
}

function summary({ employee, ...request }: Summary) {
  return {
    ...request,
    employeeName: [employee.firstName, employee.middleName, employee.lastName]
      .filter(Boolean)
      .join(' '),
    employeeCode: employee.employeeCode,
  };
}

function receipt(createdAt: Date, at: Date, userId: string, name: string) {
  const elapsed = at.getTime() - createdAt.getTime();
  if (elapsed < 0) {
    throw new ConflictException('The request time is ahead of the server clock. Please try again.');
  }
  return {
    acknowledgedAt: at,
    acknowledgedBy: userId,
    acknowledgerName: name,
    acknowledgementSeconds: Math.floor(elapsed / 1000),
  };
}

function currentValue(employee: IdentityRecord, key: string) {
  const value =
    key === 'nationalId' || key === 'avatarUrl'
      ? employee[key]
      : employee.identityStatutory?.[
          key as keyof NonNullable<IdentityRecord['identityStatutory']>
        ];
  return value instanceof Date
    ? value.toISOString().slice(0, 10)
    : (value ?? null);
}

function changedFields(employee: IdentityRecord, proposed: UpdateIdentityDto) {
  const before: Patch = {};
  const changes: Patch = {};
  for (const key of Object.keys(proposed) as (keyof UpdateIdentityDto)[]) {
    const raw = proposed[key];
    if (raw === undefined) continue;
    if (
      key !== 'nationalId' &&
      key !== 'avatarUrl' &&
      !Object.hasOwn(identitySelect.identityStatutory.select, key)
    ) {
      throw new BadRequestException('Choose a field from the identity form.');
    }
    const value = typeof raw === 'string' ? raw.trim() || null : raw;
    const current = currentValue(employee, key);
    if (value === current) continue;
    before[key] = current;
    changes[key] = value;
  }
  if (!Object.keys(changes).length)
    throw new BadRequestException(
      'Change at least one current value before submitting.',
    );
  return { before, changes };
}

const privateNumbers = new Set([
  'nationalId',
  'taxPinNumber',
  'socialSecurityNumber',
  'healthInsuranceNumber',
  'passportNumber',
  'workPermitNumber',
  'policeClearanceCertificateNumber',
  'drivingLicenceNumber',
]);
function presentPatch(values: Prisma.JsonValue, reveal: boolean): Patch {
  return Object.fromEntries(
    Object.entries(values as Patch).map(([key, value]) => [
      key,
      privateNumbers.has(key) && typeof value === 'string'
        ? identityNumber(value, reveal)
        : value,
    ]),
  );
}

@Injectable()
export class EmsIdentityCorrectionsService {
  constructor(private readonly db: PrismaService) {}

  submit(viewer: Viewer, dto: SubmitIdentityCorrectionDto) {
    const { organizationId, userId } = viewer;
    // Both ends of the interval use the API clock, never a client-supplied time.
    const createdAt = new Date();
    return tenantTransaction(this.db, organizationId, async (tx) => {
      const owner = await tx.employee.findFirst({
        where: { organizationId, userId },
        select: { id: true },
      });
      if (!owner)
        throw new NotFoundException('Your employee record could not be found.');
      await lockIdentityEmployee(tx, organizationId, owner.id);
      const employee = await tx.employee.findFirst({
        where: { id: owner.id, organizationId, userId },
        select: identitySelect,
      });
      if (!employee)
        throw new NotFoundException('Your employee record could not be found.');
      const { before, changes } = changedFields(employee, dto.changes);
      const fields = Object.keys(changes);
      await prepareIdentityUpdate(
        tx,
        organizationId,
        employee.id,
        userId,
        changes,
        'ems-identity-photo',
        employee.identityStatutory,
      );
      const proof = await tx.fileAsset.findFirst({
        where: {
          id: dto.proofAssetId,
          organizationId,
          uploadedBy: userId,
          folder: 'ems-identity-proof',
          status: 'READY',
          contentType: { in: ['application/pdf', ...SAFE_IMAGE_TYPES] },
        },
        select: { id: true },
      });
      if (!proof)
        throw new BadRequestException(
          'Attach a completed supporting document from your own uploads.',
        );
      const pending = await tx.emsIdentityCorrection.findFirst({
        where: {
          organizationId,
          employeeId: employee.id,
          status: 'PENDING',
          fields: { hasSome: fields },
        },
        select: { id: true },
      });
      if (pending)
        throw new ConflictException(
          'A correction for one of these fields is already awaiting HR review.',
        );
      const changeReason = dto.changeReason?.trim();
      const created = await tx.emsIdentityCorrection.create({
        data: {
          employeeId: employee.id,
          organizationId,
          submittedBy: userId,
          createdAt,
          proofAssetId: proof.id,
          fields,
          before,
          changes: changeReason ? { ...changes, changeReason } : changes,
        },
        select: summarySelect,
      });
      return summary(created);
    });
  }

  list(viewer: Viewer, query: ListIdentityCorrectionsDto, mine: boolean) {
    if (!mine) requireHr(viewer);
    const { organizationId } = viewer;
    return tenantTransaction(this.db, organizationId, async (tx) => {
      const where: Prisma.EmsIdentityCorrectionWhereInput = {
        organizationId,
        status: query.status,
        employeeId: query.employeeId,
        employee: {
          ...employeeListWhere(organizationId, query),
          ...(mine && { userId: viewer.userId }),
        },
      };
      const total = await tx.emsIdentityCorrection.count({ where });
      const pages = Math.ceil(total / query.limit);
      const page = Math.min(query.page, Math.max(1, pages));
      const rows = total
        ? await tx.emsIdentityCorrection.findMany({
            where,
            select: summarySelect,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: query.limit,
            skip: (page - 1) * query.limit,
          })
        : [];
      return {
        data: rows.map(summary),
        pagination: { page, limit: query.limit, total, pages },
      };
    });
  }

  detail(viewer: Viewer, id: string, reveal: boolean) {
    const { organizationId, userId, role } = viewer;
    return tenantTransaction(this.db, organizationId, async (tx) => {
      const record = await tx.emsIdentityCorrection.findFirst({
        where: {
          id,
          organizationId,
          employee: { organizationId, ...(role !== Role.HR && { userId }) },
        },
        select: {
          ...summarySelect,
          before: true,
          changes: true,
          proofAssetId: true,
          submittedBy: true,
        },
      });
      if (!record) throw new NotFoundException('Correction request not found.');
      const { before, changes: payload, proofAssetId, submittedBy, ...row } = record;
      const { changes, changeReason } = readSubmission(payload);
      const canReview =
        role === Role.HR && row.status === 'PENDING' && submittedBy !== userId;
      return {
        ...summary(row),
        changeReason,
        proofAssetId,
        before: presentPatch(before, reveal),
        changes: presentPatch(changes, reveal),
        canReview,
        canAcknowledge: canReview && !row.acknowledgedAt,
      };
    });
  }

  acknowledge(viewer: Viewer, id: string) {
    requireHr(viewer);
    const { organizationId, userId } = viewer;
    const at = new Date();
    return tenantTransaction(this.db, organizationId, async (tx) => {
      const where = { id, organizationId, employee: { organizationId } };
      const request = await tx.emsIdentityCorrection.findFirst({
        where,
        select: { submittedBy: true, createdAt: true, status: true, acknowledgedAt: true },
      });
      if (!request) throw new NotFoundException('Correction request not found.');
      if (request.submittedBy === userId)
        throw new ForbiddenException('Another HR user must acknowledge your correction.');
      if (request.status !== 'PENDING')
        throw new ConflictException('This correction has already been reviewed.');
      if (!request.acknowledgedAt) {
        const receiver = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: { name: true },
        });
        // Two HR users can respond at once. Only the first receipt is retained.
        await tx.emsIdentityCorrection.updateMany({
          where: { id, organizationId, status: 'PENDING', acknowledgedAt: null },
          data: receipt(request.createdAt, at, userId, receiver.name),
        });
      }
      const result = await tx.emsIdentityCorrection.findFirstOrThrow({
        where,
        select: summarySelect,
      });
      return summary(result);
    });
  }

  review(viewer: Viewer, id: string, dto: ReviewIdentityCorrectionDto) {
    requireHr(viewer);
    const { organizationId, userId } = viewer;
    const reason = dto.reason?.trim() || null;
    if (dto.decision === 'RETURN' && !reason)
      throw new BadRequestException(
        'Tell the employee what they need to correct.',
      );
    return tenantTransaction(this.db, organizationId, async (tx) => {
      const request = await tx.emsIdentityCorrection.findFirst({
        where: { id, organizationId, employee: { organizationId } },
        select: {
          employeeId: true,
          submittedBy: true,
          createdAt: true,
          acknowledgedAt: true,
          fields: true,
          before: true,
          changes: true,
        },
      });
      if (!request)
        throw new NotFoundException('Correction request not found.');
      if (request.submittedBy === userId)
        throw new ForbiddenException(
          'Another HR reviewer must review your correction.',
        );
      await lockIdentityEmployee(tx, organizationId, request.employeeId);
      const reviewer = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { name: true },
      });
      const reviewedAt = new Date();
      // Claim the pending decision in the same transaction as the document write and staged photo promotion.
      const claimed = await tx.emsIdentityCorrection.updateMany({
        where: { id, organizationId, status: 'PENDING' },
        data: {
          status: dto.decision === 'APPROVE' ? 'APPROVED' : 'RETURNED',
          reviewedAt,
          reviewedBy: userId,
          reviewerName: reviewer.name,
          reason,
        },
      });
      if (!claimed.count)
        throw new ConflictException(
          'This correction has already been reviewed.',
        );
      // Direct approval or return also confirms receipt. The guarded update
      // preserves any explicit acknowledgement made before the claim.
      if (!request.acknowledgedAt) {
        await tx.emsIdentityCorrection.updateMany({
          where: { id, organizationId, acknowledgedAt: null },
          data: receipt(request.createdAt, reviewedAt, userId, reviewer.name),
        });
      }
      if (dto.decision === 'APPROVE') {
        const employee = await tx.employee.findFirstOrThrow({
          where: { id: request.employeeId, organizationId },
          select: identitySelect,
        });
        const before = request.before as Patch;
        if (
          request.fields.some(
            (key) => currentValue(employee, key) !== before[key],
          )
        ) {
          throw new ConflictException(
            'The current record has changed. Return this request so the employee can check the new values.',
          );
        }
        const { changes } = readSubmission(request.changes);
        const data = await prepareIdentityUpdate(
          tx,
          organizationId,
          employee.id,
          request.submittedBy,
          changes,
          'ems-identity-photo',
          employee.identityStatutory,
        );
        if (changes.avatarUrl) {
          const promoted = await tx.fileAsset.updateMany({
            where: {
              id: changes.avatarUrl.slice('/api/uploads/files/'.length),
              organizationId,
              uploadedBy: request.submittedBy,
              folder: 'ems-identity-photo',
              status: 'READY',
            },
            data: { folder: 'avatars' },
          });
          if (!promoted.count)
            throw new ConflictException(
              'The requested photo is no longer available for approval.',
            );
        }
        await tx.employee.update({
          where: { id: employee.id, organizationId },
          data,
          select: { id: true },
        });
      }
      const result = await tx.emsIdentityCorrection.findFirstOrThrow({
        where: { id, organizationId },
        select: summarySelect,
      });
      return summary(result);
    });
  }
}
