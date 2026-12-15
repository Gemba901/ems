"use client";

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormField } from "@/components/patterns/FormField";
import { ErrorState } from "@/components/patterns/ErrorState";
import { LoadingState } from "@/components/patterns/LoadingState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { apiClient } from "@/lib/api-client";
import { CommitteeService } from "@/services/committee.service";

type Kind = "driving" | "occupational";
type Filters = { kind: Kind; requirement: string; search: string; page: number };
type Result = {
  data: { id: string; name: string; employeeCode: string | null; eligible: boolean }[];
  pagination: { page: number; pages: number; total: number };
};

async function checkLicences(filters: Filters, token: string, signal: AbortSignal): Promise<Result> {
  const params = new URLSearchParams({
    kind: filters.kind, requirement: filters.requirement, search: filters.search, page: String(filters.page), limit: "10",
  });
  const response = await apiClient(`/api/ems/identity/eligibility?${params}`, { signal }, token);
  if (!response.ok) {
    throw new Error(response.status === 403 ? "HR or Safety Committee access is required." : "Licence eligibility could not be loaded.");
  }
  return response.json();
}

function LicenceCheck({ token, scope }: { token: string; scope: string }) {
  const [kind, setKind] = useState<Kind>("driving");
  const [requirement, setRequirement] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters | null>(null);
  const result = useQuery({
    queryKey: ["ems-licence-eligibility", scope, filters],
    queryFn: ({ signal }) => checkLicences(filters!, token, signal),
    enabled: !!filters, retry: false,
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!requirement.trim()) return;
    setFilters({ kind, requirement: requirement.trim(), search: search.trim(), page: 1 });
  }
  return <details className="rounded-lg border border-border bg-card p-card">
    <summary className="cursor-pointer font-semibold">Check work eligibility</summary>
    <form onSubmit={submit} onChange={() => setFilters(null)} className="mt-4 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Credential to check">
          <NativeSelect value={kind} onChange={event => { setKind(event.target.value as Kind); setRequirement(""); }}>
            <option value="driving">Driving licence</option>
            <option value="occupational">Occupational licence or certificate</option>
          </NativeSelect>
        </FormField>
        <FormField label={kind === "driving" ? "Required driving class" : "Required certificate name"} required>
          <Input required maxLength={100} value={requirement} onChange={event => setRequirement(event.target.value)}
            placeholder={kind === "driving" ? "e.g. B" : "e.g. Forklift Operator Certificate"} />
        </FormField>
      </div>
      <FormField label="Employee name or code (optional)">
        <Input maxLength={200} value={search} onChange={event => setSearch(event.target.value)} />
      </FormField>
      <Button type="submit" disabled={!requirement.trim()}>Check eligibility</Button>
    </form>
    {filters && <div className="mt-4" aria-live="polite">
      {result.isPending ? <LoadingState label="Checking licences…" /> : result.isError
        ? <ErrorState description={result.error.message} onRetry={() => void result.refetch()} /> : <>
          {result.data.data.length ? <ul className="divide-y divide-border">
            {result.data.data.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-control py-2">
              <span>{row.name}{row.employeeCode && <span className="ml-2 text-caption text-muted-foreground">{row.employeeCode}</span>}</span>
              <Badge variant={row.eligible ? "success" : "warning"}>{row.eligible ? "Eligible" : "Not eligible"}</Badge>
            </li>)}
          </ul> : <p className="text-body">No current employees match this search.</p>}
          {result.data.pagination.pages > 1 && <nav aria-label="Eligibility pages" className="mt-3 flex flex-wrap items-center gap-control">
            <Button variant="outline" disabled={result.data.pagination.page <= 1}
              onClick={() => setFilters({ ...filters, page: result.data.pagination.page - 1 })}>Previous</Button>
            <span className="text-caption">Page {result.data.pagination.page} of {result.data.pagination.pages}</span>
            <Button variant="outline" disabled={result.data.pagination.page >= result.data.pagination.pages}
              onClick={() => setFilters({ ...filters, page: result.data.pagination.page + 1 })}>Next</Button>
          </nav>}
        </>}
    </div>}
  </details>;
}

export function LicenceEligibilityPanel({ token, scope, isHr }: { token: string; scope: string; isHr: boolean }) {
  const committees = useQuery({
    queryKey: ["ems-licence-committees", scope], queryFn: () => CommitteeService.getMyCommittees(token),
    enabled: !isHr, retry: false,
  });
  if (!isHr && !committees.data?.some(committee => committee.type === "SAFETY")) return null;
  return <LicenceCheck token={token} scope={scope} />;
}
