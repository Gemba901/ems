"use client";
// Employee: read the issued JD and click "I've read and accept this". HR/HOD looking at someone else see the status only.

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TenantFileLink } from "@/components/files/TenantFileLink";
import { useAuthStore } from "@/store/auth.store";
import { EMPLOYMENT_QUERY_KEY, EmsEmploymentService } from "@/services/ems-employment.service";
import type { CurrentJobDescription } from "./employment-types";
import { longDateTime } from "./employment-format";

/** The JD itself: the uploaded file or the typed text. */
export function JobDescriptionContent({ fileUrl, fileName, body }: { fileUrl: string | null; fileName: string | null; body: string | null }) {
  if (fileUrl)
    return (
      <TenantFileLink href={fileUrl} className="inline-flex items-center gap-2 text-body text-primary underline-offset-4 hover:underline">
        <FileText className="size-4" aria-hidden /> {fileName || "Download the job description"}
      </TenantFileLink>
    );
  if (body)
    return <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-3 text-body">{body}</div>;
  return <p className="text-caption text-muted-foreground">This version has no content.</p>;
}

export function JdAcknowledgementPanel({ jobDescription, self }: { jobDescription: CurrentJobDescription | null; self: boolean }) {
  const token = useAuthStore((s) => s.accessToken);
  const client = useQueryClient();
  const acknowledge = useMutation({
    mutationFn: (issueId: string) => EmsEmploymentService.acknowledge(issueId, token ?? ""),
    onSuccess: () => client.invalidateQueries({ queryKey: [EMPLOYMENT_QUERY_KEY] }),
  });

  if (!jobDescription)
    return <p className="text-body text-muted-foreground">No job description has been published for this position yet.</p>;

  const { issue } = jobDescription;
  // Before it is issued, staff don't see the JD; HR and the HOD can already read it.
  if (!issue && self)
    return <p className="text-body text-muted-foreground">Your job description hasn&apos;t been issued to you yet. HR will send it when it&apos;s ready.</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">Version {jobDescription.version}</p>
        {!issue ? <Badge variant="warning">Not issued</Badge>
          : issue.acknowledgedAt ? <Badge variant="success">Acknowledged</Badge>
          : <Badge variant="info">Awaiting acknowledgement</Badge>}
      </div>
      <JobDescriptionContent {...jobDescription} />
      {issue && (
        <p className="text-caption text-muted-foreground">
          Issued {longDateTime(issue.issuedAt)}
          {issue.acknowledgedAt && ` · acknowledged ${longDateTime(issue.acknowledgedAt)}`}
        </p>
      )}
      {self && issue && !issue.acknowledgedAt && (
        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <p className="text-body">Read the job description above. Accepting records today&apos;s date against version {jobDescription.version}.</p>
          <Button onClick={() => acknowledge.mutate(issue.id)} disabled={acknowledge.isPending || !token}>
            <CheckCircle2 aria-hidden /> {acknowledge.isPending ? "Saving…" : "I've read and accept this"}
          </Button>
          {acknowledge.error && <p role="alert" className="text-caption text-danger">{acknowledge.error.message}</p>}
        </div>
      )}
    </div>
  );
}
