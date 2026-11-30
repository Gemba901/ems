import type { QueryClient } from "@tanstack/react-query";

const origin = `monitoring-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** The initiating tab already invalidates its cache; avoid a second fetch via its channel. */
export function isOwnMonitoringChange(message: unknown): boolean {
  return !!message && typeof message === "object" &&
    "type" in message && message.type === "monitoring-changed" &&
    "origin" in message && message.origin === origin;
}

/** A batch can partially succeed, so call once when verification/return settles. */
export function publishMonitoringChange(
  client: QueryClient,
  organizationId: string | null | undefined,
): void {
  if (!organizationId) return;
  void client.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[1] === organizationId &&
      (queryKey[0] === "lex-intelligence" || queryKey[0] === "lex-execution" ||
        (typeof queryKey[0] === "string" && queryKey[0].startsWith("lex05-"))),
  });
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel("gemba-performance-execution");
    channel.postMessage({ type: "monitoring-changed", organizationId, origin });
    channel.close();
  } catch {
    // Restricted browser contexts still receive the local cache invalidation.
  }
}
