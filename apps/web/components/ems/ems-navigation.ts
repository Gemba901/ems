/**
 * The EMS menu, decided by role and by the company's switched-on BEES modules.
 * Plain data (no icons or React), so it can be tested; EmsSidebar adds the icons.
 */
import { canViewDepartments, ORG_CHART_PATH } from "./organisation-navigation";

export type EmsNavKey =
  | "dashboard" | "people" | "organisation" | "lifecycle"
  | "profile" | "leave" | "calendar";

export interface EmsNavItem {
  key: EmsNavKey;
  label: string;
  href: string;
  shortLabel?: string;
  exact?: boolean;
}

export interface EmsNavGroup {
  name: string;
  items: EmsNavItem[];
}

/** The life-cycle hub's name for this person: HR and Admin manage everyone's, everyone else only sees their own. */
export function lifecycleLabel(role: string | null | undefined) {
  return canViewDepartments(role) ? "Employee life cycle" : "My records";
}

export function emsNavigation(role: string | null | undefined, hasModule: (key: string) => boolean) {
  // Super Admin, Admin and HR manage employee records; everyone else sees their own items and the chart.
  const manager = canViewDepartments(role);
  const groups: EmsNavGroup[] = [];

  if (manager) {
    groups.push({
      name: "Employee management",
      items: [
        { key: "dashboard", label: "Dashboard", href: "/ems", exact: true },
        { key: "people", label: "People", href: "/ems/employees" },
        { key: "organisation", label: "Organisation", shortLabel: "Org", href: "/ems/organisation" },
        { key: "lifecycle", label: "Employee life cycle", shortLabel: "Life cycle", href: "/ems/lifecycle" },
      ],
    });
  } else if (role) {
    // Everyone can see the organisation chart and their own life-cycle records. Departments stay HR-only until
    // the shared visibility policy decides what staff may see there.
    groups.push({
      name: "Organisation",
      items: [
        { key: "organisation", label: "Organisation chart", shortLabel: "Org chart", href: ORG_CHART_PATH },
      ],
    });
  }

  if (role) {
    groups.push({
      name: "My",
      items: [
        { key: "profile", label: "My profile", shortLabel: "Profile", href: "/ems/my-profile" },
        // Staff only ever see their own life-cycle records, so theirs sits with the other "My" items.
        ...(manager ? [] : [{ key: "lifecycle" as const, label: "My records", shortLabel: "Records", href: "/ems/lifecycle" }]),
        ...(hasModule("LEAVE") ? [{ key: "leave" as const, label: "My leave", shortLabel: "Leave", href: "/leave" }] : []),
        ...(hasModule("CALENDAR") ? [{ key: "calendar" as const, label: "Calendar", href: "/calendar" }] : []),
      ],
    });
  }

  return { groups, homeHref: manager ? "/ems" : "/ems/my-profile" };
}
