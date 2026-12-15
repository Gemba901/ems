import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from 'db';
import { Role } from '../../common/enum/role.enum';
import { PrismaService } from '../../prisma/prisma.service';
import { tenantTransaction } from '../../prisma/tenant-transaction';
import { SAFE_IMAGE_TYPES } from '../../uploads/upload-policy';
import { EmployeeDirectoryPageDto } from '../dto/ems.dto';
import { employeeListWhere, employeeNameOrder } from '../ems-employee-list';
import { profileCalendarToday } from '../employee-profile-dates';
import { documentExpiry } from './document-expiry';
import { UpdateIdentityDto } from './update-identity.dto';
import { LicenceEligibilityDto, licenceEligibilitySelect, meetsLicenceRequirement } from './licence-eligibility';
import { ACTIVE_EMPLOYMENT_STATUSES } from '../employment-status';

export const identitySelect = {
  id: true, firstName: true, middleName: true, lastName: true, employeeCode: true,
  avatarUrl: true, nationalId: true,
  organization: { select: { timeZone: true } },
  identityStatutory: { select: {
    nationalIdExpiryDate: true, taxPinNumber: true, socialSecurityNumber: true, healthInsuranceNumber: true,
    passportRequired: true, passportNumber: true, passportIssuingCountry: true, passportExpiryDate: true,
    workPermitRequired: true, workPermitNumber: true, workPermitExpiryDate: true,
    policeClearanceSubmitted: true, policeClearanceCertificateNumber: true, policeClearanceIssueDate: true,
    policeClearanceNextDueDate: true, drivingLicenceRequired: true, drivingLicenceNumber: true,
    drivingLicenceClass: true, drivingLicenceExpiryDate: true,
    occupationalLicenceRequired: true, occupationalLicence: true, occupationalLicenceExpiryDate: true,
  } },
} satisfies Prisma.EmployeeSelect;

export type IdentityRecord = Prisma.EmployeeGetPayload<{ select: typeof identitySelect }>;
export interface Viewer { organizationId: string; userId: string; role: Role }

export function requireHr(viewer: Viewer) {
  if (viewer.role !== Role.HR) throw new ForbiddenException('Only HR can manage employee identity details.');
}

export function identityNumber(value: string | null | undefined, reveal: boolean) {
  if (!value) return null;
  if (reveal) return value;
  return value.length <= 4 ? '••••' : '•••• ' + value.slice(-4);
}

function present(employee: IdentityRecord, canEdit: boolean, reveal: boolean) {
  const statutory = employee.identityStatutory;
  const today = profileCalendarToday(employee.organization.timeZone);
  const id = documentExpiry(statutory?.nationalIdExpiryDate, today);
  // Passport and occupational details can predate their requirement flags.
  const passportRequired = statutory?.passportRequired ?? null;
  const passport = documentExpiry(passportRequired === false ? null : statutory?.passportExpiryDate, today);
  const permitRequired = statutory?.workPermitRequired ?? null;
  const permitNumber = permitRequired ? statutory?.workPermitNumber : null;
  const permit = documentExpiry(permitRequired ? statutory?.workPermitExpiryDate : null, today);
  const clearanceSubmitted = statutory?.policeClearanceSubmitted ?? null;
  const clearance = documentExpiry(clearanceSubmitted ? statutory?.policeClearanceNextDueDate : null, today);
  const drivingRequired = statutory?.drivingLicenceRequired ?? null;
  const driving = documentExpiry(drivingRequired ? statutory?.drivingLicenceExpiryDate : null, today);
  const occupationalRequired = statutory?.occupationalLicenceRequired ?? null;
  const occupational = documentExpiry(occupationalRequired === false ? null : statutory?.occupationalLicenceExpiryDate, today);
  const number = (value: string | null | undefined) => identityNumber(value, reveal);
  return {
    employeeId: employee.id,
    employeeName: [employee.firstName, employee.middleName, employee.lastName].filter(Boolean).join(' '),
    employeeCode: employee.employeeCode,
    avatarUrl: employee.avatarUrl,
    nationalId: number(employee.nationalId),
    nationalIdExpiryDate: id.expiry,
    taxPinNumber: number(statutory?.taxPinNumber),
    socialSecurityNumber: number(statutory?.socialSecurityNumber),
    healthInsuranceNumber: number(statutory?.healthInsuranceNumber),
    daysRemaining: id.daysRemaining, status: employee.nationalId ? id.status : 'missing', canEdit,
    passportRequired,
    passportNumber: passportRequired === false ? null : number(statutory?.passportNumber),
    passportIssuingCountry: passportRequired === false ? null : statutory?.passportIssuingCountry ?? null,
    passportExpiryDate: passport.expiry,
    passportDaysRemaining: passport.daysRemaining,
    passportStatus: passportRequired === false ? 'not_required' : passport.status,
    workPermitRequired: permitRequired,
    workPermitNumber: number(permitNumber),
    workPermitExpiryDate: permit.expiry,
    workPermitDaysRemaining: permit.daysRemaining,
    workPermitStatus: permitRequired === false ? 'not_required' : permit.status,
    policeClearanceSubmitted: clearanceSubmitted,
    policeClearanceCertificateNumber: number(clearanceSubmitted ? statutory?.policeClearanceCertificateNumber : null),
    policeClearanceIssueDate: clearanceSubmitted ? statutory?.policeClearanceIssueDate?.toISOString().slice(0, 10) ?? null : null,
    policeClearanceNextDueDate: clearance.expiry,
    policeClearanceDaysRemaining: clearance.daysRemaining,
    policeClearanceStatus: clearance.status,
    drivingLicenceRequired: drivingRequired,
    drivingLicenceNumber: number(drivingRequired ? statutory?.drivingLicenceNumber : null),
    drivingLicenceClass: drivingRequired ? statutory?.drivingLicenceClass ?? null : null,
    drivingLicenceExpiryDate: driving.expiry,
    drivingLicenceDaysRemaining: driving.daysRemaining,
    drivingLicenceStatus: drivingRequired === false ? 'not_required' : driving.status,
    occupationalLicenceRequired: occupationalRequired,
    occupationalLicence: occupationalRequired === false ? null : statutory?.occupationalLicence ?? null,
    occupationalLicenceExpiryDate: occupational.expiry,
    occupationalLicenceDaysRemaining: occupational.daysRemaining,
    occupationalLicenceStatus: occupationalRequired === false ? 'not_required' : occupational.status,
  };
}

async function validateDocumentChanges(
  tx: Prisma.TransactionClient, employeeId: string, patch: Prisma.EmsIdentityStatutoryCreateWithoutEmployeeInput,
  current?: IdentityRecord['identityStatutory'],
) {
  // Even a null field would erase retained details when a document is excluded.
  const passport = patch.passportNumber !== undefined || patch.passportIssuingCountry !== undefined || patch.passportExpiryDate !== undefined;
  const permit = patch.workPermitNumber !== undefined || patch.workPermitExpiryDate !== undefined;
  const policeDates = patch.policeClearanceIssueDate || patch.policeClearanceNextDueDate;
  const clearance = patch.policeClearanceCertificateNumber || policeDates;
  const driving = patch.drivingLicenceNumber !== undefined || patch.drivingLicenceClass !== undefined || patch.drivingLicenceExpiryDate !== undefined;
  const occupational = patch.occupationalLicence !== undefined || patch.occupationalLicenceExpiryDate !== undefined;
  const needsSaved = (passport && patch.passportRequired === undefined)
    || (permit && patch.workPermitRequired === undefined)
    || (clearance && patch.policeClearanceSubmitted === undefined)
    || (driving && patch.drivingLicenceRequired === undefined)
    || (occupational && patch.occupationalLicenceRequired === undefined)
    || (policeDates && (patch.policeClearanceIssueDate === undefined || patch.policeClearanceNextDueDate === undefined));
  const saved = needsSaved && current === undefined ? await tx.emsIdentityStatutory.findUnique({
    where: { employeeId },
    select: { passportRequired: true, workPermitRequired: true, policeClearanceSubmitted: true,
      drivingLicenceRequired: true, occupationalLicenceRequired: true,
      policeClearanceIssueDate: true, policeClearanceNextDueDate: true },
  }) : current;
  const effective = { ...saved, ...patch };
  if (passport && effective.passportRequired === false)
    throw new BadRequestException('Set passport to Required before changing its details.');
  if (permit && effective.workPermitRequired !== true)
    throw new BadRequestException('Set work permit to Required before changing its details.');
  if (clearance && effective.policeClearanceSubmitted !== true)
    throw new BadRequestException('Mark police clearance as submitted before adding certificate details.');
  if (driving && effective.drivingLicenceRequired !== true)
    throw new BadRequestException('Set driving licence to Required before changing its details.');
  if (occupational && effective.occupationalLicenceRequired === false)
    throw new BadRequestException('Set occupational licence to Required before changing its details.');
  if (policeDates && effective.policeClearanceIssueDate && effective.policeClearanceNextDueDate
    && new Date(effective.policeClearanceIssueDate).getTime() > new Date(effective.policeClearanceNextDueDate).getTime())
    throw new BadRequestException('The next police clearance due date must be on or after its issue date.');
}

export async function lockIdentityEmployee(tx: Prisma.TransactionClient, organizationId: string, employeeId: string) {
  // Serialize first-time statutory edits to the same employee, including parallel partial updates.
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Employee"
    WHERE "id" = ${employeeId} AND "organizationId" = ${organizationId} FOR UPDATE`;
  if (!locked.length) throw new NotFoundException('Employee record not found.');
}

export async function prepareIdentityUpdate(
  tx: Prisma.TransactionClient, organizationId: string, employeeId: string, userId: string,
  dto: UpdateIdentityDto, photoFolder: 'avatars' | 'ems-identity-photo',
  current?: IdentityRecord['identityStatutory'],
) {
  const statutory: Prisma.EmsIdentityStatutoryCreateWithoutEmployeeInput = {};
  for (const key of ['nationalIdExpiryDate', 'passportExpiryDate', 'workPermitExpiryDate', 'policeClearanceIssueDate',
    'policeClearanceNextDueDate', 'drivingLicenceExpiryDate', 'occupationalLicenceExpiryDate'] as const) {
    const date = dto[key];
    if (date !== undefined) statutory[key] = date ? new Date(date) : null;
  }
  for (const key of ['taxPinNumber', 'socialSecurityNumber', 'healthInsuranceNumber',
    'passportNumber', 'passportIssuingCountry', 'workPermitNumber', 'policeClearanceCertificateNumber',
    'drivingLicenceNumber', 'drivingLicenceClass', 'occupationalLicence'] as const) {
    if (dto[key] !== undefined) statutory[key] = dto[key]?.trim() || null;
  }
  for (const key of ['passportRequired', 'workPermitRequired', 'policeClearanceSubmitted',
    'drivingLicenceRequired', 'occupationalLicenceRequired'] as const) {
    if (dto[key] !== undefined) statutory[key] = dto[key];
  }
  const data: Prisma.EmployeeUpdateInput = {};
  if (dto.nationalId !== undefined) data.nationalId = dto.nationalId?.trim() || null;
  if (dto.avatarUrl !== undefined) data.avatarUrl = dto.avatarUrl;
  if (Object.keys(statutory).length) data.identityStatutory = { upsert: { create: statutory, update: statutory } };
  if (!Object.keys(data).length) throw new BadRequestException('Choose at least one identity field to update.');
  await validateDocumentChanges(tx, employeeId, statutory, current);
  if (dto.avatarUrl) {
    const asset = await tx.fileAsset.findFirst({
      where: {
        id: dto.avatarUrl.slice('/api/uploads/files/'.length), organizationId, uploadedBy: userId, folder: photoFolder,
        status: 'READY', contentType: { in: [...SAFE_IMAGE_TYPES] },
      },
      select: { id: true },
    });
    if (!asset) throw new BadRequestException('Select a completed profile photo upload.');
  }
  return data;
}

@Injectable()
export class EmsIdentityService {
  constructor(private readonly db: PrismaService) {}

  async listEmployees(viewer: Viewer, query: EmployeeDirectoryPageDto) {
    requireHr(viewer);
    const { organizationId } = viewer;
    const { limit } = query;
    const where = employeeListWhere(organizationId, query);
    return tenantTransaction(this.db, organizationId, async tx => {
      const total = await tx.employee.count({ where });
      const pages = Math.ceil(total / limit);
      const page = Math.min(query.page, Math.max(1, pages));
      const data = total ? await tx.employee.findMany({
        where, orderBy: employeeNameOrder(), skip: (page - 1) * limit, take: limit,
        select: { id: true, firstName: true, middleName: true, lastName: true, employeeCode: true, department: { select: { name: true } } },
      }) : [];
      return { data, pagination: { page, limit, total, pages } };
    });
  }

  async read(viewer: Viewer, employeeId?: string, reveal = false) {
    const { organizationId, userId } = viewer;
    if (employeeId !== undefined) requireHr(viewer);
    const employee = await tenantTransaction(this.db, organizationId, tx => tx.employee.findFirst({
      where: employeeId === undefined ? { organizationId, userId } : { organizationId, id: employeeId },
      select: identitySelect,
    }));
    if (!employee) throw new NotFoundException('Employee record not found.');
    return present(employee, viewer.role === Role.HR, reveal);
  }

  async eligibility(viewer: Viewer, query: LicenceEligibilityDto) {
    const { organizationId, userId, role } = viewer;
    return tenantTransaction(this.db, organizationId, async tx => {
      if (role !== Role.HR) {
        const member = await tx.steeringCommitteeMember.findFirst({
          where: {
            committee: { organizationId, type: 'SAFETY' },
            employee: { organizationId, userId, employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES } },
          },
          select: { employeeId: true },
        });
        if (!member) throw new ForbiddenException('Only HR and current Safety Committee members can check licences.');
      }
      const where = { ...employeeListWhere(organizationId, query), employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES } };
      const total = await tx.employee.count({ where });
      const pages = Math.ceil(total / query.limit);
      const page = Math.min(query.page, Math.max(1, pages));
      const employees = total ? await tx.employee.findMany({
        where, orderBy: employeeNameOrder(), skip: (page - 1) * query.limit, take: query.limit,
        select: {
          id: true, firstName: true, middleName: true, lastName: true, employeeCode: true,
          organization: { select: { timeZone: true } },
          identityStatutory: { select: licenceEligibilitySelect },
        },
      }) : [];
      const today = profileCalendarToday(employees[0]?.organization.timeZone ?? 'UTC');
      return {
        data: employees.map(employee => ({
          id: employee.id, name: [employee.firstName, employee.middleName, employee.lastName].filter(Boolean).join(' '),
          employeeCode: employee.employeeCode,
          eligible: meetsLicenceRequirement(employee.identityStatutory, query, today),
        })),
        pagination: { page, pages, total, limit: query.limit },
      };
    });
  }

  async update(viewer: Viewer, employeeId: string, dto: UpdateIdentityDto) {
    requireHr(viewer);
    const { organizationId, userId } = viewer;
    return tenantTransaction(this.db, organizationId, async tx => {
      await lockIdentityEmployee(tx, organizationId, employeeId);
      const data = await prepareIdentityUpdate(tx, organizationId, employeeId, userId, dto, 'avatars');
      const employee = await tx.employee.update({
        where: { id: employeeId, organizationId }, data, select: identitySelect,
      });
      return present(employee, true, false);
    });
  }
}
