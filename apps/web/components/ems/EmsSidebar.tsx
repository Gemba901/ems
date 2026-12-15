"use client";

import {
  CalendarDays,
  LayoutDashboard,
  Network,
  Palmtree,
  RefreshCcw,
  UserCircle,
  Users,
  type LucideIcon,
} from "lucide-react";
import { ModuleSidebar, type SidebarNavGroup } from "@/components/shell/ModuleSidebar";
import { useAuthStore } from "@/store/auth.store";
import { useOrgModules } from "@/hooks/useOrgModules";
import { emsNavigation, type EmsNavKey } from "./ems-navigation";

export const EMS_SIDEBAR_ID = "ems-sidebar";

const ICONS: Record<EmsNavKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  people: Users,
  organisation: Network,
  lifecycle: RefreshCcw,
  profile: UserCircle,
  leave: Palmtree,
  calendar: CalendarDays,
};

interface EmsSidebarProps {
  open?: boolean;
  onClose?: () => void;
  collapsed?: boolean;
  onToggle?: () => void;
}

/** The EMS module menu, on the shared module sidebar used by every BEES module. */
export function EmsSidebar(props: EmsSidebarProps) {
  const role = useAuthStore((state) => state.user?.roleLevel);
  const { hasModule } = useOrgModules();
  const { groups, homeHref } = emsNavigation(role, hasModule);
  const navGroups: SidebarNavGroup[] = groups.map((group) => ({
    name: group.name,
    items: group.items.map(({ key, ...item }) => ({ ...item, icon: ICONS[key] })),
  }));

  return (
    <ModuleSidebar
      {...props}
      id={EMS_SIDEBAR_ID}
      title="Employee Management"
      subtitle="EMS"
      homeHref={homeHref}
      ariaLabel="Employee management navigation"
      groups={navGroups}
    />
  );
}
