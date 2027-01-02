"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/patterns/EmptyState";
import { cn } from "@/lib/utils";
import { groupByPillar, searchApps, type AppEntry, type PillarCode } from "./my-apps";

const TONE: Record<PillarCode, string> = {
  LEX: "bg-success-subtle text-success",
  PEX: "bg-success-subtle text-success",
  OPX: "bg-danger-subtle text-danger",
  CMX: "bg-info-subtle text-info",
  FPEX: "bg-warning-subtle text-warning",
  SGEX: "bg-neutral-subtle text-neutral",
};

/** Enabled apps grouped by BEES pillar, with search. */
export function MyApps({ apps }: { apps: AppEntry[] }) {
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);

  // "/" focuses search unless the user is already typing somewhere.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      search.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const matches = useMemo(() => searchApps(apps, query), [apps, query]);
  const searching = query.trim().length > 0;
  const pillars = groupByPillar(matches).filter((pillar) => !searching || pillar.apps.length > 0);

  return (
    <section data-tour="tour-modules" aria-labelledby="my-apps-title" className="space-y-section">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="my-apps-title" className="text-section-title">My Apps</h2>
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            ref={search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setQuery("")}
            placeholder="Search applications"
            aria-label="Search applications"
            className="h-9 pr-9 pl-8"
          />
          <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-caption text-muted-foreground sm:block">
            /
          </kbd>
        </div>
      </div>

      {searching && matches.length === 0 ? (
        <EmptyState title="No apps match your search" description="Try another name, or clear the search to see every app." />
      ) : (
        pillars.map((pillar) => (
          <AppGroup key={pillar.code} title={pillar.name} count={pillar.apps.length ? `${pillar.apps.length} ${pillar.apps.length === 1 ? "app" : "apps"}` : undefined}>
            {pillar.apps.length ? (
              <AppGrid apps={pillar.apps} />
            ) : (
              <p className="text-body text-muted-foreground">No applications available yet.</p>
            )}
          </AppGroup>
        ))
      )}
    </section>
  );
}

function AppGroup({ title, count, children }: { title: string; count?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
        <h3 className="text-body font-semibold sm:text-base">{title}</h3>
        {count && <span className="text-caption text-muted-foreground">{count}</span>}
      </div>
      {children}
    </div>
  );
}

function AppGrid({ apps }: { apps: AppEntry[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {apps.map((app) => (
        <li key={app.id}>
          <AppCard app={app} />
        </li>
      ))}
    </ul>
  );
}

function AppCard({ app }: { app: AppEntry }) {
  return (
    <Card className="relative h-full flex-row items-center gap-3 p-card-compact transition hover:ring-ring">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", TONE[app.pillar])}>
        <app.icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={app.href}
          className="block font-semibold rounded-sm focus-visible:outline-ring after:absolute after:inset-0 after:rounded-xl"
        >
          {app.label}
        </Link>
        <p className="text-caption text-muted-foreground">{app.description}</p>
      </div>
    </Card>
  );
}
