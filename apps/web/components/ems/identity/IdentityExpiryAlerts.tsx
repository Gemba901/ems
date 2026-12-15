"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { isSupportedCalendarDate } from "@/lib/calendar-date";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { LoadingState } from "@/components/patterns/LoadingState";
import { SectionCard } from "@/components/patterns/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useOrgModules } from "@/hooks/useOrgModules";
import { EmsIdentityService, type ExpiryAlertStatus, type IdentityExpiryAlert } from "@/services/ems-identity.service";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const statusLabels = { expired: "Overdue", due_today: "Due today", expiring_soon: "Due in the next 30 days" } as const;

function renewalTiming(days: number) {
  if (days === 0) return "Due today";
  const count = Math.abs(days);
  const duration = `${count} ${count === 1 ? "day" : "days"}`;
  return days < 0 ? `${duration} overdue` : `Due in ${duration}`;
}

export function IdentityExpiryAlerts({ token, scope, mine, onOpen }: {
  token: string; scope: string; mine: boolean; onOpen: (alert: IdentityExpiryAlert) => void;
}) {
  const calendarEnabled = useOrgModules().hasModule("CALENDAR");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({ page: 1, status: "" as ExpiryAlertStatus | "", search: "" });
  const term = search.trim();
  useEffect(() => {
    const timer = setTimeout(() => setFilters(previous => previous.search === term ? previous : { ...previous, page: 1, search: term }), 300);
    return () => clearTimeout(timer);
  }, [term]);
  const alerts = useQuery({
    queryKey: ["ems-identity-expiry", scope, mine, filters],
    queryFn: ({ signal }) => EmsIdentityService.expiryAlerts(token, mine, filters, signal),
    gcTime: 0, retry: false,
  });
  const result = alerts.data;
  return (
    <SectionCard title="Expiry alerts" actions={calendarEnabled &&
      <Link href="/calendar" className="text-body text-primary underline underline-offset-4">Open calendar</Link>}
      description={mine
      ? "Your overdue documents and renewals due in the next 30 days."
      : "Overdue documents and renewals due in the next 30 days across your organisation."}>
      <div className="flex flex-wrap items-center gap-control">
        {!mine && <Input type="search" className="max-w-md" value={search} maxLength={200} aria-label="Search by employee name or code"
          placeholder="Search by employee name or code" onChange={event => setSearch(event.target.value)} />}
        <NativeSelect aria-label="Filter by renewal status" value={filters.status} className="w-fit max-w-full"
          onChange={event => setFilters({ ...filters, status: event.target.value as ExpiryAlertStatus | "", page: 1 })}>
          <option value="">All renewal dates</option>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </div>
      {alerts.isPending || term !== filters.search ? <LoadingState label="Loading expiry alerts…" />
        : alerts.isError ? <ErrorState title="Couldn't load expiry alerts" description={alerts.error.message}
          onRetry={() => void alerts.refetch()} retrying={alerts.isFetching} />
        : result && <>
          {result.data.length ? <ul aria-label="Document renewals" className="divide-y divide-border">
            {result.data.map(item => <li key={`${item.employeeId}-${item.documentType}`}
              className="flex flex-wrap items-center justify-between gap-control py-3">
              <div className="min-w-0 space-y-1">
                <p className="break-words font-semibold">{item.documentLabel}</p>
                {!mine && <p className="break-words text-body">{item.employeeName}{item.employeeCode && ` · ${item.employeeCode}`}</p>}
                <p className="flex flex-wrap items-center gap-control text-caption text-muted-foreground">
                  <span>Renewal date {calendarEnabled && isSupportedCalendarDate(item.expiryDate)
                    ? <Link href={`/calendar?date=${item.expiryDate}`} className="text-primary underline underline-offset-4"
                        aria-label={`View ${item.documentLabel} renewal on ${item.expiryDate} in Calendar`}>
                        <time dateTime={item.expiryDate}>{dateFormat.format(new Date(item.expiryDate))}</time>
                      </Link>
                    : <time dateTime={item.expiryDate}>{dateFormat.format(new Date(item.expiryDate))}</time>}</span>
                  <Badge variant={item.status === "expired" ? "danger" : "warning"}>{renewalTiming(item.daysRemaining)}</Badge>
                </p>
              </div>
              <Button type="button" variant="outline"
                aria-label={mine ? `Request a correction for ${item.documentLabel}` : `Open ${item.employeeName}'s record for ${item.documentLabel}`}
                onClick={() => onOpen(item)}>{mine ? "Request a correction" : "Open record"}</Button>
            </li>)}
          </ul> : <EmptyState title={filters.status || filters.search ? "No matching renewals" : "No renewals due"}
            description={filters.status || filters.search ? "Try a different filter." : "No documents with a recorded renewal date are overdue or due in the next 30 days."} />}
          {result.pagination.pages > 1 && <nav aria-label="Expiry alert pages" className="flex flex-wrap items-center justify-between gap-control">
            <p role="status" className="text-caption text-muted-foreground">
              {result.pagination.total} renewals · Page {result.pagination.page} of {result.pagination.pages}
            </p>
            <div className="flex gap-control">
              <Button variant="outline" disabled={result.pagination.page <= 1}
                onClick={() => setFilters({ ...filters, page: result.pagination.page - 1 })}>Previous</Button>
              <Button variant="outline" disabled={result.pagination.page >= result.pagination.pages}
                onClick={() => setFilters({ ...filters, page: result.pagination.page + 1 })}>Next</Button>
            </div>
          </nav>}
        </>}
    </SectionCard>
  );
}
