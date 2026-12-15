import { Prisma } from 'db';
import { Role } from '../../common/enum/role.enum';
import type { PrismaService } from '../../prisma/prisma.service';
import { tenantTransaction } from '../../prisma/tenant-transaction';
import {
  activeEmsWorkspace,
  identityExpiryDates,
  identityExpiryLabels,
  type IdentityDocumentType,
} from './identity-expiry-alerts';

type ExpiryDate = {
  employeeId: string;
  employeeName: string;
  documentType: IdentityDocumentType;
  expiryDate: string;
};

/** Both bounds are inclusive calendar dates in YYYY-MM-DD format. */
export function listIdentityCalendarExpiries(
  db: PrismaService,
  viewer: { organizationId: string; userId: string; roleLevel: string },
  fromDate: string,
  throughDate: string,
) {
  const { organizationId, userId, roleLevel } = viewer;
  if (!userId || !organizationId) return Promise.resolve([]);

  return tenantTransaction(db, organizationId, async (tx) => {
    const workspace = await tx.organization.findFirst({
      where: { id: organizationId, ...activeEmsWorkspace },
      select: { id: true },
    });
    if (!workspace) return [];

    const dates = identityExpiryDates(organizationId, roleLevel === Role.HR ? undefined : userId);
    const rows = await tx.$queryRaw<ExpiryDate[]>(Prisma.sql`
      SELECT "employeeId", "employeeName", "documentType", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate"
        FROM (${dates}) AS applicable
       WHERE "expiryDate" BETWEEN ${fromDate}::date AND ${throughDate}::date
       ORDER BY applicable."expiryDate", "employeeName", "employeeId", "documentType"
    `);
    return rows.map(({ employeeId, employeeName, documentType, expiryDate }) => ({
      id: `ems-expiry:${employeeId}:${documentType}`,
      employeeId,
      employeeName,
      documentType,
      documentLabel: identityExpiryLabels[documentType],
      expiryDate,
    }));
  });
}
