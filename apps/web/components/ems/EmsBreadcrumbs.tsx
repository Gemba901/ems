"use client";

import Link from "next/link";
import { useAuthStore } from "@/store/auth.store";
import { emsNavigation, lifecycleLabel } from "./ems-navigation";

export interface Crumb { label: string; href?: string }

/** Where "EMS" leads for this person: the Dashboard for HR and Admin, My profile for everyone else. */
export function useEmsHome() {
  const role = useAuthStore((state) => state.user?.roleLevel);
  return emsNavigation(role, () => false).homeHref;
}

/** The life-cycle crumb: "Employee life cycle" for HR and Admin, "My records" for everyone else. */
export function useLifecycleCrumb(): Crumb {
  const role = useAuthStore((state) => state.user?.roleLevel);
  return { label: lifecycleLabel(role), href: "/ems/lifecycle" };
}

/**
 * "EMS / Organisation / Stores": the same look as the kit's page-header breadcrumbs, for EMS pages with their own
 * header. EMS always comes first and links home; the last crumb is the current page.
 */
export function EmsBreadcrumbs({ trail }: { trail: Crumb[] }) {
  const home = useEmsHome();
  const crumbs: Crumb[] = [{ label: "EMS", href: home }, ...trail];
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap gap-control text-caption text-muted-foreground">
        {crumbs.map((crumb, i) => (
          <li key={`${crumb.label}-${i}`} className="flex items-center gap-control">
            {i > 0 && <span aria-hidden="true">/</span>}
            {crumb.href && i !== crumbs.length - 1
              ? <Link className="underline underline-offset-4 hover:text-primary" href={crumb.href}>{crumb.label}</Link>
              : <span aria-current={i === crumbs.length - 1 ? "page" : undefined}>{crumb.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** "EMS / My profile" above My profile, for people whose EMS home is the Dashboard; staff land on My profile itself. */
export function MyProfileBreadcrumbs() {
  const home = useEmsHome();
  return home === "/ems/my-profile" ? null : <EmsBreadcrumbs trail={[{ label: "My profile" }]} />;
}
