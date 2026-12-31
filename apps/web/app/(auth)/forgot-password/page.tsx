"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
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

/**
 * Password resets go through an administrator for now: they issue a
 * temporary password, and the person swaps it for their own here. Not every
 * employee has an email address, so there is no emailed link yet.
 */
export default function ForgotPasswordPage() {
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
      setError((err instanceof Error && err.message) || "Invalid or expired temporary password.");
      setLoading(false);
    }
  };

  return (
    <SignInShell>
      <SignInHeading title="Forgot password?">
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
      <SignInFooter>
        <p><Link href="/login" className={signInLinkClass}>Back to sign in</Link></p>
      </SignInFooter>
    </SignInShell>
  );
}
