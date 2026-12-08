"use client";
// HR/HOD: one JD per position (department + job title), versions (file upload or text), issuing, and who hasn't acknowledged.

import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderOpen, Send, Upload } from "lucide-react";
import { DataTable } from "@/components/patterns/DataTable";
import { FormField } from "@/components/patterns/FormField";
import { ConfirmDialog } from "@/components/patterns/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TenantFileLink } from "@/components/files/TenantFileLink";
import { useAuthStore } from "@/store/auth.store";
import { uploadImage } from "@/services/uploads.service";
import { EMPLOYMENT_QUERY_KEY, EmsEmploymentService } from "@/services/ems-employment.service";
import type { JobDescriptionPosition, PublishVersionInput } from "./employment-types";
import { acknowledgementSummary } from "./renewal-status";
import { longDateTime, shortDate } from "./employment-format";
import { JobDescriptionContent } from "./JdAcknowledgementPanel";

/** PDF and Word only: the upload service also takes images and spreadsheets, which aren't JDs. */
const JD_FILE_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
const MAX_BYTES = 20 * 1024 * 1024;
const positionId = (p: JobDescriptionPosition) => `${p.departmentId}:${p.jobTitle.toLowerCase().replace(/\s+/g, "")}`;

export function useJobDescriptions(enabled = true) {
  const token = useAuthStore((s) => s.accessToken);
  return useQuery({
    queryKey: [EMPLOYMENT_QUERY_KEY, "job-descriptions"],
    queryFn: () => EmsEmploymentService.jobDescriptions(token ?? ""),
    enabled: !!token && enabled,
  });
}

function positionStatus(p: JobDescriptionPosition) {
  if (!p.latestVersion) return <Badge variant="warning">No JD yet</Badge>;
  if (p.notIssued > 0) return <Badge variant="warning">{p.notIssued} not issued</Badge>;
  if (p.notAcknowledged > 0) return <Badge variant="info">{p.notAcknowledged} awaiting</Badge>;
  return <Badge variant="success">All acknowledged</Badge>;
}

export function JobDescriptionLibrary() {
  const query = useJobDescriptions();
  const [openId, setOpenId] = useState<string | null>(null);
  const positions = query.data ?? [];
  const open = positions.find((p) => positionId(p) === openId) ?? null;
  const departments = [...new Map(positions.map((p) => [p.departmentId, p.departmentName ?? "No department"])).entries()];

  return (
    <>
      <DataTable
        caption="Job descriptions by position"
        rows={positions}
        getRowId={positionId}
        loading={query.isLoading}
        error={query.error?.message}
        onRetry={() => query.refetch()}
        emptyTitle="No positions yet. Positions appear once people have a department and job title."
        searchText={(p) => `${p.jobTitle} ${p.departmentName ?? ""}`}
        filters={[
          { id: "department", label: "Department", options: departments.map(([value, label]) => ({ value, label })) },
          { id: "status", label: "Status", options: [
            { value: "none", label: "No JD yet" },
            { value: "notIssued", label: "Not issued to everyone" },
            { value: "awaiting", label: "Awaiting acknowledgement" },
            { value: "done", label: "All acknowledged" },
          ] },
        ]}
        matchesFilters={(p, values) => {
          const { department, status } = values.filters;
          if (department && p.departmentId !== department) return false;
          if (status === "none") return !p.latestVersion;
          if (status === "notIssued") return !!p.latestVersion && p.notIssued > 0;
          if (status === "awaiting") return !!p.latestVersion && p.notAcknowledged > 0;
          if (status === "done") return !!p.latestVersion && p.notIssued === 0 && p.notAcknowledged === 0;
          return true;
        }}
        columns={[
          { id: "position", header: "Position", cell: (p) => <span className="font-medium">{p.jobTitle}</span>, sortValue: (p) => p.jobTitle },
          { id: "department", header: "Department", cell: (p) => p.departmentName ?? "—", sortValue: (p) => p.departmentName },
          { id: "holders", header: "Holders", cell: (p) => p.holderCount, sortValue: (p) => p.holderCount },
          { id: "version", header: "Current version", cell: (p) => p.latestVersion ? `v${p.latestVersion.version} · ${shortDate(p.latestVersion.publishedAt)}` : "—",
            sortValue: (p) => p.latestVersion?.version ?? 0 },
          { id: "acknowledged", header: "Acknowledged", cell: (p) => acknowledgementSummary(p.holderCount, p.notIssued, p.notAcknowledged, !!p.latestVersion) },
          { id: "status", header: "Status", cell: positionStatus,
            sortValue: (p) => (!p.latestVersion ? 0 : p.notIssued ? 1 : p.notAcknowledged ? 2 : 3) },
        ]}
        rowActions={(p) => (
          <Button variant="outline" size="sm" onClick={() => setOpenId(positionId(p))}>
            <FolderOpen aria-hidden /> Open
          </Button>
        )}
      />
      <Sheet open={!!open} onOpenChange={(value) => { if (!value) setOpenId(null); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {open && <PositionPanel position={open} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function PositionPanel({ position }: { position: JobDescriptionPosition }) {
  const token = useAuthStore((s) => s.accessToken);
  const client = useQueryClient();
  const [confirmIssue, setConfirmIssue] = useState(false);
  const latest = position.latestVersion;
  const issue = useMutation({
    mutationFn: (args: { versionId: string; employeeIds?: string[] }) => EmsEmploymentService.issue(args.versionId, token ?? "", args.employeeIds),
    onSuccess: () => client.invalidateQueries({ queryKey: [EMPLOYMENT_QUERY_KEY] }),
  });

  return (
    <>
      <SheetHeader>
        <SheetTitle>{position.jobTitle}</SheetTitle>
        <SheetDescription>
          {position.departmentName ?? "No department"} · {position.holderCount === 1 ? "1 person" : `${position.holderCount} people`} in this position
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-section px-4 pb-6">
        <section className="space-y-3">
          <h3 className="text-section-title">Current version</h3>
          {latest ? (
            <>
              <p className="text-caption text-muted-foreground">Version {latest.version}, published {longDateTime(latest.publishedAt)}</p>
              <JobDescriptionContent {...latest} />
              {position.notIssued > 0 && (
                <Button onClick={() => setConfirmIssue(true)} disabled={issue.isPending}>
                  <Send aria-hidden /> Issue to {position.notIssued === 1 ? "1 person" : `${position.notIssued} people`} without it
                </Button>
              )}
              {issue.error && <p role="alert" className="text-caption text-danger">{issue.error.message}</p>}
              {issue.isSuccess && <p role="status" className="text-caption text-success">Issued. They&apos;ve been notified to read and acknowledge it.</p>}
            </>
          ) : <p className="text-body text-muted-foreground">No job description yet. Publish the first version below.</p>}
        </section>

        <section className="space-y-3">
          <h3 className="text-section-title">{latest ? "Publish a new version" : "Publish version 1"}</h3>
          <p className="text-caption text-muted-foreground">
            Publishing sends it to everyone in this position and notifies them to read and acknowledge it. People who acknowledged an earlier version will need to acknowledge the new one.
          </p>
          <PublishForm position={position} />
        </section>

        <section className="space-y-3">
          <h3 className="text-section-title">People in this position</h3>
          {position.holders.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {position.holders.map((h) => (
                <li key={h.employeeId} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="font-medium">{h.name}</p>
                    {h.employeeCode && <p className="text-caption text-muted-foreground">{h.employeeCode}</p>}
                  </div>
                  {!latest ? <Badge variant="neutral">No JD yet</Badge>
                    : !h.issuedAt ? (
                      <span className="flex items-center gap-2">
                        <Badge variant="warning">Not issued</Badge>
                        <Button size="sm" variant="outline" disabled={issue.isPending}
                          onClick={() => issue.mutate({ versionId: latest.id, employeeIds: [h.employeeId] })}>Issue</Button>
                      </span>
                    ) : h.acknowledgedAt ? <Badge variant="success">Acknowledged {shortDate(h.acknowledgedAt)}</Badge>
                    : <Badge variant="info">Issued {shortDate(h.issuedAt)}, awaiting</Badge>}
                </li>
              ))}
            </ul>
          ) : <p className="text-body text-muted-foreground">Nobody active holds this position now.</p>}
        </section>

        {position.versions.length > 1 && (
          <section className="space-y-3">
            <h3 className="text-section-title">All versions</h3>
            <ul className="space-y-1 text-body">
              {position.versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">v{v.version}</span>
                  <span className="text-caption text-muted-foreground">{shortDate(v.publishedAt)}</span>
                  {v.fileUrl
                    ? <TenantFileLink href={v.fileUrl} className="text-caption text-primary underline-offset-4 hover:underline">{v.fileName || "File"}</TenantFileLink>
                    : <span className="text-caption text-muted-foreground">Text</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {latest && (
        <ConfirmDialog
          open={confirmIssue}
          onOpenChange={setConfirmIssue}
          title={`Issue version ${latest.version}?`}
          description={`${position.notIssued === 1 ? "1 person" : `${position.notIssued} people`} in ${position.jobTitle} will be asked to read and accept it.`}
          confirmLabel="Issue"
          onConfirm={() => { issue.mutate({ versionId: latest.id }); setConfirmIssue(false); }}
        />
      )}
    </>
  );
}

function PublishForm({ position }: { position: JobDescriptionPosition }) {
  const token = useAuthStore((s) => s.accessToken);
  const client = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [body, setBody] = useState(position.latestVersion?.body ?? "");
  const [fileError, setFileError] = useState("");

  const publish = useMutation({
    mutationFn: async () => {
      const base: PublishVersionInput = { departmentId: position.departmentId, jobTitle: position.jobTitle };
      if (mode === "text") return EmsEmploymentService.publishVersion({ ...base, body: body.trim() }, token ?? "");
      if (!file) throw new Error("Choose a file first.");
      const uploaded = await uploadImage(file, "ems/job-descriptions", token ?? "");
      return EmsEmploymentService.publishVersion({ ...base, fileUrl: uploaded.fileUrl, fileName: file.name }, token ?? "");
    },
    onSuccess: () => {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      client.invalidateQueries({ queryKey: [EMPLOYMENT_QUERY_KEY] });
    },
  });

  const pickFile = (picked: File | null) => {
    setFileError("");
    publish.reset();
    if (picked && !JD_FILE_TYPES.includes(picked.type)) { setFileError("Choose a PDF or Word (.docx) file."); setFile(null); return; }
    if (picked && picked.size > MAX_BYTES) { setFileError("The file is larger than 20 MB."); setFile(null); return; }
    setFile(picked);
  };

  const ready = mode === "file" ? !!file : !!body.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) publish.mutate();
  };

  return (
    <form onSubmit={submit} className="grid gap-control">
      <Tabs value={mode} onValueChange={(value) => { setMode(value as "file" | "text"); publish.reset(); }}>
        <TabsList aria-label="Job description format">
          <TabsTrigger value="file">Upload a file</TabsTrigger>
          <TabsTrigger value="text">Type the text</TabsTrigger>
        </TabsList>
        <TabsContent value="file" className="pt-3">
          <FormField label="File" description="PDF or Word (.docx), up to 20 MB." error={fileError || undefined}>
            <Input ref={fileInput} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)} disabled={publish.isPending} />
          </FormField>
        </TabsContent>
        <TabsContent value="text" className="pt-3">
          <FormField label="Job description" description="Purpose, duties, reporting line, requirements.">
            <Textarea value={body} rows={12} maxLength={50000} onChange={(e) => setBody(e.target.value)} disabled={publish.isPending} />
          </FormField>
        </TabsContent>
      </Tabs>
      {publish.error && <p role="alert" className="text-caption text-danger">{publish.error.message}</p>}
      {publish.isSuccess && (
        <p role="status" className="text-caption text-success">
          Published{publish.data.issued ? ` and sent to ${publish.data.issued === 1 ? "1 person" : `${publish.data.issued} people`} to acknowledge` : ". Nobody active holds this position yet"}.
        </p>
      )}
      <div>
        <Button type="submit" disabled={!ready || publish.isPending}>
          <Upload aria-hidden /> {publish.isPending ? "Publishing…" : `Publish version ${(position.latestVersion?.version ?? 0) + 1}`}
        </Button>
      </div>
    </form>
  );
}
