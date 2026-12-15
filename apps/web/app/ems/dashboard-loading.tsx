import styles from "./dashboard.module.css";

export function Shimmer({ className }: { className: string }) {
  return <span aria-hidden="true" data-slot="skeleton" className={`block rounded-md ${styles.shimmer} ${className}`} />;
}

export function PlaceholderRows({ rows, kind }: { rows: number; kind: "bars" | "counts" | "table" | "people" }) {
  return (
    <div aria-hidden="true" className="divide-y divide-border">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-5 py-3">
          {kind === "people" && <Shimmer className="size-9 shrink-0 rounded-full" />}
          <div className="flex-1 space-y-2">
            <Shimmer className={i % 2 ? "h-3 w-1/2" : "h-3 w-2/3"} />
            {kind === "bars" && <Shimmer className="h-1.5 w-full" />}
          </div>
          {kind === "table" && <Shimmer className="h-3 w-9" />}
          <Shimmer className="h-3 w-8" />
        </div>
      ))}
    </div>
  );
}

export function DashboardLoading() {
  return (
    <div role="status" aria-label="Loading employee dashboard" className="space-y-6">
      <div className="space-y-2">
        <Shimmer className="h-8 w-56" />
        <Shimmer className="h-4 w-64 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="space-y-2 rounded-xl border bg-card p-card">
            <Shimmer className="h-4 w-28" />
            <Shimmer className="h-3 w-2/3" />
          </div>
        ))}
      </div>
      <div className="space-y-4 rounded-2xl border bg-card p-5">
        <Shimmer className="h-5 w-44" />
        <div className="flex items-center justify-between py-2">
          <Shimmer className="h-9 w-20" />
          <Shimmer className="size-16 rounded-full" />
        </div>
        <Shimmer className="h-2 w-full" />
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }, (_, i) => <Shimmer key={i} className="h-16 w-full" />)}
        </div>
      </div>
      <div className="rounded-2xl border bg-card">
        <div className="border-b p-5"><Shimmer className="h-4 w-48" /></div>
        <PlaceholderRows rows={8} kind="bars" />
      </div>
    </div>
  );
}
