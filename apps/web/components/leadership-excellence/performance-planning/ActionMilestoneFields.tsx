import { Input } from "@/components/ui/input";
import { useState } from "react";
import type { ActionMilestone } from "@/services/leadership-excellence/performance-planning/types";
import { Button, Field, control } from "./PlanningUi";

type Row = { key: number; id?: string; title: string; weight: string };

export function usePlannedMilestones(initial?: ActionMilestone[]) {
  const [rows, setRows] = useState<Row[]>(() =>
    initial?.length
      ? initial.map((row, key) => ({ ...row, key, weight: String(row.weight) }))
      : [{ key: 0, title: "Complete action", weight: "100" }],
  );
  const total = rows.reduce((sum, row) => sum + Number(row.weight), 0);
  const values = rows.map(({ id, title, weight }) => ({
    id,
    title: title.trim(),
    weight: Number(weight),
  }));
  const error = values.some(
    (row) =>
      !row.title ||
      !Number.isInteger(row.weight) ||
      row.weight < 1 ||
      row.weight > 100,
  )
    ? "Give each milestone a name and a whole-number weight from 1 to 100%."
    : total !== 100
      ? "Milestone weights must add up to 100%."
      : "";
  return { rows, setRows, values, total, error };
}

export function ActionMilestoneFields({
  draft,
}: {
  draft: ReturnType<typeof usePlannedMilestones>;
}) {
  const { rows, setRows, total } = draft;
  const change = (
    key: number,
    updates: Partial<Pick<Row, "title" | "weight">>,
  ) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...updates } : row)),
    );
  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold">Action milestones</legend>
      <p className="text-xs text-muted-foreground">
        Set how much each step contributes. Its weight counts when a verifier
        accepts the evidence.
      </p>
      {rows.map((row, index) => (
        <div
          key={row.key}
          className="grid grid-cols-[minmax(0,1fr)_5rem] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_auto]"
        >
          <Field label={`Milestone ${index + 1}`}>
            <Input
              className={control}
              maxLength={350}
              placeholder="e.g. Complete pilot run"
              value={row.title}
              onChange={(event) =>
                change(row.key, { title: event.target.value })
              }
            />
          </Field>
          <Field label="Weight (%)">
            <Input
              type="number"
              min={1}
              max={100}
              step={1}
              className={control}
              value={row.weight}
              aria-label={`Weight for milestone ${index + 1}`}
              onChange={(event) =>
                change(row.key, { weight: event.target.value })
              }
            />
          </Field>
          {rows.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Remove milestone ${index + 1}`}
              onClick={() =>
                setRows((current) =>
                  current.filter((item) => item.key !== row.key),
                )
              }
            >
              Remove
            </Button>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={rows.length >= 100}
          onClick={() =>
            setRows((current) => [
              ...current,
              {
                key: Math.max(...current.map((row) => row.key)) + 1,
                title: "",
                weight: "",
              },
            ])
          }
        >
          Add milestone
        </Button>
        <span
          aria-live="polite"
          className={`text-sm ${total === 100 ? "text-success" : "text-warning"}`}
        >
          Total {total}% / 100%
        </span>
      </div>
    </fieldset>
  );
}
