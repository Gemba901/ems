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

/** Landing page for an emailed reset link: /reset-password?token=… */
function ResetPasswordContent() {
  const token = useSearchParams().get("token") || "";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (password: string) => {
    setLoading(true);
    setError(null);
    try {
      await AuthService.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError((err instanceof Error && err.message) || "Unable to reset your password. The link may have expired.");
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <>
        <SignInHeading title="Password reset">
          Your password has been updated. Any other sessions were signed out.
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
        <SignInHeading title="This link doesn't work">Open the link from your email again, or ask for a new one.</SignInHeading>
        <SignInError>The reset link is missing or incomplete.</SignInError>
        <SignInFooter>
          <p><Link href="/forgot-password" className={signInLinkClass}>Forgot password</Link></p>
        </SignInFooter>
      </>
    );
  }

  return (
    <>
      <SignInHeading title="Set a new password">Choose a password for your account.</SignInHeading>
      <NewPasswordForm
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

export default function ResetPasswordPage() {
  return (
    <SignInShell>
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading…</p>}>
        <ResetPasswordContent />
      </Suspense>
    </SignInShell>
  );
}
