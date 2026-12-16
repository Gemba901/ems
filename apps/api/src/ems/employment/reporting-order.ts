// Reporting history stays in date order: "current" is always the change with the latest effective date.
// A back-dated change earlier than the latest one would have to rewrite every later row, so it is refused.

const readable = (isoDay: string) =>
  new Date(`${isoDay}T00:00:00.000Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Null when the change may be recorded; otherwise the reason to show. Both dates are YYYY-MM-DD. Same day is allowed. */
export function backdatedReportingProblem(effectiveDate: string, latestEffectiveDate: string | null): string | null {
  if (!latestEffectiveDate || effectiveDate >= latestEffectiveDate) return null;
  return `The latest reporting change took effect on ${readable(latestEffectiveDate)}. Use that date or a later one, so the history stays in order.`;
}
