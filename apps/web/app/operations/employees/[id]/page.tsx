"use client";

import { use } from "react";
import Link from "next/link";
import { IdentityCard } from "@/components/operations/profile/IdentityCard";
import { useOrgModules } from "@/hooks/useOrgModules";
import { profilePhotoAccess } from "@/lib/profile-photo-access";
import { InfoGrid } from "@/components/operations/profile/InfoGrid";
import { CommitteesCard } from "@/components/operations/profile/CommitteesCard";
import { RoleAccess } from "@/components/operations/profile/RoleAccess";
import { HistoryTimeline } from "@/components/operations/profile/HistoryTimeline";
import { EmployeeProfileData } from "@/types/employee";
import { useAuthStore, Role } from "@/store/auth.store";
import { EmployeeService, EmployeeApiResponse } from "@/services/employee.service";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

function mapToProfileData(emp: EmployeeApiResponse): EmployeeProfileData {
  const userOrg = emp.user?.organizations?.find(
    (o) => o.organizationId === emp.organizationId,
  );
  return {
    id: emp.id,
    userId: emp.userId,
    employeeId: emp.employeeCode ?? "—",
    firstName: emp.firstName,
    lastName: emp.lastName,
    name: `${emp.firstName} ${emp.lastName}`,
    role: userOrg?.role?.name ?? "—",
    roleId: userOrg?.role?.id ?? null,
    department: emp.department?.name ?? "—",
    departmentId: emp.departmentId,
    organizationId: emp.organizationId,
    status: "Active",
    email: emp.email,
    phone: emp.phone ?? emp.user?.phone ?? "—",
    avatarUrl: emp.avatarUrl,
    employmentType: "Full-Time",
    committees: (emp.committeeMembers ?? []).map((cm) => ({
      id: cm.committee.id,
      name: cm.committee.name,
      type: cm.committee.type,
    })),
    directReports: [],
    metrics: { projectsCompleted: 0, utilizationRate: 0, velocity: "—" },
  };
}

export default function EmployeeProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { accessToken, user: viewer } = useAuthStore();
  const { hasModule, modulesKnown } = useOrgModules();
  const queryClient = useQueryClient();

  const viewerRole = viewer?.roleLevel;
  const isAdminOrHr =
    viewerRole === Role.ADMIN ||
    viewerRole === Role.SUPER_ADMIN ||
    viewerRole === Role.HR;
  const isAdminOnly =
    viewerRole === Role.ADMIN || viewerRole === Role.SUPER_ADMIN;

  const { data: empRaw, isLoading: empLoading, error: empError } = useQuery({
    queryKey: ["employee", id],
    queryFn: () => EmployeeService.getById(id, accessToken!),
    enabled: !!accessToken,
  });

  const { data: departments = [] } = useQuery({
    queryKey: ["departments", viewer?.organizationId],
    queryFn: () => EmployeeService.getDepartments(viewer!.organizationId!, accessToken!),
    enabled: !!accessToken && isAdminOrHr && !!viewer?.organizationId,
  });

  const loading = empLoading;
  const error = empError?.message;
  const employee = empRaw ? mapToProfileData(empRaw) : null;

  const avatarMutation = useMutation({
    mutationFn: (avatarUrl: string) => EmployeeService.updateAvatar(id, avatarUrl, accessToken!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employee", id] }),
  });

  const personalInfoMutation = useMutation({
    mutationFn: (data: { firstName: string; lastName: string; email: string; phone: string }) =>
      EmployeeService.update(id, data, accessToken!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employee", id] }),
  });

  const roleMutation = useMutation({
    mutationFn: (roleId: number) => EmployeeService.updateRole(id, roleId, accessToken!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employee", id] }),
  });

  const departmentMutation = useMutation({
    mutationFn: (departmentId: string) => EmployeeService.update(
      id,
      {
        firstName: employee!.firstName,
        lastName: employee!.lastName,
        email: employee!.email,
        phone: employee!.phone === "—" ? undefined : employee!.phone,
        departmentId: departmentId || null,
      },
      accessToken!,
    ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employee", id] }),
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Loading employee profile...
      </div>
    );
  }

  if (error || !employee) {
    return (
      <div className="flex items-center justify-center h-64 text-danger text-sm">
        {error ?? "Employee not found."}
      </div>
    );
  }

  const photoAccess = profilePhotoAccess(modulesKnown, hasModule("EMS"), viewer, viewer?.userId === employee.userId);

  const handleAvatarSave = async (avatarUrl: string) => {
    await avatarMutation.mutateAsync(avatarUrl);
  };

  const handlePersonalInfoSave = async (data: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
  }) => {
    await personalInfoMutation.mutateAsync(data);
  };

  const handleRoleSave = async (roleId: number) => {
    await roleMutation.mutateAsync(roleId);
  };

  const handleDepartmentSave = async (departmentId: string) => {
    await departmentMutation.mutateAsync(departmentId);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4 mb-8">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-mono mb-2">
            Operations {">"} Team Directory
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Employee Profile</h1>
        </div>
        <div className="flex gap-3">
          <span className="px-3 py-1.5 rounded-lg text-[10px] font-bold tracking-widest uppercase bg-muted text-muted-foreground">
            {employee.status}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="flex flex-col gap-6">
          <IdentityCard
            employee={employee}
            canEditAvatar={photoAccess === "self-upload"}
            photoNote={photoAccess === "identity"
              ? <Link href={`/ems/lifecycle/identity-statutory-licences/${id}`} className="text-caption text-primary underline underline-offset-4">Manage identity details and photo</Link>
              : photoAccess === "request-correction" ? <Link href="/ems/lifecycle/identity-statutory-licences/me?correction=photo" className="text-caption text-primary underline underline-offset-4">Request a photo change</Link> : undefined}
            onAvatarSave={handleAvatarSave}
          />
          <InfoGrid
            employee={employee}
            canEdit={isAdminOrHr}
            onSave={handlePersonalInfoSave}
          />
          <CommitteesCard committees={employee.committees} />
        </div>

        {/* Right Column */}
        <div className="col-span-2 flex flex-col gap-6">
          <RoleAccess
            employee={employee}
            canEditRole={isAdminOnly}
            canEditDepartment={isAdminOrHr}
            departments={departments}
            onRoleSave={handleRoleSave}
            onDepartmentSave={handleDepartmentSave}
          />
          <HistoryTimeline
            history={[
              {
                role: employee.role,
                description: employee.department,
                date: "—",
                isCurrent: true,
              },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
