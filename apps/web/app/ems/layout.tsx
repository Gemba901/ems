"use client";

import { SIDEBAR_PADDING } from "@/components/shell/ModuleSidebar";

import { useState } from "react";
import { useSelectedLayoutSegment } from "next/navigation";
import { EMS_SIDEBAR_ID, EmsSidebar } from "@/components/ems/EmsSidebar";
import { Header, SkipToMainContent } from "@/components/Header";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";
import { ModuleGuard } from "@/components/ModuleGuard";
import { DashboardLoading } from "./dashboard-loading";

export default function EmsLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { collapsed, toggle } = useSidebarCollapsed();
  const segment = useSelectedLayoutSegment();

  return (
    <div className="min-h-screen bg-background font-sans">
      <SkipToMainContent />
      <EmsSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} collapsed={collapsed} onToggle={toggle} />
      <div className={`flex flex-col min-h-screen transition-[padding] duration-300 motion-reduce:transition-none ${collapsed ? SIDEBAR_PADDING.collapsed : SIDEBAR_PADDING.expanded}`}>
        <Header menuId={EMS_SIDEBAR_ID} menuOpen={sidebarOpen} onMenuClick={() => setSidebarOpen(true)} />
        <main id="main-content" tabIndex={-1} className="scroll-mt-16 flex-1 p-4 md:p-8">
          <ModuleGuard moduleKey="EMS" loadingFallback={segment === null ? <DashboardLoading /> : undefined}>
            {children}
          </ModuleGuard>
        </main>
      </div>
    </div>
  );
}
