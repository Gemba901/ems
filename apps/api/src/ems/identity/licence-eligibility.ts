import { Transform } from 'class-transformer';
import { IsIn, IsString, Length } from 'class-validator';
import type { Prisma } from 'db';
import { EmployeeDirectoryPageDto } from '../dto/ems.dto';
import { ACTIVE_EMPLOYMENT_STATUSES } from '../employment-status';

export class LicenceEligibilityDto extends EmployeeDirectoryPageDto {
  @IsIn(['driving', 'occupational'])
  kind!: 'driving' | 'occupational';

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(1, 100)
  requirement!: string;
}

export type LicenceRequirement = Pick<LicenceEligibilityDto, 'kind' | 'requirement'>;

export const licenceEligibilitySelect = {
  drivingLicenceRequired: true,
  drivingLicenceNumber: true,
  drivingLicenceClass: true,
  drivingLicenceExpiryDate: true,
  occupationalLicenceRequired: true,
  occupationalLicence: true,
  occupationalLicenceExpiryDate: true,
} satisfies Prisma.EmsIdentityStatutorySelect;

type Credentials = Prisma.EmsIdentityStatutoryGetPayload<{ select: typeof licenceEligibilitySelect }>;

const normalise = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

function matchingLicenceExpiry(credentials: Credentials | null, query: LicenceRequirement): string | null {
  if (!credentials) return null;
  const driving = query.kind === 'driving';
  if (driving && (!credentials.drivingLicenceRequired || !credentials.drivingLicenceNumber?.trim())) return null;
  if (!driving && credentials.occupationalLicenceRequired === false) return null;
  const recorded = driving ? credentials.drivingLicenceClass : credentials.occupationalLicence;
  if (!recorded?.trim() || normalise(recorded) !== normalise(query.requirement)) return null;
  const expiry = driving ? credentials.drivingLicenceExpiryDate : credentials.occupationalLicenceExpiryDate;
  return expiry?.toISOString().slice(0, 10) ?? null;
}

export function meetsLicenceRequirement(credentials: Credentials | null, query: LicenceRequirement, workDate: string) {
  const expiry = matchingLicenceExpiry(credentials, query);
  return expiry !== null && Date.parse(workDate) <= Date.parse(expiry);
}

/** RTM checks the HR-maintained record for an authorised assignee. Pending corrections live separately. */
export async function employeeLicenceValidThrough(
  db: Pick<Prisma.TransactionClient, 'employee'>,
  organizationId: string,
  employeeId: string,
  requirement: LicenceRequirement,
): Promise<string | null> {
  if (!organizationId || !employeeId) return null;
  const employee = await db.employee.findFirst({
    where: { organizationId, id: employeeId, employmentStatus: { in: ACTIVE_EMPLOYMENT_STATUSES } },
    select: { identityStatutory: { select: licenceEligibilitySelect } },
  });
  return matchingLicenceExpiry(employee?.identityStatutory ?? null, requirement);
}

export async function hasEmployeeLicenceForWork(
  db: Pick<Prisma.TransactionClient, 'employee'>,
  organizationId: string,
  employeeId: string,
  requirement: LicenceRequirement,
  workDate: string,
) {
  const expiry = await employeeLicenceValidThrough(db, organizationId, employeeId, requirement);
  return expiry !== null && Date.parse(workDate) <= Date.parse(expiry);
}
