"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { isReportingBody, reportingBodyLabel } from './reporting-bodies';
import { EmsService, REPORTING_STATE_LABELS } from "@/services/ems.service";
import { Button } from "@/components/ui/button";

/** HR/admin profile view of the reporting line. Changes go through Module 4 (Employment & job), which keeps the trail. */
export default function EmployeeReportingCard({ employeeId, token, changeHref }: { employeeId: string; token: string; changeHref: string }) {
  const query = useQuery({ queryKey: ["ems-employee-reporting", employeeId],
    queryFn: () => EmsService.getEmployeeReporting(employeeId, token),
    refetchInterval: q => q.state.data?.assignment.state === "PENDING" ? 10000 : false,
  });
  const assignment = query.data?.assignment;
  return (
    <section id="reporting-manager" className="scroll-mt-6 rounded-2xl border border-border bg-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-foreground">Reporting manager</h2>
        <Button variant="ghost" type="button" onClick={() => query.refetch()} disabled={query.isFetching} className="text-sm text-primary disabled:opacity-50 h-auto whitespace-normal">Refresh</Button>
      </div>
      {query.isLoading && <p className="text-sm text-muted-foreground">Loading reporting assignment…</p>}
      {query.error && <p role="alert" className="text-sm text-danger">{query.error.message}</p>}
      {assignment && <>
        <p className={`text-sm font-medium ${assignment.error ? 'text-danger' : 'text-foreground'}`}>{isReportingBody(assignment.target) ? `Reports to ${reportingBodyLabel(assignment.target)}` : REPORTING_STATE_LABELS[assignment.state]}</p>
        {assignment.managerName && !isReportingBody(assignment.target) && <p className="text-sm text-muted-foreground">{assignment.managerName}</p>}
        {assignment.error && <p role="alert" className="text-sm text-danger">{assignment.error}</p>}
        {assignment.warning && <p className="text-sm text-warning">{assignment.warning}</p>}
        {assignment.depth !== null && <p className="text-xs text-muted-foreground">Confirmed hierarchy level: {assignment.depth}</p>}
        <Link href={changeHref} className="inline-block text-sm font-semibold text-primary underline">Change in Employment &amp; job</Link>
      </>}
    </section>
  );
}
