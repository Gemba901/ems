"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AuthService } from "@/services/auth.service";
import { resolveIdentifier, type ResolvedIdentifier } from "@/lib/auth/identifier";
import { Button } from "@/components/ui/button";
import { IdentifierInput } from "@/components/auth/IdentifierInput";
import { NewPasswordForm } from "@/components/auth/NewPasswordForm";
import {
  SignInError,
  SignInFooter,
  SignInHeading,
  SignInShell,
  signInLinkClass,
} from "@/components/auth/SignInShell";

type Step =
  | { kind: "identify" }
  | { kind: "hasPassword" }
  | { kind: "createPassword"; setupToken: string };

/**
 * First-time setup for someone whose account has no password yet. Kept apart
 * from sign-in so signing in never looks an account up on its own.
 */
export default function SetupAccountPage() {
  const router = useRouter();
  const errorId = useId();
  const [step, setStep] = useState<Step>({ kind: "identify" });
  const [identifier, setIdentifier] = useState<ResolvedIdentifier>(() =>
    resolveIdentifier("code", "", ""),
  );
  const [showFieldError, setShowFieldError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function identify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setShowFieldError(true);
    if (identifier.error) return;
    setBusy(true);
    setError(null);
    try {
      const result: { hasPassword: boolean; setupToken?: string } =
        await AuthService.verifyIdentifier(identifier.value, identifier.type);
      if (result.setupToken) setStep({ kind: "createPassword", setupToken: result.setupToken });
      else if (result.hasPassword) setStep({ kind: "hasPassword" });
      else setError("This account can't be set up here. Contact your administrator.");
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Unable to check your account. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function createPassword(setupToken: string, password: string) {
    setBusy(true);
    setError(null);
    try {
      await AuthService.setupAccount(setupToken, password);
      router.push("/login?setup=done");
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Unable to create your password. Please try again.");
      setBusy(false);
    }
  }

  const fieldError = showFieldError ? identifier.error : null;

  return (
    <SignInShell>
      {step.kind === "identify" && (
        <>
          <SignInHeading title="Set up your account">
            Enter the details your company registered for you.
          </SignInHeading>
          <form onSubmit={identify} className="space-y-5" noValidate>
            <div className="space-y-1.5">
              <IdentifierInput
                autoFocus
                disabled={busy}
                invalid={!!fieldError}
                describedBy={fieldError ? errorId : undefined}
                onChange={(next) => { setIdentifier(next); setError(null); }}
              />
              {fieldError && <p id={errorId} className="text-xs text-danger">{fieldError}</p>}
            </div>
            {error && <SignInError>{error}</SignInError>}
            <Button type="submit" disabled={busy} className="h-11 w-full">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {busy ? "Checking…" : "Continue"}
            </Button>
          </form>
        </>
      )}

      {step.kind === "hasPassword" && (
        <>
          <SignInHeading title="This account already has a password">
            Sign in with it. If you don&apos;t remember it, reset it instead.
          </SignInHeading>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button className="h-11 flex-1" render={<Link href="/login" />} nativeButton={false}>
              Sign in
            </Button>
            <Button variant="outline" className="h-11 flex-1" render={<Link href="/forgot-password" />} nativeButton={false}>
              Forgot password?
            </Button>
          </div>
        </>
      )}

      {step.kind === "createPassword" && (
        <>
          <SignInHeading title="Create a password">Choose a password for your account.</SignInHeading>
          <NewPasswordForm
            submitLabel="Create password"
            submitting={busy}
            error={error}
            onEdit={() => setError(null)}
            onSubmit={(password) => createPassword(step.setupToken, password)}
          />
        </>
      )}

      {step.kind !== "hasPassword" && (
        <SignInFooter>
          <p>Already have an account? <Link href="/login" className={signInLinkClass}>Sign in</Link></p>
        </SignInFooter>
      )}
    </SignInShell>
  );
}
