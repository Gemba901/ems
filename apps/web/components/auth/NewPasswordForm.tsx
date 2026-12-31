"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Circle, CircleCheck, Loader2 } from "lucide-react";
import {
  evaluatePassword,
  PASSWORD_MIN_CHARACTER_CHECKS,
  PASSWORD_MIN_LENGTH,
} from "@/lib/auth/password-rules";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/auth/OnboardingShell";
import { SignInError } from "@/components/auth/SignInShell";

interface NewPasswordFormProps {
  /** Receives the new password once it passes the rules and both fields match. */
  onSubmit: (password: string) => void | Promise<void>;
  submitLabel?: string;
  submitting?: boolean;
  /** The parent's request error, shown above the button. */
  error?: string | null;
  /** Called on every keystroke, so the parent can clear its error. */
  onEdit?: () => void;
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four"];

/**
 * Password, confirmation and the rule checklist. Used by account setup,
 * password reset and the step after an admin's temporary password.
 * The rule itself lives in lib/auth/password-rules.ts.
 */
export function NewPasswordForm({
  onSubmit,
  submitLabel = "Set password",
  submitting = false,
  error,
  onEdit,
}: NewPasswordFormProps) {
  const rulesId = useId();
  const mismatchId = useId();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const { longEnough, checks, acceptable } = evaluatePassword(password);
  const isMatch = password.length > 0 && password === confirmPassword;
  const mismatch = confirmPassword.length > 0 && !isMatch;
  const canSubmit = acceptable && isMatch && !submitting;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (canSubmit) void onSubmit(password);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <PasswordField
        label="Password"
        className="h-11"
        autoComplete="new-password"
        placeholder="Enter a password"
        value={password}
        aria-describedby={rulesId}
        onChange={(e) => {
          setPassword(e.target.value);
          onEdit?.();
        }}
      />

      <div className="space-y-1.5">
        <PasswordField
          label="Confirm password"
          className="h-11"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          aria-invalid={mismatch}
          aria-describedby={mismatch ? mismatchId : undefined}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            onEdit?.();
          }}
        />
        {mismatch && (
          <p id={mismatchId} className="text-xs text-danger">
            The passwords don&apos;t match.
          </p>
        )}
      </div>

      <div id={rulesId} className="rounded-lg border border-border bg-muted/50 px-4 py-3.5 text-sm">
        <Rule passed={longEnough}>At least {PASSWORD_MIN_LENGTH} characters</Rule>
        <div className="my-3 border-t border-border" />
        <p className="mb-2 text-muted-foreground">
          Plus at least {NUMBER_WORDS[PASSWORD_MIN_CHARACTER_CHECKS]} of the following {NUMBER_WORDS[checks.length]}:
        </p>
        <ul className="space-y-1.5">
          {checks.map((check) => (
            <li key={check.id}>
              <Rule passed={check.passed}>{check.label}</Rule>
            </li>
          ))}
        </ul>
      </div>

      {error && <SignInError>{error}</SignInError>}

      <Button type="submit" disabled={!canSubmit} className="h-11 w-full">
        {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {submitting ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

function Rule({ passed, children }: { passed: boolean; children: ReactNode }) {
  const Icon = passed ? CircleCheck : Circle;
  return (
    <span className={`flex items-center gap-2 ${passed ? "text-success" : "text-foreground"}`}>
      <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${passed ? "" : "text-muted-foreground"}`} />
      {children}
      <span className="sr-only">{passed ? ", done" : ", not yet"}</span>
    </span>
  );
}
