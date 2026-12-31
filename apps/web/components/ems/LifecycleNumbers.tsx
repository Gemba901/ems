import type { ReactNode } from "react";

/** A card's live figures: two or three numbers with short labels. "—" while loading or unavailable. */
export function LifecycleNumbers({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-caption text-muted-foreground">{item.label}</dt>
          <dd className="truncate text-body font-semibold tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
