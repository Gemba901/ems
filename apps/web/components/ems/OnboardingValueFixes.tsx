"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  VALUE_FIX_CHOICES, VALUE_FIX_FIELD_LABELS, blankStatusRecords, rememberedChoice, valueFixAllowed, valueFixGroups,
  type RememberedChoice, type ValueFixField, type ValueFixGroup, type ValueFixRequest,
} from "./onboarding-value-fixes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";

type Records = Parameters<typeof valueFixGroups>[0];
const plural = (n: number) => `${n} ${n === 1 ? "record" : "records"}`;

/**
 * "Values to sort out": each odd value in Access level, Employment status, Employment type and Gender once, with a count
 * and a "Treat as" choice that fixes every record with it. Blank employment statuses (required) get "Set these to": HR picks
 * the status, with nothing pre-selected, after seeing whose it is.
 */
export default function OnboardingValueFixes({ records, role, disabled, dirty, onApply, onShow, shown = null, remembered = [], onForget }: {
  records: Records; role?: string | null; disabled: boolean; dirty: boolean;
  onApply: (fix: ValueFixRequest, count: number, label: string) => void;
  /** Show (or Hide) the records with this value in the list below; `shown` is the value showing now ("field:key"). */
  onShow: (group: ValueFixGroup) => void; shown?: string | null;
  /** This company's remembered choices: offered pre-selected, never applied by themselves. */
  remembered?: RememberedChoice[]; onForget?: (choice: { field: string; value: string }) => void;
}) {
  const groups = useMemo(() => valueFixGroups(records), [records]);
  const blankRecords = useMemo(() => blankStatusRecords(records), [records]);
  const blanks = blankRecords.length;
  const [blankStatus, setBlankStatus] = useState(""), [namesOpen, setNamesOpen] = useState(false);
  const [open, setOpen] = useState(true);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState(true);
  if (!groups.length && !blanks) return null;

  const off = disabled || dirty;
  const byField = new Map<ValueFixField, ValueFixGroup[]>();
  for (const group of groups) byField.set(group.field, [...(byField.get(group.field) ?? []), group]);
  const total = groups.length + (blanks ? 1 : 0);

  return <section aria-label="Values to sort out" data-value-fixes className="rounded-xl border border-warning/50 bg-card px-3 py-2 shadow-sm">
    <Button variant="ghost" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-controls="value-fixes-body"
      className="h-auto w-full justify-start gap-1.5 whitespace-normal px-0 text-left text-sm font-semibold text-foreground hover:bg-transparent">
      {open ? <ChevronDown aria-hidden="true" className="h-4 w-4" /> : <ChevronRight aria-hidden="true" className="h-4 w-4" />}
      Values to sort out · {total}
      <span className="ml-1 font-normal text-muted-foreground max-sm:hidden">One choice fixes every record with that value.</span>
    </Button>
    <div id="value-fixes-body" hidden={!open} className="mt-2 space-y-3">
      {dirty && <p className="text-xs text-warning">Save or discard the open record first.</p>}
      {groups.length > 0 && <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Checkbox checked={remember} disabled={off} onCheckedChange={checked => setRemember(checked === true)} />
        Remember my choices for this company&apos;s next imports
      </label>}

      {blanks > 0 && <div className="rounded-lg border border-border px-3 py-2" data-blank-status>
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 basis-full text-sm text-foreground sm:flex-1 sm:basis-auto"><strong>Employment status</strong> is blank in {plural(blanks)}
            <Button variant="link" type="button" onClick={() => setNamesOpen(v => !v)} aria-expanded={namesOpen} className="ml-1.5 h-auto p-0 text-xs">{namesOpen ? "Hide names" : "Show names"}</Button></p>
          <label className="sr-only" htmlFor="blank-status-choice">Set these to</label>
          <NativeSelect id="blank-status-choice" value={blankStatus} disabled={off} onChange={event => setBlankStatus(event.target.value)}
            className="min-w-0 flex-1 sm:flex-none">
            <option value="">Set these to…</option>
            {Object.entries(VALUE_FIX_CHOICES.employmentStatus).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </NativeSelect>
          <Button size="sm" type="button" disabled={off || !blankStatus}
            onClick={() => { onApply({ field: "employmentStatus", blanks: true, to: blankStatus }, blanks, `Blank employment statuses set to ${VALUE_FIX_CHOICES.employmentStatus[blankStatus]}`); setBlankStatus(""); }}
>Apply to {blanks}</Button>
        </div>
        {namesOpen && <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto text-xs text-foreground" data-blank-names>
          {blankRecords.map(r => <li key={r.id}>{[r.firstName, r.lastName].filter(Boolean).join(" ") || "Unnamed"}{r.employeeCode ? ` · ${r.employeeCode}` : ""}</li>)}
        </ul>}
        <p className="mt-1 text-xs text-muted-foreground">Check the names first: anyone who has left should get their own status on their row.</p>
      </div>}

      {[...byField.entries()].map(([field, list]) => <div key={field}>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{VALUE_FIX_FIELD_LABELS[field]}</h4>
        {field === "beesAccessLevel" && !valueFixAllowed(field, "ADMIN", role) &&
          <p className="mt-0.5 text-xs text-muted-foreground">You can choose Employee. An Admin must choose anything above it.</p>}
        <ul className="mt-1 divide-y divide-border rounded-lg border border-border">
          {list.map(group => {
            const id = `${group.field}:${group.key}`, saved = rememberedChoice(group, remembered);
            const picked = choice[id] ?? (saved && valueFixAllowed(field, saved.choice, role) ? saved.choice : "");
            const label = `“${group.value}” treated as ${VALUE_FIX_CHOICES[field][picked]}`;
            return <li key={id} className="flex flex-wrap items-center gap-2 px-3 py-2" data-value-fix={id}>
              <p className="min-w-0 basis-full break-words text-sm text-foreground sm:flex-1 sm:basis-auto">“{group.value}” <span className="text-muted-foreground">· {plural(group.count)}</span>
                <Button variant="link" type="button" disabled={disabled} onClick={() => onShow(group)} aria-pressed={shown === id}
                  className="ml-1.5 h-auto p-0 text-xs">{shown === id ? "Hide" : "Show"}</Button>
                {saved && <span className="ml-1 text-xs text-muted-foreground">· remembered as {VALUE_FIX_CHOICES[field][saved.choice]}
                  {onForget && <Button variant="link" type="button" disabled={off} onClick={() => onForget({ field, value: saved.value })} className="ml-1 h-auto p-0 text-xs text-muted-foreground">Forget</Button>}</span>}</p>
              <label className="sr-only" htmlFor={`fix-${id}`}>Treat “{group.value}” as</label>
              <NativeSelect id={`fix-${id}`} value={picked} disabled={off} onChange={event => setChoice(c => ({ ...c, [id]: event.target.value }))}
                className="min-w-0 flex-1 sm:flex-none">
                <option value="">Treat as…</option>
                {Object.entries(VALUE_FIX_CHOICES[field]).map(([key, text]) =>
                  <option key={key} value={key} disabled={!valueFixAllowed(field, key, role)}>{text}{valueFixAllowed(field, key, role) ? "" : " (Admin)"}</option>)}
              </NativeSelect>
              <Button size="sm" type="button" disabled={off || !picked}
                onClick={() => onApply({ field, from: group.value, to: picked, remember }, group.count, label)}
>Apply to {group.count}</Button>
            </li>;
          })}
        </ul>
      </div>)}
    </div>
  </section>;
}
