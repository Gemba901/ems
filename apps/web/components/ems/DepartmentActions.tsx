"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/patterns/FormField";
import { ConfirmDialog } from "@/components/patterns/ConfirmDialog";
import { useAuthStore } from "@/store/auth.store";
import { EmsOrganisationService } from "@/services/ems-organisation.service";

const DIRECTORY = ["ems-department-directory"];

/** Add or rename a department: one name field, the server's reason shown if it refuses. */
function NameDialog({ open, onOpenChange, title, description, initial, saveLabel, onSave }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; initial: string; saveLabel: string;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(name);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The department couldn't be saved.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) { setError(null); setName(initial); onOpenChange(next); } }}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <FormField label="Department name" required error={error ?? undefined}>
            <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={160} autoFocus />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving || !name.trim() || name.trim() === initial}>{saving ? "Saving…" : saveLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Add department" for the Organisation page header. */
export function AddDepartmentButton({ onDone, className }: { onDone: (message: string) => void; className?: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" className={className} onClick={() => setOpen(true)}><Plus aria-hidden="true" /> Add department</Button>
      {open && (
        <NameDialog
          open={open} onOpenChange={setOpen} initial="" saveLabel="Add"
          title="Add a department"
          description="Imports match departments by name, so use the name your staff sheet uses."
          onSave={async (name) => {
            const created = await EmsOrganisationService.createDepartment(name, token!);
            await queryClient.invalidateQueries({ queryKey: DIRECTORY });
            onDone(`“${created.name}” was added.`);
          }}
        />
      )}
    </>
  );
}

/** Rename and Delete for a department's own page. Delete checks first and explains anything that blocks it. */
export function DepartmentActions({ id, name, onRenamed }: { id: string; name: string; onRenamed: (message: string) => void }) {
  const token = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [checking, setChecking] = useState(false);
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  async function startDelete() {
    setChecking(true);
    setCheckError(null);
    try {
      const check = await EmsOrganisationService.deleteCheck(id, token!);
      if (check.reasons.length) setBlocked(check.reasons);
      else setConfirming(true);
    } catch (e) {
      setCheckError(e instanceof Error ? e.message : "Couldn't check whether this department can be deleted.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => setRenaming(true)}><Pencil aria-hidden="true" /> Rename</Button>
      <Button type="button" variant="outline" size="sm" disabled={checking} onClick={() => void startDelete()}>
        <Trash2 aria-hidden="true" /> {checking ? "Checking…" : "Delete"}
      </Button>
      {checkError && <p role="alert" className="w-full text-caption text-danger">{checkError}</p>}

      {renaming && (
        <NameDialog
          open={renaming} onOpenChange={setRenaming} initial={name} saveLabel="Rename"
          title={`Rename “${name}”`}
          description="Everyone in it moves with it. Open imports that name the old name are updated to the new one."
          onSave={async (next) => {
            const result = await EmsOrganisationService.renameDepartment(id, next, token!);
            await queryClient.invalidateQueries({ queryKey: DIRECTORY });
            onRenamed(result.importRecordsUpdated
              ? `Renamed to “${result.name}”; ${result.importRecordsUpdated} open import record${result.importRecordsUpdated === 1 ? "" : "s"} updated too.`
              : `Renamed to “${result.name}”.`);
          }}
        />
      )}

      <Dialog open={!!blocked} onOpenChange={(next) => { if (!next) setBlocked(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>“{name}” can’t be deleted yet</DialogTitle>
            <DialogDescription>Deleting would leave records pointing at a department that no longer exists. First:</DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-body">{blocked?.map((reason) => <li key={reason}>{reason}</li>)}</ul>
          <DialogFooter><Button type="button" onClick={() => setBlocked(null)}>OK</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirming} onOpenChange={setConfirming} destructive confirmLabel="Delete department"
        title={`Delete “${name}”?`}
        description="Nobody is in it and nothing else uses it. This can’t be undone."
        onConfirm={async () => {
          await EmsOrganisationService.deleteDepartment(id, token!);
          await queryClient.invalidateQueries({ queryKey: DIRECTORY });
          router.push("/ems/organisation");
        }}
      />
    </div>
  );
}
