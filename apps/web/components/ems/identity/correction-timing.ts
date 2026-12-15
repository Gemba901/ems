import type { IdentityCorrection } from "@/services/ems-identity.service";

export function acknowledgementDuration(seconds: number | null) {
  if (seconds == null || !Number.isSafeInteger(seconds) || seconds < 0) return null;
  if (seconds === 0) return "0s";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  const remaining = seconds % 60;
  return [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`, remaining && `${remaining}s`]
    .filter(Boolean).join(" ");
}

export function acknowledgementLabel(row: Pick<IdentityCorrection, "status" | "acknowledgedAt" | "acknowledgerName" | "acknowledgementSeconds">) {
  if (!row.acknowledgedAt) return row.status === "PENDING" ? null : "Acknowledgement not recorded";
  const duration = acknowledgementDuration(row.acknowledgementSeconds);
  return `Acknowledged${row.acknowledgerName ? ` by ${row.acknowledgerName}` : ""}${duration ? ` in ${duration}` : ""}`;
}
