import type { QueryClient } from "@tanstack/react-query";

const origin = `development-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function isOwnDevelopmentChange(message: unknown): boolean {
  return (
    !!message &&
    typeof message === "object" &&
    "type" in message &&
    message.type === "development-changed" &&
    "origin" in message &&
    message.origin === origin
  );
}

/** Successful review, acknowledgement, coaching and effectiveness writes refresh reports. */
export function publishDevelopmentChange(
  client: QueryClient,
  organizationId: string | null | undefined,
): void {
  if (!organizationId) return;
  void client.invalidateQueries({
    predicate: ({ queryKey }) =>
      queryKey[1] === organizationId &&
      (queryKey[0] === "lex-intelligence" ||
        (typeof queryKey[0] === "string" && queryKey[0].startsWith("lex06-"))),
  });
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined")
    return;
  try {
    const channel = new BroadcastChannel("gemba-performance-development");
    channel.postMessage({
      type: "development-changed",
      organizationId,
      origin,
    });
    channel.close();
  } catch {
    // The initiating tab still invalidates its cache when channels are unavailable.
  }
}
