import { IdentityWorkspace } from "@/components/ems/identity/IdentityWorkspace";

export default async function EmployeeIdentityPage({ params }: { params: Promise<{ employeeId: string }> }) {
  const { employeeId } = await params;
  return <IdentityWorkspace employeeId={employeeId} />;
}
