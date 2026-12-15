export const IDENTITY_EXPIRY_WARNING_DAYS = 30;

/** Both dates are calendar days. The caller supplies today's date in the organisation's time zone. */
export function documentExpiry(date: Date | null | undefined, today: string) {
  const expiry = date?.toISOString().slice(0, 10) ?? null;
  if (!expiry) return { expiry, daysRemaining: null, status: 'missing' as const };
  const daysRemaining = (Date.parse(expiry) - Date.parse(today)) / 86_400_000;
  const status = daysRemaining < 0 ? 'expired' : daysRemaining <= IDENTITY_EXPIRY_WARNING_DAYS ? 'expiring_soon' : 'valid';
  return { expiry, daysRemaining, status } as const;
}
