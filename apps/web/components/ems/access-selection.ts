/**
 * Choosing people for an access decision or change. Plain functions (no React), so they can be tested.
 *
 * - A selection remembers the access revision of each person AS IT WAS WHEN SELECTED. That is what gets sent, so the
 *   server only ever applies a decision to what the Admin reviewed; anyone changed since is skipped.
 * - The server takes at most 200 people per request; bigger selections are sent in batches of 200.
 */
import type { AccessResult } from "@/services/ems-access.service";

/** Most people one access request can name (the API's limit). */
export const ACCESS_BATCH = 200;

export type Picked = ReadonlyMap<string, number>;

/** Splits a list into batches the API accepts. */
export function batches<T>(items: readonly T[], size = ACCESS_BATCH): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += size) out.push(items.slice(start, start + size));
  return out;
}

/**
 * Compares a selection with the latest rows. `ready` = still as selected (sent); `changed` = updated since it was
 * selected (flagged, not sent until selected again); people no longer listed simply drop out.
 */
export function checkPicked(picked: Picked, rows: readonly { employeeId: string; revision: number }[]) {
  const current = new Map(rows.map(row => [row.employeeId, row.revision]));
  const ready = new Map<string, number>(), changed = new Set<string>();
  for (const [id, revision] of picked) {
    if (!current.has(id)) continue;
    if (current.get(id) === revision) ready.set(id, revision); else changed.add(id);
  }
  return { ready, changed };
}

/** Adds or removes one person, keeping the revision shown now. */
export function togglePicked(picked: Picked, row: { employeeId: string; revision: number }, on: boolean) {
  const next = new Map(picked);
  if (on) next.set(row.employeeId, row.revision); else next.delete(row.employeeId);
  return next;
}

/**
 * Sends a selection in batches of 200 and adds the results up. If a batch fails, it stops there and reports what
 * was already saved and how many were not sent, so nobody is decided twice or silently left out.
 */
export async function sendInBatches(
  picked: Picked,
  send: (employeeIds: string[], expectedRevisions: Record<string, number>) => Promise<AccessResult>,
  onProgress?: (sent: number, total: number) => void,
): Promise<{ result: AccessResult; error: string | null; notSent: number }> {
  const result: AccessResult = { changed: 0, changedIds: [], skipped: [] };
  const groups = batches([...picked.entries()]);
  let sent = 0;
  for (const group of groups) {
    try {
      const part = await send(group.map(([id]) => id), Object.fromEntries(group));
      result.changed += part.changed; result.changedIds.push(...part.changedIds); result.skipped.push(...part.skipped);
    } catch (error) {
      return { result, error: error instanceof Error ? error.message : "Saving stopped.", notSent: picked.size - sent };
    }
    sent += group.length;
    onProgress?.(sent, picked.size);
  }
  return { result, error: null, notSent: 0 };
}
