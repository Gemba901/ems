"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2 } from "lucide-react";
import { AuthService, NO_MATCH } from "@/services/auth.service";
import { useAuthStore } from "@/store/auth.store";
import { resolveIdentifier, type ResolvedIdentifier } from "@/lib/auth/identifier";
import {
  showsLogoStep,
  signInOutcome,
  type OrganizationChoice,
  type SignInOutcome,
} from "@/lib/auth/sign-in";
import { Button } from "@/components/ui/button";
import { IdentifierInput } from "@/components/auth/IdentifierInput";
import { CompanyLogoSetup } from "@/components/auth/CompanyLogoSetup";
import { Notice, PasswordField } from "@/components/auth/OnboardingShell";
import {
  SignInError,
  SignInFooter,
  SignInHeading,
  signInLinkClass,
} from "@/components/auth/SignInShell";
import type { SignInWorkspace } from "@/lib/auth/workspace";

/**
 * The one sign-in screen, for company and platform addresses alike. The API
 * decides what happens next: sign in here, move to the company's own address,
 * or pick a company first (platform address only).
 */
export function SignInForm({ workspace }: { workspace: SignInWorkspace }) {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);
  const errorId = useId();

  const [identifier, setIdentifier] = useState<ResolvedIdentifier>(() =>
    resolveIdentifier("code", "", ""),
  );
  const [password, setPassword] = useState("");
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<{
    organizations: OrganizationChoice[];
    selectionToken: string;
  } | null>(null);
  const [logoStep, setLogoStep] = useState(false);

  // Set by /setup-account once a first password is created.
  const [setupDone] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("setup") === "done",
  );

  function finish(outcome: SignInOutcome) {
    if (outcome.kind === "redirect") {
      window.location.assign(outcome.url);
      return;
    }
    if (outcome.kind === "chooseOrganization") {
      setChoice({ organizations: outcome.organizations, selectionToken: outcome.selectionToken });
      return;
    }
    setPassword("");
    setAuth(outcome.user, outcome.accessToken);
    if (showsLogoStep(window.location.search, outcome.user)) {
      window.history.replaceState(null, "", "/login");
      setLogoStep(true);
      return;
    }
    router.replace(outcome.home);
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setShowFieldErrors(true);
    if (identifier.error || !password) return;
    setBusy(true);
    setError(null);
    try {
      finish(signInOutcome(await AuthService.login(identifier.value, password, identifier.type)));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Unable to sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function chooseOrganization(organizationId: string) {
    if (!choice) return;
    setBusy(true);
    setError(null);
    try {
      finish(signInOutcome(await AuthService.selectOrg(choice.selectionToken, organizationId)));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Unable to open that company. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (logoStep) return <CompanyLogoSetup onContinue={() => router.replace("/")} />;

  if (choice) {
    const suffix = workspace.kind === "platform" ? workspace.addressSuffix : null;
    return (
      <div>
        <SignInHeading title="Choose your company">Select the workspace you want to open.</SignInHeading>
        <ul className="space-y-3">
          {choice.organizations.map((org) => (
            <li key={org.id}>
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={() => chooseOrganization(org.id)}
                className="h-auto w-full justify-between gap-3 rounded-xl px-4 py-3.5 text-left whitespace-normal"
              >
                <span className="flex min-w-0 items-center gap-3.5">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-sm font-semibold text-gemba-navy"
                  >
                    {initials(org.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-foreground">{org.name}</span>
                    {org.slug && suffix && (
                      <span className="block truncate text-xs font-normal text-muted-foreground">
                        {org.slug}{suffix}
                      </span>
                    )}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        {error && <div className="mt-4"><SignInError>{error}</SignInError></div>}
        <SignInFooter>
          <Button
            variant="link"
            type="button"
            disabled={busy}
            onClick={() => { setChoice(null); setError(null); }}
            className="h-auto p-0 font-medium text-gemba-lime-ink"
          >
            Sign in with a different account
          </Button>
        </SignInFooter>
      </div>
    );
  }

  const fieldError = showFieldErrors ? identifier.error : null;
  const passwordMissing = showFieldErrors && !password;
  // A wrong identifier or password marks both fields, since we can't say which.
  const detailsRejected = error === NO_MATCH;

  return (
    <div>
      <SignInHeading title="Sign in">Sign in with your employee code, phone number, or email.</SignInHeading>
      {setupDone && !error && (
        <div className="mb-6"><Notice>Password created. Sign in to continue.</Notice></div>
      )}
      <form onSubmit={signIn} className="space-y-5" noValidate>
        <div className="space-y-1.5">
          <IdentifierInput
            autoFocus
            disabled={busy}
            invalid={!!fieldError || detailsRejected}
            describedBy={fieldError ? errorId : undefined}
            onChange={(next) => { setIdentifier(next); setError(null); }}
          />
          {fieldError && <p id={errorId} className="text-xs text-danger">{fieldError}</p>}
        </div>
        <div className="space-y-1.5">
          <PasswordField
            name="password"
            className="h-11"
            autoComplete="current-password"
            placeholder="Enter your password"
            disabled={busy}
            value={password}
            aria-invalid={passwordMissing || detailsRejected}
            onChange={(e) => { setPassword(e.target.value); setError(null); }}
          />
          {passwordMissing && <p className="text-xs text-danger">Enter your password.</p>}
        </div>
        {error && <SignInError>{error}</SignInError>}
        <Button type="submit" disabled={busy} className="h-11 w-full">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <SignInFooter>
        <p><Link href="/forgot-password" className={signInLinkClass}>Forgot password?</Link></p>
        <p>New here? <Link href="/setup-account" className={signInLinkClass}>Set up your account</Link></p>
      </SignInFooter>
    </div>
  );
}

/** Up to two letters for a company with no logo we can show before sign-in. */
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase();
}
