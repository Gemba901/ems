"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import { AlertCircle, Building2 } from "lucide-react";
import {
  COMPANY_LOGO_URL,
  useSignInWorkspace,
  type SignInWorkspace,
  type WorkspaceState,
} from "@/lib/auth/workspace";

/** Photo behind the navy panel. If it fails to load the panel stays plain navy. */
const WORKPLACE_PHOTO = "/auth/workplace.webp";

/**
 * Layout for sign-in, account setup and password screens: a photo panel
 * with the company's name, logo and address on the left, the form on the
 * right. Below lg the panel collapses to a brand row above the form.
 * `children` may be a function to read the workspace the panel loaded.
 */
export function SignInShell({
  children,
}: {
  children: ReactNode | ((state: WorkspaceState) => ReactNode);
}) {
  const state = useSignInWorkspace();
  const workspace = state.status === "ready" ? state.workspace : null;

  return (
    <main className="min-h-screen bg-card text-foreground lg:grid lg:grid-cols-[minmax(360px,5fr)_minmax(0,7fr)]">
      <aside
        className="relative hidden overflow-hidden bg-gemba-navy-deep bg-cover bg-center text-primary-foreground lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:p-10"
        style={{ backgroundImage: `url(${WORKPLACE_PHOTO})` }}
      >
        {/* Light tint so the photo shows; darker at top and bottom for the text. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-b from-gemba-navy-deep/85 via-gemba-navy/40 to-gemba-navy-deep/95"
        />
        <div className="relative">
          <Brand workspace={workspace} />
        </div>
        <div className="relative max-w-md">
          <p className="text-3xl leading-tight font-bold tracking-tight xl:text-4xl">
            Build Excellence.
            <br />
            Measure What Matters.
          </p>
          <div className="mt-8 flex items-center gap-2.5">
            <Image src="/gemba-mark-light.png" alt="" width={24} height={24} className="h-6 w-6" />
            <p className="text-sm">
              <span className="font-semibold">BEES</span>{" "}
              <span className="text-primary-foreground/70">by Gemba PMS</span>
            </p>
          </div>
        </div>
      </aside>

      <section className="flex min-h-screen min-w-0 flex-col px-5 py-8 sm:px-10 lg:min-h-0 lg:justify-center lg:py-16">
        <div className="mb-10 lg:hidden">
          <Brand workspace={workspace} compact />
        </div>
        <div className="mx-auto w-full max-w-105 lg:my-auto">
          {typeof children === "function" ? children(state) : children}
        </div>
      </section>
    </main>
  );
}

/** Company logo, name and address, or the Gemba mark on the platform address. */
function Brand({ workspace, compact = false }: { workspace: SignInWorkspace | null; compact?: boolean }) {
  const [logoFailed, setLogoFailed] = useState(false);
  const tile = compact ? "h-10 w-10" : "h-14 w-14";
  const name = compact ? "text-base text-foreground" : "text-lg text-primary-foreground";
  const sub = compact ? "text-muted-foreground" : "text-primary-foreground/70";

  if (!workspace) return <div className={tile} aria-hidden="true" />;

  if (workspace.kind === "platform") {
    return (
      <div className="flex items-center gap-3.5">
        <span className={`flex ${tile} shrink-0 items-center justify-center rounded-xl border border-primary-foreground/15 bg-gemba-navy`}>
          <Image src="/gemba-mark-light.png" alt="" width={32} height={32} className="h-2/3 w-2/3" />
        </span>
        <div className="min-w-0 leading-tight">
          <p className={`font-bold tracking-wide ${name}`}>GEMBA PMS</p>
          <p className={`mt-0.5 text-sm ${sub}`}>BEES Workspace</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3.5">
      <span className={`flex ${tile} shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card p-1.5`}>
        {workspace.hasLogo && !logoFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={COMPANY_LOGO_URL}
            alt=""
            className="h-full w-full object-contain"
            onError={() => setLogoFailed(true)}
          />
        ) : (
          <Building2 className="h-1/2 w-1/2 text-muted-foreground" aria-hidden="true" />
        )}
      </span>
      <div className="min-w-0 leading-tight">
        <p className={`truncate font-bold ${name}`}>{workspace.name ?? workspace.hostname}</p>
        {workspace.name && <p className={`mt-0.5 truncate text-sm ${sub}`}>{workspace.hostname}</p>}
      </div>
    </div>
  );
}

/** Screen title and one line under it. */
export function SignInHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 tabIndex={-1} className="text-3xl font-bold tracking-tight text-foreground">
        {title}
      </h1>
      {children && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</p>}
    </div>
  );
}

/** Request error under a form, with an icon. */
export function SignInError({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-subtle px-3.5 py-3 text-sm leading-relaxed text-gemba-red-ink"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

/** Divider, then the links under the main button. */
export function SignInFooter({ children }: { children: ReactNode }) {
  return (
    <div className="mt-6 space-y-3 border-t border-border pt-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export const signInLinkClass = "font-medium text-gemba-lime-ink underline-offset-4 hover:underline";
