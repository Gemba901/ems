"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Eye } from "lucide-react";
import { TenantImage } from "@/components/files/TenantImage";
import { ErrorState } from "@/components/patterns/ErrorState";
import { LoadingState } from "@/components/patterns/LoadingState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/store/auth.store";
import { identityProofTypes } from "./identity-fields";

type Proof = { name: string; url: string; isPdf: boolean };

export function IdentityProofPreview({ proofAssetId }: { proofAssetId: string }) {
  const token = useAuthStore(state => state.accessToken);
  const request = useRef<AbortController | null>(null);
  const [proof, setProof] = useState<Proof | null>(null);
  const [failed, setFailed] = useState(false);
  const [unreadable, setUnreadable] = useState(false);

  useEffect(() => () => request.current?.abort(), []);

  async function loadProof() {
    if (!token) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    setProof(null);
    const path = `/api/uploads/files/${encodeURIComponent(proofAssetId)}`;
    // Fetch through the private file endpoint once. A local URL lets the browser
    // display a PDF even when the original response specifies an attachment.
    try {
      const response = await apiClient(path, { signal: controller.signal }, token);
      if (!response.ok) throw new Error("File unavailable");
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const type = blob.type.split(";")[0];
      if (!blob.size || !identityProofTypes.includes(type)) throw new Error("Invalid proof");
      const isPdf = type === "application/pdf";
      const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1];
      const name = filename || `supporting-proof.${type.split("/")[1]}`;
      const url = URL.createObjectURL(blob);
      controller.signal.addEventListener("abort", () => URL.revokeObjectURL(url), { once: true });
      setUnreadable(isPdf && navigator.pdfViewerEnabled === false);
      setProof({ url, name, isPdf });
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    }
  }

  return <Dialog onOpenChange={open => {
    if (open) void loadProof();
    else {
      request.current?.abort();
      setProof(null);
    }
  }}>
    <DialogTrigger render={<Button type="button" variant="outline" className="w-fit" />}>
      <Eye aria-hidden="true" /> Preview supporting proof
    </DialogTrigger>
    <DialogContent className="max-h-[92dvh] grid-cols-1 overflow-y-auto sm:max-w-4xl">
      <DialogHeader className="pr-10"><DialogTitle>Supporting proof</DialogTitle></DialogHeader>
      {!token || failed ? <ErrorState
        title="Unable to load supporting proof"
        description="Check your connection and access to this file."
        onRetry={() => void loadProof()}
      /> : proof ? <ProofContent proof={proof} unreadable={unreadable} onError={() => setUnreadable(true)} />
        : <LoadingState label="Loading supporting proof…" />}
    </DialogContent>
  </Dialog>;
}

function ProofContent({ proof, unreadable, onError }: { proof: Proof; unreadable: boolean; onError: () => void }) {
  return <>
    <p className="break-all text-caption text-muted-foreground">{proof.name}</p>
    {unreadable ? <ErrorState title="Preview unavailable" description="Download the file to view it on this device." />
      : <div className="flex h-[65dvh] min-h-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
        {proof.isPdf
          ? <iframe title="Supporting proof PDF" src={proof.url} className="size-full" />
          : <TenantImage src={proof.url} alt="Supporting proof" className="size-full object-contain" onError={onError} />}
      </div>}
    <DialogFooter>
      <Button nativeButton={false} render={<a href={proof.url} download={proof.name} />}>
        <Download aria-hidden="true" /> Download
      </Button>
    </DialogFooter>
  </>;
}
