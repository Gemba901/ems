"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Search } from "lucide-react";
import { personFullName } from "@/components/ems/person-name";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { LoadingState } from "@/components/patterns/LoadingState";
import { SectionCard } from "@/components/patterns/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmsIdentityService } from "@/services/ems-identity.service";

const PAGE_SIZE = 20;

export function IdentityEmployeeRegister({ token, scope, onSelect }: {
  token: string;
  scope: string;
  onSelect: (employeeId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({ search: "", page: 1 });
  const term = search.trim();

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters(previous => previous.search === term ? previous : { search: term, page: 1 });
    }, 300);
    return () => clearTimeout(timer);
  }, [term]);

  const list = useQuery({
    queryKey: ["ems-employees", scope, "identity-register", filters],
    queryFn: ({ signal }) => EmsIdentityService.listEmployees(token, { ...filters, limit: PAGE_SIZE }, signal),
    retry: false,
  });
  const waiting = term !== filters.search || list.isPending;
  const result = list.data;

  return (
    <SectionCard title="Employees">
      <div className="relative max-w-md">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label="Search employees" placeholder="Search by name or employee code"
          className="pl-9" value={search} maxLength={200} onChange={event => setSearch(event.target.value)} />
      </div>
      {waiting ? <LoadingState label="Loading employees…" /> : list.isError ? (
        <ErrorState title="Couldn't load employees" description={list.error.message}
          retrying={list.isFetching} onRetry={() => void list.refetch()} />
      ) : result && (
        <>
          {result.data.length ? (
            <ul aria-label="Employee identity records" className="divide-y divide-border">
              {result.data.map(employee => (
                <li key={employee.id}>
                  <Button type="button" variant="ghost" aria-haspopup="dialog"
                    aria-label={`Open identity details for ${personFullName(employee)}`} onClick={() => onSelect(employee.id)}
                    className="h-auto min-h-12 w-full justify-between gap-3 whitespace-normal px-2 py-2 text-left">
                    <span className="min-w-0">
                      <span className="block break-words font-semibold text-foreground">{personFullName(employee)}</span>
                      <span className="block break-words text-caption font-normal text-muted-foreground">
                        {[employee.employeeCode, employee.department?.name].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : <EmptyState title={filters.search ? "No matching employees" : "No employees in this organisation"}
            description={filters.search ? "Try a different name or employee code." : undefined} />}
          {result.pagination.total > 0 && (
            <nav aria-label="Employee pages" className="flex flex-wrap items-center justify-between gap-control">
              <p role="status" className="text-caption text-muted-foreground">
                {result.pagination.total} {result.pagination.total === 1 ? "employee" : "employees"} · Page {result.pagination.page} of {result.pagination.pages}
              </p>
              <div className="flex gap-control">
                <Button type="button" variant="outline" disabled={result.pagination.page <= 1}
                  onClick={() => setFilters({ ...filters, page: result.pagination.page - 1 })}>Previous</Button>
                <Button type="button" variant="outline" disabled={result.pagination.page >= result.pagination.pages}
                  onClick={() => setFilters({ ...filters, page: result.pagination.page + 1 })}>Next</Button>
              </div>
            </nav>
          )}
        </>
      )}
    </SectionCard>
  );
}
