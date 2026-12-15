// Labels and badge tones for renewal status, days remaining and JD acknowledgement (plain .ts, tested in apps/web/tests).
import type { StatusTone } from "@/lib/status";
import type { JdStatus, RenewalStatus } from "./employment-types";

export const RENEWAL_LABELS: Record<RenewalStatus, string> = {
  ACTIVE: "Active",
  EXPIRING_SOON: "Expiring soon",
  EXPIRED: "Expired",
  NO_END_DATE: "No end date",
};

const RENEWAL_TONES: Record<RenewalStatus, StatusTone> = {
  ACTIVE: "success",
  EXPIRING_SOON: "warning",
  EXPIRED: "danger",
  NO_END_DATE: "neutral",
};

/** No contract recorded yet: neither a status nor a tone beyond neutral. */
export const renewalLabel = (status: RenewalStatus | null) => (status ? RENEWAL_LABELS[status] : "Not recorded");
export const renewalTone = (status: RenewalStatus | null): StatusTone => (status ? RENEWAL_TONES[status] : "neutral");

/** "45 days left", "Ends today", "Ended 3 days ago"; empty when there's no end date. */
export function daysRemainingLabel(days: number | null): string {
  if (days === null) return "";
  if (days === 0) return "Ends today";
  if (days > 0) return days === 1 ? "1 day left" : `${days} days left`;
  const ago = -days;
  return ago === 1 ? "Ended yesterday" : `Ended ${ago} days ago`;
}

export const JD_STATUS_LABELS: Record<JdStatus, string> = {
  NO_POSITION: "No position",
  NO_JD: "No JD yet",
  NOT_ISSUED: "Not issued",
  PENDING: "Awaiting acknowledgement",
  ACKNOWLEDGED: "Acknowledged",
};

export const JD_STATUS_TONES: Record<JdStatus, StatusTone> = {
  NO_POSITION: "neutral",
  NO_JD: "warning",
  NOT_ISSUED: "warning",
  PENDING: "info",
  ACKNOWLEDGED: "success",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-07" (a calendar day, no time zone) → "7 Dec 2026"; "—" when empty. */
export function calendarDay(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  if (!match) return "—";
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

/** Today as "YYYY-MM-DD" in the viewer's own time zone, for date inputs. */
export function todayInput(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A position's acknowledgement line: "3 of 5 acknowledged", or "No JD yet" before the first version. */
export function acknowledgementSummary(holders: number, notIssued: number, notAcknowledged: number, hasVersion: boolean): string {
  if (!hasVersion) return "No JD yet";
  return `${holders - notIssued - notAcknowledged} of ${holders} acknowledged`;
}
