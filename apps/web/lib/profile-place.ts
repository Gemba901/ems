/**
 * Remembers where someone was on a profile when they opened a module from it, so "Back to the profile" (HR) or
 * "Back to my profile" (staff) returns to the same spot: same tab, same scroll, not the top. Kept for this browser
 * tab only, for 30 minutes, and used once.
 */
const KEY = (place: string) => `ems-profile-place:${place}`;
const KEEP_FOR_MS = 30 * 60 * 1000;

export type Place = { y: number; tab?: string; at: number };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function storage(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null; // storage blocked (private mode, embedded): just don't remember
  }
}

/** Call when leaving the page for a module page. `place` names the page, e.g. an employee id or "my-profile". */
export function rememberPlace(place: string, y: number, tab?: string, store: Store | null = storage(), now = Date.now()) {
  try {
    store?.setItem(KEY(place), JSON.stringify({ y: Math.max(0, Math.round(y)), ...(tab ? { tab } : {}), at: now } satisfies Place));
  } catch {
    /* full or blocked: not worth failing over */
  }
}

/** The remembered place if it's recent, without forgetting it (e.g. to open the right tab first). */
export function peekPlace(place: string, store: Store | null = storage(), now = Date.now()): Place | null {
  try {
    const raw = store?.getItem(KEY(place));
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<Place>;
    return typeof saved.y === "number" && typeof saved.at === "number" && now - saved.at <= KEEP_FOR_MS
      ? { y: saved.y, at: saved.at, ...(typeof saved.tab === "string" ? { tab: saved.tab } : {}) }
      : null;
  } catch {
    return null;
  }
}

/** The remembered place if it's recent; forgets it either way. */
export function takePlace(place: string, store: Store | null = storage(), now = Date.now()): Place | null {
  const saved = peekPlace(place, store, now);
  try {
    store?.removeItem(KEY(place));
  } catch {
    /* blocked: nothing to forget */
  }
  return saved;
}

/** HR's employee profile: the scroll position only (the tab is in the address). */
export const rememberProfilePlace = (employeeId: string, y: number, store?: Store | null, now?: number) =>
  rememberPlace(employeeId, y, undefined, store === undefined ? storage() : store, now);
export const takeProfilePlace = (employeeId: string, store?: Store | null, now?: number) =>
  takePlace(employeeId, store === undefined ? storage() : store, now)?.y ?? null;
