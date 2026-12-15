import { Prisma } from 'db';
import { IsIn, IsOptional } from 'class-validator';
import { EmployeeDirectoryPageDto } from '../dto/ems.dto';
import { ACTIVE_EMPLOYMENT_STATUSES } from '../employment-status';
import { IDENTITY_EXPIRY_WARNING_DAYS } from './document-expiry';

export const identityExpiryLabels = {
  nationalId: 'National ID',
  passport: 'Passport',
  workPermit: 'Work permit',
  policeClearance: 'Police clearance',
  drivingLicence: 'Driving licence',
  occupationalLicence: 'Occupational licence or certificate',
} as const;

export type IdentityDocumentType = keyof typeof identityExpiryLabels;
const expiryStatuses = ['expired', 'due_today', 'expiring_soon'] as const;
export type IdentityExpiryStatus = (typeof expiryStatuses)[number];

export class IdentityExpiryAlertsDto extends EmployeeDirectoryPageDto {
  @IsOptional()
  @IsIn(expiryStatuses)
  status?: IdentityExpiryStatus;
}

export const activeEmsWorkspace = {
  status: 'ACTIVE',
  OR: [{ isAdminOrg: true }, { modules: { has: 'EMS' } }],
} satisfies Prisma.OrganizationWhereInput;

// The calendar and warning windows both use the dates on the current EMS record.
export function identityExpiryDates(
  organizationId: string,
  userId?: string,
): Prisma.Sql {
  return Prisma.sql`
    SELECT e.id AS "employeeId", e."userId" AS "employeeUserId",
           concat_ws(' ', e."firstName", nullif(e."middleName", ''), e."lastName") AS "employeeName",
           e."employeeCode", d.kind AS "documentType", d.due AS "expiryDate"
      FROM "EmsIdentityStatutory" AS i
      JOIN "Employee" AS e ON e.id = i."employeeId"
      CROSS JOIN LATERAL (VALUES
        ('nationalId', CASE WHEN nullif(e."nationalId", '') IS NOT NULL THEN i."nationalIdExpiryDate" END),
        ('passport', CASE WHEN i."passportRequired" IS NOT FALSE THEN i."passportExpiryDate" END),
        ('workPermit', CASE WHEN i."workPermitRequired" THEN i."workPermitExpiryDate" END),
        ('policeClearance', CASE WHEN i."policeClearanceSubmitted" THEN i."policeClearanceNextDueDate" END),
        ('drivingLicence', CASE WHEN i."drivingLicenceRequired" THEN i."drivingLicenceExpiryDate" END),
        ('occupationalLicence', CASE WHEN i."occupationalLicenceRequired" IS NOT FALSE THEN i."occupationalLicenceExpiryDate" END)
      ) AS d(kind, due)
     WHERE e."organizationId" = ${organizationId}
       AND e."employmentStatus"::text IN (${Prisma.join(ACTIVE_EMPLOYMENT_STATUSES)})
       AND d.due IS NOT NULL
       ${userId === undefined ? Prisma.empty : Prisma.sql`AND e."userId" = ${userId}`}
  `;
}

export function identityExpiryRows(
  organizationId: string,
  today: string,
  userId?: string,
): Prisma.Sql {
  return Prisma.sql`
    SELECT dates.*, dates."expiryDate" - day.today AS "daysRemaining",
           CASE WHEN dates."expiryDate" < day.today THEN 'expired'
                WHEN dates."expiryDate" = day.today THEN 'due_today' ELSE 'expiring_soon' END AS status
      FROM (${identityExpiryDates(organizationId, userId)}) dates
      CROSS JOIN (SELECT ${today}::date AS today) AS day
     WHERE dates."expiryDate" <= day.today + ${IDENTITY_EXPIRY_WARNING_DAYS}::int
  `;
}
