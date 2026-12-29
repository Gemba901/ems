"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AuthService } from "@/services/auth.service";
import { NewPasswordForm } from "@/components/auth/NewPasswordForm";
import {
  SignInError,
  SignInFooter,
  SignInHeading,
  SignInShell,
  signInLinkClass,
} from "@/components/auth/SignInShell";

function NewPasswordContent() {
  const token = useSearchParams().get("token") || "";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (password: string) => {
    setLoading(true);
    setError(null);
    try {
      await AuthService.setupAccount(token, password);
      setDone(true);
    } catch (err) {
      setError(
        (err instanceof Error && err.message) ||
          "Unable to set your new password. Start again from the forgot password page.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <>
        <SignInHeading title="You're all set">
          Your new password is active. Your temporary password no longer works, and any other sessions were signed out.
        </SignInHeading>
        <Button className="h-11 w-full" render={<Link href="/login" />} nativeButton={false}>
          Continue to sign in
        </Button>
      </>
    );
  }

  if (!token) {
    return (
      <>
        <SignInHeading title="Start again">Enter your temporary password first, then choose a new one.</SignInHeading>
        <SignInError>This page needs a checked temporary password.</SignInError>
        <SignInFooter>
          <p><Link href="/forgot-password" className={signInLinkClass}>Back to forgot password</Link></p>
        </SignInFooter>
      </>
    );
  }

  return (
    <>
      <SignInHeading title="Create a password">Choose a password for your account.</SignInHeading>
      <NewPasswordForm
        submitLabel="Create password"
        submitting={loading}
        error={error}
        onEdit={() => setError(null)}
        onSubmit={handleSubmit}
      />
      <SignInFooter>
        <p><Link href="/login" className={signInLinkClass}>Back to sign in</Link></p>
      </SignInFooter>
    </>
  );
}

export default function NewPasswordPage() {
  return (
    <SignInShell>
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading…</p>}>
        <NewPasswordContent />
      </Suspense>
    </SignInShell>
  );
}
