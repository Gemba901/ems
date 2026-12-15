import { Injectable } from '@nestjs/common';
import { Prisma } from 'db';
import { PrismaService } from '../../prisma/prisma.service';
import { tenantTransaction } from '../../prisma/tenant-transaction';
import { profileCalendarToday } from '../employee-profile-dates';
import { requireHr, type Viewer } from './identity.service';
import {
  identityExpiryLabels,
  identityExpiryRows,
  type IdentityDocumentType,
  type IdentityExpiryAlertsDto,
  type IdentityExpiryStatus,
} from './identity-expiry-alerts';

type Row = {
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  documentType: IdentityDocumentType;
  expiryDate: Date;
  daysRemaining: number;
  status: IdentityExpiryStatus;
};

@Injectable()
export class EmsIdentityExpiryAlertsService {
  constructor(private readonly db: PrismaService) {}

  list(viewer: Viewer, query: IdentityExpiryAlertsDto, mine: boolean) {
    if (!mine) requireHr(viewer);
    const { organizationId, userId } = viewer;
    return tenantTransaction(this.db, organizationId, async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { timeZone: true },
      });
      const today = profileCalendarToday(org.timeZone);
      const base = identityExpiryRows(
        organizationId,
        today,
        mine ? userId : undefined,
      );
      const filters: Prisma.Sql[] = [];
      if (query.status) filters.push(Prisma.sql`status = ${query.status}`);
      for (const term of query.search?.trim().split(/\s+/).filter(Boolean) ??
        []) {
        filters.push(
          Prisma.sql`strpos(lower(concat_ws(' ', "employeeName", "employeeCode")), lower(${term})) > 0`,
        );
      }
      const where = filters.length
        ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}`
        : Prisma.empty;
      // One statement keeps the clamped page and count consistent during HR edits.
      const result = await tx.$queryRaw<
        (Partial<Row> & { total: number; page: number })[]
      >(Prisma.sql`
        WITH alerts AS (
          SELECT * FROM (${base}) AS applicable ${where}
        ), bounds AS (
          SELECT count(*)::int AS total,
                 LEAST(${query.page}::int, GREATEST(1, ceil(count(*)::numeric / ${query.limit}::int)::int)) AS page
            FROM alerts
        )
        SELECT b.total, b.page, entries.*
          FROM bounds AS b
          LEFT JOIN LATERAL (
            SELECT "employeeId", "employeeName", "employeeCode", "documentType", "expiryDate", "daysRemaining", status
              FROM alerts
             ORDER BY "expiryDate", "employeeName", "employeeId", "documentType"
             LIMIT ${query.limit}::int OFFSET (b.page - 1)::bigint * ${query.limit}::int
          ) AS entries ON true
         ORDER BY entries."expiryDate", entries."employeeName", entries."employeeId", entries."documentType"
      `);
      const { total, page } = result[0];
      const data = result
        .filter(
          (row): row is Row & { total: number; page: number } =>
            row.employeeId != null,
        )
        .map(
          ({
            employeeId,
            employeeName,
            employeeCode,
            documentType,
            expiryDate,
            daysRemaining,
            status,
          }) => ({
            employeeId,
            employeeName,
            employeeCode,
            documentType,
            documentLabel: identityExpiryLabels[documentType],
            expiryDate: expiryDate.toISOString().slice(0, 10),
            daysRemaining,
            status,
          }),
        );
      return {
        data,
        pagination: {
          page,
          limit: query.limit,
          pages: Math.ceil(total / query.limit),
          total,
        },
      };
    });
  }
}
