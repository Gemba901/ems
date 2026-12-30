/**
 * Remembers where someone was on a page (a profile, a module's People list) when they opened a person or a module from
 * it, so "Back to the profile", "Back to my profile" or "Back to the list" returns to the same spot: same tab, same
 * scroll, not the top. Kept for this browser tab only, for 30 minutes, and used once.
 */
import { useEffect } from "react";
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

/**
 * Remembers the spot whenever a link this page leads away by is followed (`leaves` says which links count), with the
 * current tab when there is one.
 */
export function useRememberPlace(place: string | null, leaves: (href: string) => boolean, tab?: () => string | undefined) {
  useEffect(() => {
    if (!place) return;
    const onClick = (event: MouseEvent) => {
      const href = (event.target as Element | null)?.closest?.("a[href]")?.getAttribute("href");
      if (href && leaves(href)) rememberPlace(place, window.scrollY, tab?.());
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [place, leaves, tab]);
}

/**
 * Back on the page (`ready` = its content has drawn): scroll to the remembered spot. Twice, as cards that load a
 * moment later push the page down; forgotten only after the second scroll, so a re-run (React's development double
 * run) still finds it.
 */
export function useRestorePlace(place: string | null, ready: boolean) {
  useEffect(() => {
    if (!ready || !place) return;
    const saved = peekPlace(place);
    if (!saved) return;
    const go = () => window.scrollTo({ top: saved.y });
    const first = requestAnimationFrame(go);
    const later = window.setTimeout(() => { go(); takePlace(place); }, 300);
    return () => { cancelAnimationFrame(first); window.clearTimeout(later); };
  }, [place, ready]);
}
