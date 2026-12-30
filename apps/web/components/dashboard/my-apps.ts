import {
  Activity,
  CalendarCheck,
  CalendarDays,
  ChartSpline,
  CirclePlay,
  ClipboardCheck,
  Compass,
  Factory,
  IdCard,
  Lightbulb,
  ListChecks,
  Network,
  Target,
  TrendingUp,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

/** The six BEES pillars, named as in Strategic Direction 01.02, in dashboard order. */
export const PILLARS = [
  { code: "LEX", name: "Leadership Excellence" },
  { code: "PEX", name: "People Excellence" },
  { code: "OPX", name: "Operational Excellence" },
  { code: "CMX", name: "Customer & Market Excellence" },
  { code: "FPEX", name: "Financial Performance Excellence" },
  { code: "SGEX", name: "Sustainability & Governance Excellence" },
] as const;
export type PillarCode = (typeof PILLARS)[number]["code"];

export interface AppEntry {
  id: string;
  /** Organisation module that must be enabled for the app to show. */
  module: string;
  pillar: PillarCode;
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
}

const LEX = "/leadership-excellence";
// Labels and links match LEX_AREAS in leadership-excellence/lex-navigation.ts
// (the dashboard may not import module code; a test keeps the two in step).
const lex = (id: string, label: string, href: string, description: string, icon: LucideIcon): AppEntry => ({
  id: `lex-${id}`,
  module: "LEADERSHIP_EXCELLENCE",
  pillar: "LEX",
  label,
  description,
  href: `${LEX}/${href}`,
  icon,
});

export const APPS: AppEntry[] = [
  lex("01", "Strategic Direction", "strategic-direction/company-direction", "Define purpose, vision and priorities.", Compass),
  lex("02", "Organisation Framework", "organisation-framework/ems-organogram", "Manage structure and reporting lines.", Network),
  lex("03", "Performance Planning", "performance-planning/objectives", "Set objectives and align team plans.", Target),
  lex("04", "Performance Execution", "execution", "Manage actions and track delivery.", CirclePlay),
  lex("05", "Monitoring & Control", "monitoring-control/verify-results", "Track indicators and follow up on deviations.", Activity),
  lex("06", "Reviews & Development", "reviews-development/reviews", "Review results and agree on improvements.", ClipboardCheck),
  lex("07", "Performance Intelligence", "performance-intelligence/libraries", "Explore trends and performance insights.", ChartSpline),
  { id: "ems", module: "EMS", pillar: "PEX", label: "Employee Master Data (EMS)", description: "Manage employee information.", href: "/ems", icon: IdCard },
  { id: "sims", module: "SIMS", pillar: "PEX", label: "SIMS", description: "Submit and track staff suggestions.", href: "/sims", icon: Lightbulb },
  { id: "leave", module: "LEAVE", pillar: "PEX", label: "Leave", description: "Request leave and view its status.", href: "/leave", icon: CalendarCheck },
  { id: "work", module: "WORK", pillar: "OPX", label: "Team Workspace", description: "Manage daily tasks and team activity.", href: "/work", icon: Users },
  { id: "dwms", module: "DWMS", pillar: "OPX", label: "RTM", description: "Track routine tasks and approvals.", href: "/dwms", icon: ClipboardCheck },
  { id: "kaizen", module: "KAIZEN", pillar: "OPX", label: "Daily Gemba Kaizen", description: "Record and follow up on daily improvements.", href: "/kaizen", icon: TrendingUp },
  { id: "sga", module: "SGA", pillar: "OPX", label: "Small Group Activities", description: "Coordinate team improvement projects.", href: "/sga", icon: UsersRound },
  { id: "five-s", module: "FIVE_S", pillar: "OPX", label: "5S Workplace", description: "Run workplace audits and follow up on findings.", href: "/five-s", icon: ListChecks },
  { id: "steel", module: "STEEL", pillar: "OPX", label: "Steel Manufacturing", description: "Access steel production workflows.", href: "/steel", icon: Factory },
  { id: "calendar", module: "CALENDAR", pillar: "OPX", label: "Calendar", description: "View and schedule consultancy visits.", href: "/calendar", icon: CalendarDays },
];

/** Apps whose module is enabled for the organisation, in catalogue order. */
export function enabledApps(modules: readonly string[], apps: AppEntry[] = APPS): AppEntry[] {
  const on = new Set(modules);
  return apps.filter((app) => on.has(app.module));
}

/** Case-insensitive match on the app's name, description or pillar. */
export function searchApps(apps: AppEntry[], query: string): AppEntry[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return apps;
  return apps.filter((app) => {
    const pillar = PILLARS.find((p) => p.code === app.pillar)?.name ?? "";
    const text = `${app.label} ${app.description} ${pillar}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Every pillar with its apps, so pillars without apps can say so. */
export function groupByPillar(apps: AppEntry[]) {
  return PILLARS.map((pillar) => ({
    ...pillar,
    apps: apps.filter((app) => app.pillar === pillar.code),
  }));
}
