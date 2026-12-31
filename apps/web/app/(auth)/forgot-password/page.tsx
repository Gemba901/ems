"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, MailCheck } from "lucide-react";
import { AuthService } from "@/services/auth.service";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/auth/OnboardingShell";
import {
  SignInError,
  SignInFooter,
  SignInHeading,
  SignInShell,
  signInLinkClass,
} from "@/components/auth/SignInShell";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Mode = "email" | "sent" | "temporary";

/**
 * Self-service reset: we email a one-time link that lands on /reset-password.
 * Not every employee has an email address, so the administrator's temporary
 * password stays available as a second route on the same page.
 */
export default function ForgotPasswordPage() {
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");

  return (
    <SignInShell>
      {mode === "email" && (
        <EmailStep
          email={email}
          onEmailChange={setEmail}
          onSent={() => setMode("sent")}
          onUseTemporary={() => setMode("temporary")}
        />
      )}
      {mode === "sent" && <SentStep email={email} onRetry={() => setMode("email")} />}
      {mode === "temporary" && <TemporaryStep onUseEmail={() => setMode("email")} />}
      <SignInFooter>
        <p><Link href="/login" className={signInLinkClass}>Back to sign in</Link></p>
      </SignInFooter>
    </SignInShell>
  );
}

function errorText(err: unknown, fallback: string) {
  return (err instanceof Error && err.message) || fallback;
}

function EmailStep({
  email,
  onEmailChange,
  onSent,
  onUseTemporary,
}: {
  email: string;
  onEmailChange: (value: string) => void;
  onSent: () => void;
  onUseTemporary: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL_PATTERN.test(value)) {
      setError("Enter a valid email address.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await AuthService.forgotPassword(value);
      onSent();
    } catch (err) {
      setError(errorText(err, "We couldn't send the email. Please try again."));
      setLoading(false);
    }
  };

  return (
    <>
      <SignInHeading title="Forgot password?">
        Enter the email address on your account. We will send you a link to choose a new password.
      </SignInHeading>
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <Field
          label="Email address"
          type="email"
          inputMode="email"
          autoFocus
          autoComplete="email"
          spellCheck={false}
          className="h-11"
          placeholder="you@company.com"
          value={email}
          aria-invalid={!!error}
          onChange={(e) => { onEmailChange(e.target.value); setError(null); }}
        />
        {error && <SignInError>{error}</SignInError>}
        <Button type="submit" disabled={loading || !email.trim()} className="h-11 w-full">
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? "Sending…" : "Send reset link"}
        </Button>
      </form>
      <p className="mt-5 text-sm text-muted-foreground">
        No email on your account?{" "}
        <Button type="button" variant="link" onClick={onUseTemporary} className={`h-auto p-0 align-baseline ${signInLinkClass}`}>
          Use a temporary password
        </Button>
      </p>
    </>
  );
}

function SentStep({ email, onRetry }: { email: string; onRetry: () => void }) {
  return (
    <>
      <MailCheck className="mb-4 h-8 w-8 text-gemba-lime-ink" aria-hidden="true" />
      <SignInHeading title="Check your email">
        If an account uses <span className="font-medium text-foreground">{email.trim()}</span>, we have
        sent it a reset link. The link works once and expires in 30 minutes.
      </SignInHeading>
      <p className="text-sm text-muted-foreground">
        Nothing arrived? Check your spam folder, or{" "}
        <Button type="button" variant="link" onClick={onRetry} className={`h-auto p-0 align-baseline ${signInLinkClass}`}>
          try again
        </Button>
        .
      </p>
    </>
  );
}

function TemporaryStep({ onUseEmail }: { onUseEmail: () => void }) {
  const router = useRouter();
  const [tempPassword, setTempPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!tempPassword.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const { setupToken } = await AuthService.verifyTempPassword(tempPassword.trim());
      router.push(`/forgot-password/new-password?token=${encodeURIComponent(setupToken)}`);
    } catch (err) {
      setError(errorText(err, "Invalid or expired temporary password."));
      setLoading(false);
    }
  };

  return (
    <>
      <SignInHeading title="Use a temporary password">
        Ask your administrator or HR team for a temporary password. Enter it here to choose a new one.
      </SignInHeading>
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <Field
          label="Temporary password"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          className="h-11 font-mono"
          placeholder="The password your administrator gave you"
          value={tempPassword}
          aria-invalid={!!error}
          onChange={(e) => { setTempPassword(e.target.value); setError(null); }}
        />
        {error && <SignInError>{error}</SignInError>}
        <Button type="submit" disabled={loading || !tempPassword.trim()} className="h-11 w-full">
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? "Checking…" : "Continue"}
        </Button>
      </form>
      <p className="mt-5 text-sm text-muted-foreground">
        Have an email on your account?{" "}
        <Button type="button" variant="link" onClick={onUseEmail} className={`h-auto p-0 align-baseline ${signInLinkClass}`}>
          Get a reset link instead
        </Button>
      </p>
    </>
  );
}
