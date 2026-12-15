import { IdentityWorkspace } from "@/components/ems/identity/IdentityWorkspace";

export default async function MyIdentityPage({ searchParams }: { searchParams: Promise<{ correction?: string }> }) {
  return <IdentityWorkspace personal startWithPhoto={(await searchParams).correction === "photo"} />;
}
