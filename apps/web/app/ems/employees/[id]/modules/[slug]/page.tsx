"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { EmployeeRecordModule } from "@/components/ems/RecordModule";

/**
 * HR's page for one person's life-cycle module, e.g. /ems/employees/<id>/modules/personal-contact-address.
 * ?gap=<detail>&department=<name> = opened from a fill queue; ?from=<list address> = "Back to the list" returns there;
 * ?edit=1 = opened with the pencil (a section opens for editing straight away); ?prev=<id> = in a fill queue, the
 * person just saved or skipped, for "Back to <name>".
 */
function EmployeeModule() {
  const { id, slug } = useParams<{ id: string; slug: string }>();
  const params = useSearchParams();
  // key: moving to the next person in a fill queue starts fresh (no dialog or "saved" note carried over).
  return <EmployeeRecordModule key={`${id}:${slug}`} employeeId={id} slug={slug} gap={params.get("gap")} department={params.get("department")}
    from={params.get("from")} edit={params.get("edit") === "1"} previous={params.get("prev")} />;
}

export default function EmployeeModulePage() {
  // Suspense: Next.js asks for one around anything that reads the address's ?query.
  return <Suspense><EmployeeModule /></Suspense>;
}
