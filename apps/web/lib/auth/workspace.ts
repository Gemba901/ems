"use client";

import { useEffect, useState } from "react";

export type SignInWorkspace =
  /** `addressSuffix` turns a company slug into its address, e.g. ".gembapms.tech". */
  | { kind: "platform"; hostname: string; addressSuffix: string | null }
  | { kind: "company"; hostname: string; name: string | null; hasLogo: boolean };

export type WorkspaceState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; workspace: SignInWorkspace };

/** Public address of the company's logo for the sign-in screens. */
export const COMPANY_LOGO_URL = "/api/auth/logo";

let pending: Promise<SignInWorkspace> | null = null;

/**
 * Which address this is and, for a company, its name and whether it has a
 * logo. Branding is optional: if it fails the screens still work unbranded.
 * One request per page load, shared by the panel and the form.
 */
export function loadSignInWorkspace(fetcher: typeof fetch = fetch): Promise<SignInWorkspace> {
  return (pending ??= (async (): Promise<SignInWorkspace> => {
    const response = await fetcher("/api/workspace", { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error("Unable to load this workspace.");
    const { kind, hostname, baseDomain, port } = (await response.json()) as {
      kind: string;
      hostname: string;
      baseDomain?: string;
      port?: string;
    };
    if (kind !== "company") {
      const addressSuffix = baseDomain ? `.${baseDomain}${port ? `:${port}` : ""}` : null;
      return { kind: "platform", hostname, addressSuffix };
    }
    const branding = await fetcher("/api/auth/branding", { signal: AbortSignal.timeout(10_000) })
      .then((res) => (res.ok ? (res.json() as Promise<{ name?: unknown; hasLogo?: unknown }>) : null))
      .catch(() => null);
    return {
      kind: "company",
      hostname,
      name: typeof branding?.name === "string" && branding.name.trim() ? branding.name : null,
      hasLogo: branding?.hasLogo === true,
    };
  })().catch((error) => {
    pending = null; // let a later screen try again
    throw error;
  }));
}

/** For tests only. */
export function resetSignInWorkspace() {
  pending = null;
}

export function useSignInWorkspace(): WorkspaceState {
  const [state, setState] = useState<WorkspaceState>({ status: "loading" });
  useEffect(() => {
    let live = true;
    loadSignInWorkspace().then(
      (workspace) => live && setState({ status: "ready", workspace }),
      () => live && setState({ status: "error" }),
    );
    return () => { live = false; };
  }, []);
  return state;
}
