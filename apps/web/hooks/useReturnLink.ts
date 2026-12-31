"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";

/**
 * "← Back to EMS" (or any module) in another module's menu, while you're visiting from there.
 * The module you came from saves where to return (rememberReturn); the menu you land in reads it (useReturnLink).
 * Kept in this tab's session storage, and forgotten once you leave the module you landed in.
 */
const KEY = "bees.returnTo";
const EVENT = "bees:return-to";

export interface ReturnLink { label: string; href: string }

function read(): string | null {
  try { return window.sessionStorage.getItem(KEY); } catch { return null; }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener("storage", onChange); };
}

export function rememberReturn(href: string, label: string) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ href, label }));
    window.dispatchEvent(new Event(EVENT));
  } catch { /* storage off (private window): no back link, nothing else breaks */ }
}

export function forgetReturn() {
  try {
    window.sessionStorage.removeItem(KEY);
    window.dispatchEvent(new Event(EVENT));
  } catch { /* storage off */ }
}

/** Only same-site paths ("/ems/…"), never another site. */
export function parseReturnLink(raw: string | null): ReturnLink | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ReturnLink>;
    if (typeof value.href !== "string" || !value.href.startsWith("/") || value.href.startsWith("//")) return null;
    return { href: value.href, label: typeof value.label === "string" && value.label ? value.label : "Back" };
  } catch {
    return null;
  }
}

// How many menus using this are on screen. Leaving the module unmounts its menu; if no other menu using this takes its
// place, the return link is forgotten. (Counting, rather than forgetting on every unmount, survives React's dev double-mount.)
let mounted = 0;

export function useReturnLink(): ReturnLink | null {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  useEffect(() => {
    mounted += 1;
    return () => {
      mounted -= 1;
      setTimeout(() => { if (mounted === 0) forgetReturn(); }, 0);
    };
  }, []);
  return useMemo(() => parseReturnLink(raw), [raw]);
}
