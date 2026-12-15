"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth.store";
import { AuthService } from "@/services/auth.service";

export function useOrgModules() {
    const accessToken = useAuthStore((s) => s.accessToken);
    const organizationId = useAuthStore((s) => s.user?.organizationId);
    const hasHydrated = useAuthStore((s) => s._hasHydrated);

    const { data, isLoading, error, refetch } = useQuery({
        queryKey: ["org-modules", organizationId],
        queryFn: () => AuthService.getMyOrg(accessToken!),
        enabled: !!accessToken && !!organizationId,
        staleTime: 5 * 60 * 1000,
    });

    const organization = data?.id === organizationId ? data : undefined;
    const configured = organization?.modules ?? [];
    const modules = organization?.isAdminOrg && !configured.includes("EMS") ? [...configured, "EMS"] : configured;

    return {
        modules,
        modulesKnown: !!organization,
        isLoading,
        error,
        refetch,
        hasHydrated,
        hasModule: (key: string) => modules.includes(key),
    };
}
