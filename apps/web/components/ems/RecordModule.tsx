"use client";

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { PageHeader } from "@/components/patterns/PageHeader";
import { SectionCard } from "@/components/patterns/SectionCard";
import { LoadingState } from "@/components/patterns/LoadingState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { EmptyState } from "@/components/patterns/EmptyState";
import { FormField } from "@/components/patterns/FormField";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuthStore } from "@/store/auth.store";
import { cn } from "@/lib/utils";
import { Role } from "@/types/role";
import {
  EmsLifecycleService,
  LifecycleRequestError,
  type ModuleFieldView,
  type ModulePeople,
  type ModuleSectionView,
  type RecordModuleView,
} from "@/services/ems-lifecycle.service";
import { canViewDepartments } from "./organisation-navigation";
import { useEmsHome, useLifecycleCrumb } from "./EmsBreadcrumbs";
import { BackToMyProfile } from "./BackToMyProfile";
import { peekPlace, useRememberPlace, useRestorePlace } from "@/lib/profile-place";
import { CompletionDonut } from "./CompletionDonut";
import { completionTone, longDate } from "./lifecycle-record";
import { employeeModuleHref, HOD_CONTACT_SLUGS, lifecycleModule } from "./lifecycle-modules";
import {
  band, conditionText, departmentHeadings, searchRank, emptyText, haveShare, fillQueue, filterPeople, bestMatchFirst, groupSummary, isNone, listQuery, listStateFrom, nextInQueue, NO_DEPARTMENT, originText,
  historySummary, pageOf, PEOPLE_SECTION, PEOPLE_SORTS, placeholderFor, queueHref, returnsToProfile, safeReturn, sectionChanges, sectionDraft, showsInDraft, shownValue, sortPeople, topGaps,
  withPrevious, withReturn, type BandTone, type Draft, type ListState, type PeopleSort,
} from "./record-module";

const moduleQueryKey = (employeeId: string | "me", slug: string) => ["ems-record-module", employeeId, slug];

// Band colours (written out in full so the stylesheet keeps them). The kit's bar takes its colour from its parent.
const BAR_COLOUR: Record<BandTone, string> = {
  success: "[&_[data-slot=progress-indicator]]:bg-success",
  info: "[&_[data-slot=progress-indicator]]:bg-info",
  warning: "[&_[data-slot=progress-indicator]]:bg-warning",
  danger: "[&_[data-slot=progress-indicator]]:bg-danger",
};
const TILE_COLOUR: Record<BandTone, string> = {
  success: "border-success/30 bg-success-subtle",
  info: "border-info/30 bg-info-subtle",
  warning: "border-warning/30 bg-warning-subtle",
  danger: "border-danger/30 bg-danger-subtle",
};
const TEXT_COLOUR: Record<BandTone, string> = { success: "text-success", info: "text-info", warning: "text-warning", danger: "text-danger" };

/** A bar in its band's colour: by its own % (completion), or by a separate % (`tonePercent`, e.g. the share who have a detail). */
function BandBar({ value, tonePercent, className, label }: { value: number; tonePercent?: number; className?: string; label?: string }) {
  const { tone } = band(tonePercent ?? value);
  return <Progress className={cn(className, BAR_COLOUR[tone])} value={value} aria-label={label} aria-hidden={label ? undefined : true} />;
}

/** A figure tile tinted by its band, with the band's word so it reads without colour too. */
function BandTile({ label, value, percent, note, className }: { label: string; value: ReactNode; percent: number; note?: string; className?: string }) {
  const { tone, word } = band(percent);
  return (
    <div className={cn("rounded-xl border p-card", TILE_COLOUR[tone], className)}>
      <p className="text-caption text-muted-foreground">{label}</p>
      <p className={cn("text-section-title tabular-nums", TEXT_COLOUR[tone])}>{value}</p>
      <p className="text-caption text-muted-foreground">{[word, note].filter(Boolean).join(" · ")}</p>
    </div>
  );
}

/**
 * A list kept short: the first few names, then "+N more", which opens the rest in place ("+N more" again closes it).
 * `after` follows the list, e.g. "(265 each)".
 */
function ShortList({ items, shown = 3, after }: { items: string[]; shown?: number; after?: string }) {
  const [open, setOpen] = useState(false);
  const more = items.length - shown;
  if (more <= 0 || open) {
    return (
      <>
        {items.join(", ")}{after ? ` ${after}` : ""}
        {more > 0 && (
          <Button variant="link" size="xs" type="button" className="ml-1 h-auto p-0 align-baseline" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(false); }}>
            show less
          </Button>
        )}
      </>
    );
  }
  return (
    <>
      {items.slice(0, shown).join(", ")}{" "}
      <Button variant="link" size="xs" type="button" className="h-auto p-0 align-baseline" title={items.join(", ")} aria-label={`Show all ${items.length}: ${items.join(", ")}`}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}>
        +{more} more
      </Button>
      {after ? ` ${after}` : ""}
    </>
  );
}

/** One section's details: value, where it came from, and (for HR) why a detail can't be changed here. */
function SectionDetails({ section, view }: { section: ModuleSectionView; view: RecordModuleView }) {
  return (
    <dl className="divide-y divide-border">
      {section.fields.map((field) => {
        const value = shownValue(field);
        const origin = originText(field.origin, view.access);
        // A conditional detail that doesn't apply today (spouse name for someone single) isn't a gap.
        const notNeeded = field.applies === false && !value;
        return (
          <div key={field.key} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-3 sm:gap-4">
            <dt className="flex flex-wrap items-center gap-2 text-body text-muted-foreground">
              {field.label}
              {field.hrOnly && <Badge variant="neutral">HR only</Badge>}
            </dt>
            <dd className="min-w-0 space-y-0.5 sm:col-span-2">
              <p className="break-words text-body">
                {value ?? <span className="text-muted-foreground">{notNeeded ? "Not needed" : emptyText(field)}</span>}
              </p>
              {notNeeded && <p className="text-caption text-muted-foreground">{conditionText(field, section)}</p>}
              {origin && <p className="text-caption text-muted-foreground">{origin}</p>}
              {view.access === "manage" && !field.editable && field.readOnlyReason && (
                <p className="text-caption text-muted-foreground">{field.readOnlyReason}</p>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The module's sections as cards; HR gets an Edit button on each section it can change. */
export function RecordSections({ view, onEdit }: { view: RecordModuleView; onEdit?: (section: ModuleSectionView) => void }) {
  return (
    <div className="space-y-section">
      {view.sections.map((section) => (
        <SectionCard
          key={section.code}
          title={section.title}
          actions={section.canEdit && onEdit ? (
            <Button variant="outline" onClick={() => onEdit(section)} aria-label={`Edit ${section.title}`}>
              <Pencil /> Edit
            </Button>
          ) : undefined}
        >
          <SectionDetails section={section} view={view} />
        </SectionCard>
      ))}
    </div>
  );
}

/** One editable detail in the dialog. "None" details get a tick box that stores N/A. */
function DetailInput({ field, value, onChange, disabled }: {
  field: ModuleFieldView; value: string; onChange: (next: string) => void; disabled: boolean;
}) {
  const none = isNone(field, value);
  const common = { value: none ? "" : value, disabled: disabled || none, placeholder: placeholderFor(field) };
  const control = field.type === "longText"
    ? <Textarea {...common} rows={3} maxLength={500} onChange={(e) => onChange(e.target.value)} />
    : field.type === "number"
      ? <Input {...common} type="number" inputMode="numeric" min={0} step={1} onChange={(e) => onChange(e.target.value)} />
    // Yes/no details come with their two options, so they pick like any other choice.
    : field.type === "choice" || field.type === "yesNo"
      ? (
        <NativeSelect value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          <option value="">Not set</option>
          {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </NativeSelect>
      )
      : <Input {...common} type={field.type === "date" ? "date" : field.type === "email" ? "email" : field.type === "phone" ? "tel" : "text"}
          maxLength={field.type === "email" ? 320 : 120} onChange={(e) => onChange(e.target.value)} />;
  return (
    <div className="space-y-2">
      <FormField label={field.kind === "optional" ? `${field.label} (optional)` : field.hrOnly ? `${field.label} (HR only)` : field.label}
        description={field.hint ?? undefined}>{control}</FormField>
      {field.kind === "none" && (
        <Label className="flex items-center gap-2 text-caption font-normal text-muted-foreground">
          <Checkbox checked={none} disabled={disabled} onCheckedChange={(checked) => onChange(checked ? "N/A" : "")} />
          {field.noneLabel ?? "They don't have one"}
        </Label>
      )}
    </div>
  );
}

/**
 * HR edits one section. Only changed details are sent, with the values HR started from: if someone else saved
 * in the meantime, nothing is overwritten and HR is asked to look again.
 */
function EditSectionDialog({ view, section, onClose, onSaved, fill, nextSection, onNextSection }: {
  view: RecordModuleView; section: ModuleSectionView; onClose: () => void; onSaved: (message: string) => void;
  /** Opened from Fill one by one, on the section being filled: Back to the list · Skip · Save & next. */
  fill?: FillQueue | null;
  /** Otherwise: the next section HR edits, for "Save & next section". */
  nextSection?: ModuleSectionView | null;
  onNextSection?: (section: ModuleSectionView) => void;
}) {
  const token = useAuthStore((state) => state.accessToken);
  const client = useQueryClient();
  const router = useRouter();
  // After saving: close, or go on (the next person in the queue, or the next section).
  const goOn = () => {
    if (fill?.nextHref) router.push(fill.nextHref);
    else if (nextSection && onNextSection) onNextSection(nextSection);
    else onClose();
  };
  const [draft, setDraft] = useState<Draft>(() => sectionDraft(section));
  // Conditional details show (and are saved) only while their deciding answer allows: pick "Married" and spouse
  // name appears; switch back to "Single" and anything typed there isn't sent.
  const visible = useMemo(() => section.fields.filter((field) => showsInDraft(field, section, draft)), [section, draft]);
  const changes = useMemo(() => sectionChanges({ ...section, fields: visible }, draft), [section, visible, draft]);
  // The mutation's variable says what to do after saving: close, or go on.
  const save = useMutation<{ saved: string[] }, Error, "close" | "next">({
    mutationFn: () =>
      EmsLifecycleService.saveSection(view.person.id, view.module.slug, section.code, { values: changes.values, expected: changes.expected }, token!),
    onSuccess: (result, after) => {
      void client.invalidateQueries({ queryKey: moduleQueryKey(view.person.id, view.module.slug) });
      void client.invalidateQueries({ queryKey: ["ems-record-changes", view.person.id] });
      void client.invalidateQueries({ queryKey: ["ems-module-people", view.module.slug] });
      void client.invalidateQueries({ queryKey: ["ems-lifecycle-employee", view.person.id] });
      onSaved(result.saved.length ? `${section.title} saved.` : "Nothing had changed.");
      if (after === "next") goOn(); else onClose();
    },
  });
  const canGoOn = fill ? !!fill.nextHref : !!nextSection;
  const stale = save.error instanceof LifecycleRequestError && save.error.status === 409;
  const busy = save.isPending;
  const readOnly = section.fields.filter((field) => !field.editable);
  function submit(event: FormEvent) {
    event.preventDefault();
    // Enter or the main button with nothing typed still moves on when there's somewhere to go.
    if (!changes.count && canGoOn && !stale) { goOn(); return; }
    if (changes.count && !stale) save.mutate(canGoOn ? "next" : "close");
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Edit {section.title.toLowerCase()}</DialogTitle>
            <DialogDescription>{view.person.legalName}. Every change is kept in the record&apos;s change history.</DialogDescription>
          </DialogHeader>
          {visible.filter((field) => field.editable).map((field) => (
            <DetailInput key={field.key} field={field} value={draft[field.key] ?? ""} disabled={busy || stale}
              onChange={(next) => setDraft((current) => ({ ...current, [field.key]: next }))} />
          ))}
          {readOnly.length > 0 && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-caption text-muted-foreground">
              <p className="font-medium text-foreground">Not changed here</p>
              <ul className="mt-1 space-y-1">
                {readOnly.map((field) => <li key={field.key}>{field.label}: {field.readOnlyReason}</li>)}
              </ul>
            </div>
          )}
          {save.error && (
            <p role="alert" className="text-body text-danger">
              {save.error.message}
            </p>
          )}
          {fill ? (
            // Fill one by one: back to the list, skip this person, or save and open the next one.
            <DialogFooter className="sm:justify-between">
              <Button type="button" variant="ghost" nativeButton={false} disabled={busy} render={<Link href={fill.back} />}>
                <ChevronLeft /> Back to the list
              </Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                {stale ? <Button type="button" variant="outline" onClick={onClose}>Close and see the latest</Button> : (
                  <>
                    {fill.nextHref && <Button type="button" variant="outline" nativeButton={false} disabled={busy}
                      render={<Link href={fill.nextHref} />}>Skip <ChevronRight /></Button>}
                    {fill.nextHref
                      ? <Button type="submit" disabled={busy}>{busy ? "Saving…" : <>Save &amp; next <ChevronRight /></>}</Button>
                      : <Button type="submit" disabled={busy || !changes.count}>{busy ? "Saving…" : "Save"}</Button>}
                  </>
                )}
              </div>
            </DialogFooter>
          ) : (
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{stale ? "Close and see the latest" : "Cancel"}</Button>
              {!stale && (nextSection ? (
                <>
                  <Button type="button" variant="outline" disabled={busy || !changes.count} onClick={() => save.mutate("close")}>
                    {busy ? "Saving…" : "Save"}
                  </Button>
                  <Button type="submit" disabled={busy}>{busy ? "Saving…" : <>Save &amp; next section <ChevronRight /></>}</Button>
                </>
              ) : <Button type="submit" disabled={busy || !changes.count}>{busy ? "Saving…" : changes.count > 1 ? `Save ${changes.count} changes` : "Save"}</Button>)}
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * HR: what changed in this module, newest first, with who and when. Folded by default to one line
 * ("12 changes · last 3 Dec 2026 by Jane Wanjiru"); "Show changes" opens the list.
 */
function ChangeHistory({ employeeId, slug }: { employeeId: string; slug: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const query = useQuery({
    queryKey: ["ems-record-changes", employeeId, slug],
    queryFn: () => EmsLifecycleService.changes(employeeId, token!, slug),
    enabled: !!token,
  });
  const changes = query.data ?? [];
  const summary = query.isLoading ? "Loading changes…" : query.error ? null : historySummary(changes, longDate);
  return (
    <SectionCard
      title="Change history"
      description={summary ?? "Every change made on this page: the old and new value, who and when."}
      actions={changes.length > 0 && (
        <Button variant="ghost" size="sm" type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
          {open ? "Hide changes" : "Show changes"} <ChevronDown className={open ? "rotate-180 transition-transform" : "transition-transform"} />
        </Button>
      )}
    >
      {query.error ? <ErrorState title="The change history couldn't be loaded" description={(query.error as Error).message} onRetry={() => void query.refetch()} />
        : !query.isLoading && !changes.length ? <p className="text-body text-muted-foreground">Details from the import, or added before this page, show as they were.</p>
        : open && (
          <ol id={listId} className="divide-y divide-border">
            {changes.map((change) => (
              <li key={change.id} className="space-y-0.5 py-2 first:pt-0 last:pb-0">
                <p className="text-body"><span className="font-medium">{change.label}</span>: {change.oldValue ?? "empty"} → {change.newValue ?? "empty"}</p>
                <p className="text-caption text-muted-foreground">{[change.changedByName, longDate(change.createdAt)].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ol>
        )}
    </SectionCard>
  );
}

/** The module's score for this person, with what's missing. */
function ModuleScore({ view }: { view: RecordModuleView }) {
  const completion = view.completion;
  if (!completion) return null;
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-card">
      <CompletionDonut percent={completion.percent} label={view.module.shortTitle} size="md" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{completion.percent}% complete · {completion.filled} of {completion.total} details</p>
        <p className="text-caption text-muted-foreground">
          {completion.gaps.length
            ? <span className="text-foreground"><span className="font-semibold">Missing:</span> <ShortList items={completion.gaps.map((gap) => gap.label)} /></span>
            : "Everything this module holds is filled in."}
          {view.access === "self" && completion.gaps.length > 0 && " Ask HR to add anything missing or fix anything wrong."}
        </p>
      </div>
    </div>
  );
}

function ModuleState({ query, label }: { query: { isLoading: boolean; error: unknown; refetch: () => unknown }; label: string }) {
  if (query.isLoading) return <LoadingState label={`Loading ${label}…`} />;
  if (query.error) return <ErrorState title={`${label.charAt(0).toUpperCase()}${label.slice(1)} couldn't be loaded`} description={(query.error as Error).message} onRetry={() => void query.refetch()} />;
  return null;
}

/** HR's page for one person's module: /ems/employees/<id>/modules/<slug>. */
/**
 * "Back to the profile": a real step back when the profile is the page before (so the profile's own Back still
 * goes to the list, not here again); opened in a new tab, it goes to the profile's Master Data section instead.
 */
function BackToProfile({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Button variant="outline" type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push(href))}>
      <ChevronLeft /> Back to the profile
    </Button>
  );
}

/** HR in a fill queue: which detail they're filling, how many are left, and who's next. */
/** Where a fill queue stands for this person: who's left, who's next and where "Back to the list" goes. */
function useFillQueue(slug: string, view: RecordModuleView | undefined, gap: string | null | undefined, department: string | null, from: string | null,
  previousId: string | null) {
  const token = useAuthStore((state) => state.accessToken);
  const people = useQuery({
    queryKey: ["ems-module-people", slug],
    queryFn: () => EmsLifecycleService.modulePeople(slug, token!),
    enabled: !!token && !!gap,
  });
  if (!gap || !view) return null;
  const queue = people.data ? fillQueue(people.data.people, gap, department) : null;
  const next = queue ? nextInQueue(queue, { id: view.person.id, name: view.person.legalName }) : null;
  const href = (id: string) => {
    const address = queueHref(employeeModuleHref(id, slug)!, gap, department);
    return from ? withReturn(address, from) : address;
  };
  // Who HR saved (or skipped) just before this person, to step back and check them.
  const previous = previousId && previousId !== view.person.id
    ? { name: people.data?.people.find((person) => person.id === previousId)?.name ?? "the previous person", href: href(previousId) }
    : null;
  return {
    gap,
    department,
    queue,
    next,
    nextHref: next ? withPrevious(href(next.id), view.person.id) : null,
    previous,
    stillMissing: !!queue?.some((person) => person.id === view.person.id),
    // Back to the list as it was left (filters, page, open dialog), or to the list filtered on this detail.
    back: from ?? `${queueHref(`/ems/lifecycle/${slug}`, gap, department)}#${PEOPLE_SECTION}`,
  };
}
type FillQueue = NonNullable<ReturnType<typeof useFillQueue>>;

function QueueBar({ fill, onFill }: { fill: FillQueue; onFill: (() => void) | null }) {
  const { gap, department, queue, next, nextHref, previous, stillMissing, back } = fill;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-card">
      <div className="min-w-0">
        <p className="font-semibold">Filling: {gap}{department ? ` · ${department}` : ""}</p>
        <p className="text-caption text-muted-foreground">
          {!queue ? "Counting who's left…" : `${queue.length} ${queue.length === 1 ? "person" : "people"} still missing it`}
          {queue && !stillMissing && " · done for this person"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {previous && <Button variant="ghost" nativeButton={false} render={<Link href={previous.href} />}><ChevronLeft /> Back to {previous.name}</Button>}
        {onFill && stillMissing && <Button onClick={onFill}><Pencil /> Fill it in</Button>}
        {next
          ? <Button variant={stillMissing ? "outline" : "default"} nativeButton={false}
              render={<Link href={nextHref!} />}>
              {stillMissing ? "Skip to" : "Next:"} {next.name}
            </Button>
          : queue && <Badge variant="success">Nobody else is missing it</Badge>}
        <Button variant="ghost" nativeButton={false} render={<Link href={back} />}>Back to the list</Button>
      </div>
    </div>
  );
}

/**
 * HR's page for one person's module: /ems/employees/<id>/modules/<slug>. Opened from a fill queue
 * (?gap=<detail>&department=<name>), it shows who's next and opens the section to fill straight away.
 */
export function EmployeeRecordModule({ employeeId, slug, gap, department, from, edit, previous }: {
  employeeId: string; slug: string; gap?: string | null; department?: string | null;
  /** In a fill queue: the person HR saved or skipped just before this one. */
  previous?: string | null;
  /** The list HR came from, to go back to as it was. */
  from?: string | null;
  /** Opened with the pencil: open the first section with a gap (or the first HR edits) straight away. */
  edit?: boolean;
}) {
  const token = useAuthStore((state) => state.accessToken);
  const emsHome = useEmsHome();
  const lifecycleCrumb = useLifecycleCrumb();
  const stage = lifecycleModule(slug);
  const [editing, setEditing] = useState<ModuleSectionView | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const query = useQuery({
    queryKey: moduleQueryKey(employeeId, slug),
    queryFn: () => EmsLifecycleService.employeeModule(employeeId, slug, token!),
    enabled: !!token && !!employeeId,
  });
  const view = query.data;
  const title = stage?.shortTitle ?? "Module";
  // In a fill queue: the section holding the detail being filled, if HR edits it here.
  const queueSection = gap && view ? view.sections.find((section) => section.canEdit && section.fields.some((field) => field.editable && field.label === gap)) ?? null : null;
  const stillMissing = !!gap && !!view?.completion?.gaps.some((g) => g.label === gap);
  // The pencil: the first section with something missing, else the first HR edits.
  const pencilSection = edit && view && !gap
    ? view.sections.find((section) => section.canEdit && section.fields.some((field) => field.editable && field.applies !== false && !field.display))
      ?? view.sections.find((section) => section.canEdit) ?? null
    : null;
  const openFirst = (queueSection && stillMissing ? queueSection : null) ?? pencilSection;
  // Arriving from the queue or the pencil opens that section once, so HR can type straight away.
  if (openFirst && openedFor !== employeeId && !editing) {
    setOpenedFor(employeeId);
    setEditing(openFirst);
  }
  const back = safeReturn(from);
  // Opened from the profile's "Change it in …" link: the way back is the profile, at the section it was in.
  const fromProfile = returnsToProfile(back);
  const fill = useFillQueue(slug, view, gap, department ?? null, fromProfile ? null : back, previous ?? null);
  // "Save & next section" goes to the next section HR edits (2.1 → 2.2 → 2.3).
  const editable = view?.sections.filter((section) => section.canEdit) ?? [];
  const nextAfter = (section: ModuleSectionView) => editable[editable.findIndex((s) => s.code === section.code) + 1] ?? null;
  return (
    <ProtectedRoute allowedRoles={[Role.SUPER_ADMIN, Role.ADMIN, Role.HR]}>
      <div className="min-w-0 space-y-section">
        <PageHeader
          title={view ? `${view.person.name} · ${title}` : title}
          description={view ? [view.person.legalName !== view.person.name ? `Legal name ${view.person.legalName}` : null,
            view.person.jobTitle, view.person.department, view.person.employeeCode].filter(Boolean).join(" · ") : stage?.title}
          breadcrumbs={[{ label: "EMS", href: emsHome }, lifecycleCrumb, { label: title, href: stage?.href }, { label: view?.person.name ?? "Person" }]}
          actions={(
            <>
              {back && (fromProfile
                ? <BackToProfile href={back} />
                : <Button variant="outline" nativeButton={false} render={<Link href={back} />}><ChevronLeft /> Back to the list</Button>)}
              {!fromProfile && <Button variant="outline" nativeButton={false} render={<Link href={`/ems/employees/${encodeURIComponent(employeeId)}`} />}>Full profile</Button>}
            </>
          )}
        />
        {fill && <QueueBar fill={fill} onFill={queueSection ? () => { setNotice(null); setEditing(queueSection); } : null} />}
        {notice && <p role="status" className="rounded-lg border border-success/30 bg-success-subtle px-3 py-2 text-body text-success">{notice}</p>}
        {!view ? <ModuleState query={query} label="this module" /> : (
          <>
            <ModuleScore view={view} />
            <RecordSections view={view} onEdit={(section) => { setNotice(null); setEditing(section); }} />
            <ChangeHistory employeeId={employeeId} slug={slug} />
            {editing && (
              <EditSectionDialog key={editing.code} view={view} section={editing} onClose={() => setEditing(null)} onSaved={setNotice}
                fill={fill && queueSection?.code === editing.code ? fill : null}
                nextSection={nextAfter(editing)} onNextSection={(next) => { setNotice(null); setEditing(next); }} />
            )}
          </>
        )}
      </div>
    </ProtectedRoute>
  );
}

/** The person's own module, read-only for now. */
function MyRecordModule({ slug }: { slug: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const query = useQuery({ queryKey: moduleQueryKey("me", slug), queryFn: () => EmsLifecycleService.myModule(slug, token!), enabled: !!token });
  if (!query.data) return <ModuleState query={query} label="your details" />;
  return (
    <div className="space-y-section">
      <ModuleScore view={query.data} />
      <p className="text-body text-muted-foreground">HR keeps these details up to date. Ask HR to fix anything wrong; you&apos;ll be able to update some yourself in a later update.</p>
      <RecordSections view={query.data} />
    </div>
  );
}

/**
 * A row of bars that open a group: the name in link colour with "›", a hand cursor and a hover background, so it
 * reads as something to click.
 */
function BarList({ rows, onOpen, max, valueText, label }: {
  rows: { key: string; label: string; value: number; max?: number; note?: string; tonePercent: number }[];
  onOpen: (index: number) => void; max: number; valueText: (value: number, row: { max?: number }) => string; label: string;
}) {
  return (
    <ul className="space-y-1" aria-label={label}>
      {rows.map((row, index) => (
        <li key={row.key}>
          <Button variant="ghost" onClick={() => onOpen(index)} aria-label={`Open ${row.label}`}
            className="group grid h-auto w-full cursor-pointer grid-cols-[minmax(0,11rem)_1fr_auto_auto] items-center gap-3 px-2 py-1.5 text-left font-normal whitespace-normal">
            <span className="truncate text-body font-medium text-primary group-hover:underline">{row.label}</span>
            <BandBar value={(row.max ?? max) ? (row.value / (row.max ?? max)) * 100 : 0} tonePercent={row.tonePercent} />
            <span className="text-caption tabular-nums text-muted-foreground">{valueText(row.value, row)}{row.note ? ` · ${row.note}` : ""}</span>
            <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** A small "‹ Page 2 of 50 ›" control. */
function Pager({ page, pages, from, to, total, onPage }: { page: number; pages: number; from: number; to: number; total: number; onPage: (page: number) => void }) {
  if (total <= 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-muted-foreground">
      <span className="tabular-nums">{from}–{to} of {total}</span>
      {pages > 1 && (
        <span className="flex items-center gap-1">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft /></Button>
          <span className="px-1 tabular-nums">Page {page} of {pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight /></Button>
        </span>
      )}
    </div>
  );
}

/** One person's row: name (opens their page), what's missing, their score, and a pencil (opens it ready to edit). */
function PersonRow({ person, href, from, showDepartment = true }: {
  person: ModulePeople["people"][number]; href: string; from: string; showDepartment?: boolean;
}) {
  return (
    // Goes by the list's own width, not the screen's (a dialog on a laptop is narrow too). Narrow: the details take the
    // full width, with the bar, % and pencil on one line under them. Wide: one line, the score level with the name.
    <li className="flex flex-col gap-1.5 py-2.5 @xl:flex-row @xl:items-start @xl:gap-3">
      <Link className="min-w-0 hover:underline @xl:flex-1" href={withReturn(href, from)}>
        <span className="font-medium">{person.name}</span>
        {person.preferredName && <span className="text-muted-foreground"> ({person.preferredName})</span>}
        {/* Each part kept whole when the line wraps ("Chief Commercial Officer" never splits across lines). */}
        <span className="block text-caption text-muted-foreground">
          {[person.employeeCode, person.jobTitle, showDepartment ? person.department : null].filter(Boolean).map((part, i) => (
            <Fragment key={i}>{i > 0 && " · "}<span className="whitespace-nowrap">{part}</span></Fragment>
          ))}
        </span>
        {person.missing.length > 0 && (
          <span className="block text-caption text-foreground">
            <span className="font-semibold">Missing:</span> <ShortList items={person.missing} />
          </span>
        )}
      </Link>
      <div className="flex items-center gap-2">
        <BandBar className="flex-1 @xl:w-20 @xl:flex-none" value={person.percent} label={`${person.name}: ${person.percent}%`} />
        <Badge variant={completionTone(person.percent)}>{person.percent}%</Badge>
        <Button variant="ghost" size="icon-sm" nativeButton={false} aria-label={`Edit ${person.name}`} title={`Edit ${person.name}`}
          render={<Link href={withReturn(href, from, true)} />}>
          <Pencil />
        </Button>
      </div>
    </li>
  );
}

type Group = { kind: "department" | "gap"; key: string; label: string };

/**
 * A department's or a gap's people in a dialog (full screen on a phone): its bar and figures on top, its people
 * lowest first, Fill one by one, and Previous / Next to step through the groups in the card's order.
 */
function GroupDialog({ slug, data, groups, index, from, onIndex, onClose }: {
  slug: string; data: ModulePeople; groups: Group[]; index: number; from: string; onIndex: (index: number) => void; onClose: () => void;
}) {
  const group = groups[index];
  const [search, setSearch] = useState("");
  const [narrow, setNarrow] = useState("");
  const [page, setPage] = useState(1);
  const PAGE = 25;
  const inGroup = filterPeople(data.people, group.kind === "department" ? { department: group.key } : { gap: group.key });
  const summary = groupSummary(inGroup);
  // The other filter, inside the group: a department's missing detail, or a gap's department.
  const gap = group.kind === "gap" ? group.key : narrow;
  const department = group.kind === "department" ? group.key : narrow;
  const shown = bestMatchFirst(sortPeople(filterPeople(inGroup, { search, ...(narrow ? (group.kind === "department" ? { gap: narrow } : { department: narrow }) : {}) }), "lowest"), search);
  const paged = pageOf(shown, page, PAGE);
  const queue = gap ? fillQueue(data.people, gap, department || null) : [];
  const personHref = (id: string) => gap ? queueHref(employeeModuleHref(id, slug)!, gap, department || null) : employeeModuleHref(id, slug)!;
  const previous = groups[index - 1];
  const next = groups[index + 1];
  const go = (to: number) => { setSearch(""); setNarrow(""); setPage(1); listRef.current?.scrollTo({ top: 0 }); onIndex(to); };
  // The figures sit at the top of the scrolling list, so they scroll away with it; the search row sticks to the top of
  // the list. Nothing is hidden or shown by code, so the list never jumps under your finger.
  const listRef = useRef<HTMLDivElement>(null);
  // A gap's figures are out of the people it applies to (spouse name: the married), not everyone.
  const gapRow = group.kind === "gap" ? data.gaps.find((g) => g.label === group.key) : undefined;
  const applies = gapRow?.applies ?? data.people.length;
  const departmentsHere = [...new Set(inGroup.map((person) => person.department ?? NO_DEPARTMENT))].sort();
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-3 sm:max-w-2xl max-sm:inset-0 max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none">
        <DialogHeader>
          <div className="flex items-start justify-between gap-3 pr-8">
            <DialogTitle>{group.kind === "gap" ? `Missing: ${group.label}` : group.label}</DialogTitle>
            <span className="shrink-0 text-caption tabular-nums text-muted-foreground">{index + 1} of {groups.length}</span>
          </div>
        </DialogHeader>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
          <DialogDescription render={<div />} className="pb-2">
            {group.kind === "department" ? (
              <span className="flex flex-col gap-1">
                <span className="flex items-center gap-3"><BandBar className="flex-1" value={summary.average} />
                  <span className="tabular-nums">{summary.average}% · {band(summary.average).word} · {summary.complete} of {summary.total} complete</span></span>
                <span>Most missing: {summary.top
                  ? <ShortList items={summary.top.labels} shown={1} after={`(${summary.top.missing}${summary.top.labels.length > 1 ? " each" : ""})`} />
                  : "nothing"}</span>
              </span>
            ) : (
              <span className="flex flex-col gap-1">
                <span className="flex items-center gap-3"><BandBar className="flex-1" value={applies ? (summary.total / applies) * 100 : 0}
                  tonePercent={haveShare(summary.total, applies)} />
                  <span className="tabular-nums">{summary.total} of {applies} {gapRow?.condition ? "it applies to" : "people"} missing it</span></span>
                {gapRow?.condition && <span>Only when {gapRow.condition}. Others aren&rsquo;t counted.</span>}
              </span>
            )}
          </DialogDescription>
          {/* Search and filter side by side, on a phone too: the search takes the room the filter leaves. */}
          <div className="sticky top-0 z-10 flex gap-control border-b border-border bg-popover py-2">
            <Input className="flex-1" type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search name or code" aria-label={`Search ${group.label} by name or code`} />
            {group.kind === "department" ? (
              <NativeSelect className="max-w-[45%] shrink-0" value={narrow} onChange={(e) => { setNarrow(e.target.value); setPage(1); }} aria-label="Missing detail">
                <option value="">Any missing detail</option>
                {summary.gaps.map((g) => <option key={g.label} value={g.label}>Missing {g.label.toLowerCase()} ({g.missing})</option>)}
              </NativeSelect>
            ) : (
              <NativeSelect className="max-w-[45%] shrink-0" value={narrow} onChange={(e) => { setNarrow(e.target.value); setPage(1); }} aria-label="Department">
                <option value="">Every department</option>
                {departmentsHere.map((name) => <option key={name} value={name}>{name}</option>)}
              </NativeSelect>
            )}
          </div>
          {paged.rows.length ? (
            <ul className="@container divide-y divide-border">
              {paged.rows.map((person) => <PersonRow key={person.id} person={person} href={personHref(person.id)} from={from} showDepartment={group.kind === "gap"} />)}
            </ul>
          ) : <EmptyState title="Nobody matches" description="Try another name or filter." />}
        </div>
        <Pager {...paged} total={shown.length} onPage={(to) => { setPage(to); listRef.current?.scrollTo({ top: 0 }); }} />
        <DialogFooter className="sm:justify-between">
          <div className="flex gap-2">
            <Button variant="outline" disabled={!previous} onClick={() => go(index - 1)}><ChevronLeft /> {previous ? previous.label : "Previous"}</Button>
            <Button variant="outline" disabled={!next} onClick={() => go(index + 1)}>{next ? next.label : "Next"} <ChevronRight /></Button>
          </div>
          {queue.length ? (
            <Button nativeButton={false} render={<Link href={withReturn(queueHref(employeeModuleHref(queue[0].id, slug)!, gap, department || null), from)} />}>
              <Pencil /> Fill one by one ({queue.length})
            </Button>
          ) : group.kind === "department" ? <span className="self-center text-caption text-muted-foreground">Pick a missing detail to fill one by one.</span> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Mirrors the top bar: hidden while scrolling down (past the top), shown again on scrolling up. */
function useTopBarShown() {
  const [shown, setShown] = useState(true);
  const last = useRef(0);
  useEffect(() => {
    last.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - last.current;
      if (y < 64) setShown(true);
      else if (delta > 8) setShown(false);
      else if (delta < -8) setShown(true);
      last.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return shown;
}

/** "Grouped by department": the department's heading with its size and average, in its band's colour. */
function DepartmentHeading({ name, continued, data }: { name: string | null; continued: boolean; data: ModulePeople }) {
  const row = data.departments.find((d) => d.name === name);
  const { tone, word } = band(row?.average ?? 0);
  return (
    <li className="bg-muted/50 px-2 py-1.5 text-caption font-semibold">
      {name ?? NO_DEPARTMENT}{continued ? " (continued)" : ""}
      {row && <span className="font-normal text-muted-foreground"> · {row.people} {row.people === 1 ? "person" : "people"} · </span>}
      {row && <span className={TEXT_COLOUR[tone]}>{row.average}% · {word}</span>}
    </li>
  );
}

/**
 * HR: everyone's score for this module. Gaps by detail and departments open a dialog each (with Previous / Next);
 * the People list below searches everyone, 25 a page, lowest % first unless sorted otherwise.
 */
function ModulePeopleList({ slug }: { slug: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // Filters, sort, page and an open dialog live in the address, so "Back to the list" from a person returns here as it was.
  const [state, setState] = useState<ListState>(() => listStateFrom(params));
  const update = (change: Partial<ListState>) => {
    const next = { ...state, ...change };
    setState(next);
    router.replace(`${pathname}${listQuery(next)}`, { scroll: false });
  };
  const { q: search, gap: missing, department, sort, page } = state;
  const barShown = useTopBarShown();
  const open = state.open ? { kind: state.open.split(":")[0] as Group["kind"], index: Number(state.open.split(":")[1]) } : null;
  const setOpen = (value: { kind: Group["kind"]; index: number } | null) => update({ open: value ? `${value.kind}:${value.index}` : "" });
  const from = `${pathname}${listQuery(state)}#${PEOPLE_SECTION}`;
  const query = useQuery({ queryKey: ["ems-module-people", slug], queryFn: () => EmsLifecycleService.modulePeople(slug, token!), enabled: !!token });
  const data = query.data;
  // Opening a person from the list (or a dialog) remembers the exact spot; "Back to the list" returns to it.
  const place = `list:${slug}`;
  const leavesForPerson = useCallback((href: string) => href.startsWith("/ems/employees/") && href.includes(`/modules/${slug}`), [slug]);
  useRememberPlace(place, leavesForPerson);
  useRestorePlace(place, !!data);
  // No remembered spot (e.g. the link opened in a new tab): go to the People list's top, once.
  useEffect(() => {
    if (!data || peekPlace(place) || window.location.hash !== `#${PEOPLE_SECTION}`) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    requestAnimationFrame(() => document.getElementById(PEOPLE_SECTION)?.scrollIntoView({ block: "start" }));
  }, [data, place]);
  // Best match first while searching (BEES's people search); the chosen sort otherwise. Grouped by department keeps
  // its groups (best match first inside each would split them), so there the chosen order stays.
  const shown = useMemo(() => {
    if (!data) return [];
    const sorted = sortPeople(filterPeople(data.people, { search, gap: missing, department }), sort);
    return sort === "department" ? sorted : bestMatchFirst(sorted, search);
  },
    [data, search, missing, department, sort]);
  if (!data) return <ModuleState query={query} label="everyone's details" />;
  const PAGE = 25;
  const paged = pageOf(shown, page, PAGE);
  const top = topGaps(data.gaps);
  const queue = missing ? fillQueue(data.people, missing, department || null) : [];
  const gapGroups: Group[] = data.gaps.filter((gap) => gap.missing > 0).map((gap) => ({ kind: "gap", key: gap.label, label: gap.label }));
  const departmentGroups: Group[] = data.departments.map((row) => ({ kind: "department", key: row.name ?? NO_DEPARTMENT, label: row.name ?? NO_DEPARTMENT }));

  return (
    <div className="space-y-section">
      {/* On a phone: Average and Complete side by side, Most often missing across both under them. */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <BandTile label="Average for current staff" value={`${data.average}%`} percent={data.average} />
        <BandTile label="Complete" value={`${data.complete} of ${data.people.length}`} percent={haveShare(data.people.length - data.complete, data.people.length)}
          note={`${haveShare(data.people.length - data.complete, data.people.length)}% of staff`} />
        <BandTile className="col-span-2 sm:col-span-1" label="Most often missing" value={<span className="text-body font-semibold">{top
          ? <ShortList items={top.labels} shown={1} after={`(${top.missing}${top.labels.length > 1 ? " each" : ""})`} />
          : "Nothing"}</span>}
          percent={top ? haveShare(top.missing, data.people.length) : 100} note={top ? `${haveShare(top.missing, data.people.length)}% have it` : undefined} />
      </div>
      <div className="grid gap-section lg:grid-cols-2">
        <SectionCard title="Gaps by detail" description="Click a detail to see who's missing it and fill it in.">
          {gapGroups.length ? (
            <BarList label="Gaps by detail" max={data.people.length} onOpen={(index) => setOpen({ kind: "gap", index })}
              rows={data.gaps.filter((gap) => gap.missing > 0).map((gap) => ({ key: gap.label, label: gap.label, value: gap.missing,
                // A conditional detail is out of the people it applies to: spouse name, 1 of 1 married, not 1 of 1,320.
                max: gap.applies, note: gap.condition ? `only when ${gap.condition}` : undefined,
                tonePercent: haveShare(gap.missing, gap.applies) }))}
              valueText={(value, row) => (row.max === data.people.length ? `${value}` : `${value} of ${row.max}`)} />
          ) : <p className="text-body text-muted-foreground">Nobody is missing anything here.</p>}
        </SectionCard>
        <SectionCard title="By department" description="Click a department to see its people, lowest first.">
          <BarList label="By department" max={100} onOpen={(index) => setOpen({ kind: "department", index })}
            rows={data.departments.map((row) => ({ key: row.name ?? NO_DEPARTMENT, label: row.name ?? NO_DEPARTMENT, value: row.average,
              note: `${row.complete} of ${row.people} complete`, tonePercent: row.average }))}
            valueText={(value) => `${value}% · ${band(value).word}`} />
        </SectionCard>
      </div>
      <div id={PEOPLE_SECTION} className="scroll-mt-24">
        <SectionCard title="People" description="Everyone, 25 a page. Search, filter or sort; open someone to see and edit their details."
          actions={queue.length ? (
            <Button nativeButton={false} render={<Link href={withReturn(queueHref(employeeModuleHref(queue[0].id, slug)!, missing, department || null), from)} />}>
              <Pencil /> Fill one by one ({queue.length})
            </Button>
          ) : undefined}>
          {/* Stays in view while the list scrolls, just under the top bar, and never hides: when the top bar slides away
              it slides up by the bar's height with the same motion, so the two move as one. On a phone: search on its
              own line, the three filters side by side under it. */}
          <div className={cn("sticky top-14 z-20 -mx-card grid grid-cols-3 gap-control border-b border-border bg-card px-card py-2 transition-transform duration-300 will-change-transform motion-reduce:transition-none sm:flex",
            barShown ? "translate-y-0" : "-translate-y-14")}>
            <Input className="col-span-3 sm:min-w-48 sm:flex-1" type="search" value={search} onChange={(e) => update({ q: e.target.value, page: 1 })} placeholder="Search name or code" aria-label="Search people by name or code" />
            <NativeSelect value={missing} onChange={(e) => update({ gap: e.target.value, page: 1 })} aria-label="Missing detail">
              <option value="">Any detail</option>
              {data.gaps.filter((gap) => gap.missing > 0).map((gap) => <option key={gap.label} value={gap.label}>Missing {gap.label.toLowerCase()} ({gap.missing})</option>)}
            </NativeSelect>
            <NativeSelect value={department} onChange={(e) => update({ department: e.target.value, page: 1 })} aria-label="Department">
              <option value="">Every department</option>
              {data.departments.map((row) => <option key={row.name ?? NO_DEPARTMENT} value={row.name ?? NO_DEPARTMENT}>{row.name ?? NO_DEPARTMENT} ({row.people})</option>)}
            </NativeSelect>
            <NativeSelect value={sort} onChange={(e) => update({ sort: e.target.value as PeopleSort, page: 1 })} aria-label="Sort">
              {PEOPLE_SORTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </NativeSelect>
          </div>
          {paged.rows.length ? (
            <ul className="@container divide-y divide-border">
              {(sort === "department" ? departmentHeadings(paged.rows, shown[paged.from - 2]) : paged.rows.map((row) => ({ row, heading: null })))
                .map(({ row: person, heading }) => (
                  <Fragment key={person.id}>
                    {heading && <DepartmentHeading name={heading.name} continued={heading.continued} data={data} />}
                    <PersonRow person={person} from={from} showDepartment={sort !== "department"}
                      href={missing ? queueHref(employeeModuleHref(person.id, slug)!, missing, department || null) : employeeModuleHref(person.id, slug)!} />
                  </Fragment>
                ))}
            </ul>
          ) : <EmptyState title="Nobody matches" description="Try another name, detail or department." />}
          <Pager {...paged} total={shown.length} onPage={(next) => update({ page: next })} />
        </SectionCard>
      </div>
      {open && (open.kind === "gap" ? gapGroups : departmentGroups)[open.index] && (
        <GroupDialog key={open.kind} slug={slug} data={data} from={from}
          groups={open.kind === "gap" ? gapGroups : departmentGroups} index={open.index}
          onIndex={(index) => setOpen({ kind: open.kind, index })} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

/**
 * The module's life-cycle page (/ems/lifecycle/<slug>): HR, Admin and Super Admin see everyone's scores and open
 * each person; everyone else sees their own details.
 */
/** HOD: their department's contacts for this module, A to Z, searchable (Module 3: next of kin and emergency contact). */
function HodContacts({ slug }: { slug: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["ems-module-contacts", slug], queryFn: () => EmsLifecycleService.moduleContacts(slug, token!), enabled: !!token });
  const data = query.data;
  if (!data) return <ModuleState query={query} label="your department's contacts" />;
  // BEES's people search: name, preferred name or code, every word in any order, best match first.
  const searchable = data.people.map((person) => ({ ...person, name: person.fullName, shownName: person.name, percent: 0, department: null, missing: [] as string[] }));
  const shown = bestMatchFirst(searchable.filter((person) => searchRank(person, search) !== null), search)
    .map((person) => ({ ...person, name: person.shownName }));
  const paged = pageOf(shown, page, 25);
  return (
    <SectionCard title={`${data.department ?? "Your department"}: contacts`}
      description={`${data.sections.map((section) => section.title).join(", ")} for everyone in your department. Only HR can change them.`}>
      <Input className="max-w-xs" type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
        placeholder="Search name or code" aria-label="Search your department by name or code" />
      {paged.rows.length ? (
        <ul className="divide-y divide-border">
          {paged.rows.map((person) => (
            <li key={person.id} className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-3">
              <div className="min-w-0">
                <p className="font-medium">{person.name}</p>
                {person.jobTitle && <p className="text-caption text-muted-foreground">{person.jobTitle}</p>}
              </div>
              <dl className="grid gap-1 text-caption sm:col-span-2 sm:grid-cols-2">
                {data.sections.length > 0 && person.details.map((detail) => (
                  <div key={detail.key} className="min-w-0">
                    <dt className="text-muted-foreground">{detail.label}</dt>
                    <dd className="break-words">{detail.display ?? <span className="text-muted-foreground">Not provided</span>}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="Nobody matches" description="Try another name." />}
      <Pager {...paged} total={shown.length} onPage={setPage} />
    </SectionCard>
  );
}

export function RecordModuleLanding({ slug }: { slug: string }) {
  const role = useAuthStore((state) => state.user?.roleLevel);
  const manager = canViewDepartments(role);
  const hod = role === "HOD" && HOD_CONTACT_SLUGS.includes(slug);
  const emsHome = useEmsHome();
  const lifecycleCrumb = useLifecycleCrumb();
  const stage = lifecycleModule(slug);
  return (
    <ProtectedRoute>
      <div className="min-w-0 space-y-section">
        <PageHeader
          title={stage?.title ?? "Module"}
          description={manager ? stage?.purpose : "Your details in this part of your record."}
          breadcrumbs={[{ label: "EMS", href: emsHome }, lifecycleCrumb, { label: stage?.shortTitle ?? "Module" }]}
          actions={manager ? undefined : <BackToMyProfile />}
        />
        {manager ? <ModulePeopleList slug={slug} /> : (
          <>
            {hod && <HodContacts slug={slug} />}
            <MyRecordModule slug={slug} />
          </>
        )}
      </div>
    </ProtectedRoute>
  );
}
