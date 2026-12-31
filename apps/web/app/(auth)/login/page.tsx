"use client";

import { SignInShell, SignInError } from "@/components/auth/SignInShell";
import { SignInForm } from "@/components/auth/SignInForm";

export default function LoginPage() {
  return (
    <SignInShell>
      {(state) =>
        state.status === "ready" ? (
          <SignInForm workspace={state.workspace} />
        ) : state.status === "error" ? (
          <SignInError>Unable to load this workspace. Check the address and reload to try again.</SignInError>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">Loading your workspace…</p>
        )
      }
    </SignInShell>
  );
}
