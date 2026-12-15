"use client";

import Link from "next/link";
import { employeeModuleHref, lifecycleModule } from "./lifecycle-modules";
import { profileReturn, withReturn } from "./record-module";

/**
 * Under a detail the employee profile only shows: "Change it in Bio-data & Contacts (every change is logged)."
 * Each module owns its details and is the only place they're edited, so there's one set of checks and one change
 * history. The link remembers the profile section it sits in, so the module page offers "Back to the profile".
 *
 * Usage: <ModuleLink employeeId={id} slug="personal-contact-address" section="identity" />
 */
export function ModuleLink({ employeeId, slug, section }: {
  employeeId: string;
  /** The module's slug, e.g. "personal-contact-address"; its name comes from the life-cycle list. */
  slug: string;
  /** The id of the profile section the link sits in, to scroll back to it. */
  section?: string;
}) {
  const name = lifecycleModule(slug)?.shortTitle ?? "its module";
  const href = employeeModuleHref(employeeId, slug);
  if (!href) return null;
  return (
    <>
      Change it in{" "}
      <Link className="text-primary underline-offset-4 hover:underline" href={withReturn(href, profileReturn(employeeId, section))}
        // Mark this spot in the profile's own address first, so "Back to the profile" lands on this section.
        onClick={() => { if (section) window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${section}`); }}>
        {name}
      </Link>{" "}
      (every change is logged).
    </>
  );
}
