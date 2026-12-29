"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth.store";
import { AuthService } from "@/services/auth.service";
import DashboardHero from "@/components/DashboardHero";
import { DashboardTour } from "@/components/dashboard/DashboardTour";
import { MyApps } from "@/components/dashboard/MyApps";
import { enabledApps } from "@/components/dashboard/my-apps";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { LoadingState } from "@/components/patterns/LoadingState";

export default function DashboardPage() {
  const { user, accessToken } = useAuthStore();
  const modules = useQuery({
    queryKey: ["dashboard", user?.organizationId, user?.userId],
    queryFn: () => AuthService.getMyOrg(accessToken!),
    enabled: !!accessToken,
  });
  const activeModules = modules.data?.modules ?? [];
  const apps = enabledApps(activeModules);

  return (
    <div className="mx-auto space-y-section pb-16">
      <DashboardTour />
      <DashboardHero />
      {modules.isLoading ? (
        <LoadingState label="Loading apps…" />
      ) : modules.error ? (
        <ErrorState title="Unable to load apps" description={modules.error.message} onRetry={() => void modules.refetch()} />
      ) : apps.length === 0 ? (
        <EmptyState title="No apps enabled yet" description="Contact your administrator to get started." />
      ) : (
        <MyApps apps={apps} />
      )}
    </div>
  );
}
