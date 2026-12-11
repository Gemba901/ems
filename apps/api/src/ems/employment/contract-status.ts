// Contract days remaining and renewal status from the end date: ACTIVE, EXPIRING_SOON (<= 60 days), EXPIRED, NO_END_DATE. Calculated, never stored.

export const EXPIRING_SOON_DAYS = 60;

export type RenewalStatus = 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'NO_END_DATE';

export type ContractStatus = {
  renewalStatus: RenewalStatus;
  /** Whole days from today to the end date; 0 on the last day, negative once expired, null with no end date. */
  daysRemaining: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar day (UTC) as a day number, so time of day never shifts the count. */
function dayNumber(date: Date): number {
  return Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_MS,
  );
}

export function contractStatus(
  endDate: Date | null | undefined,
  today: Date = new Date(),
): ContractStatus {
  if (!endDate) return { renewalStatus: 'NO_END_DATE', daysRemaining: null };
  const daysRemaining = dayNumber(endDate) - dayNumber(today);
  if (daysRemaining < 0) return { renewalStatus: 'EXPIRED', daysRemaining };
  if (daysRemaining <= EXPIRING_SOON_DAYS)
    return { renewalStatus: 'EXPIRING_SOON', daysRemaining };
  return { renewalStatus: 'ACTIVE', daysRemaining };
}
