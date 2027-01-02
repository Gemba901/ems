/**
 * One password rule for every screen that sets a password: account setup,
 * password reset, the step after an admin's temporary password, EMS
 * invitations, account links and company signup. The API applies the same
 * rule (apps/api/src/auth/password-policy.ts), so change both together.
 */
export const PASSWORD_MIN_LENGTH = 8;

// Character checks a password must pass on top of the minimum length.
export const PASSWORD_MIN_CHARACTER_CHECKS = 3;

export type PasswordCheckId = "upper" | "lower" | "number" | "symbol";

export interface PasswordCheck {
  id: PasswordCheckId;
  label: string;
  passed: boolean;
}

export interface PasswordEvaluation {
  longEnough: boolean;
  /** The character checks, in display order. */
  checks: PasswordCheck[];
  acceptable: boolean;
}

export function evaluatePassword(password: string): PasswordEvaluation {
  const longEnough = password.length >= PASSWORD_MIN_LENGTH;
  const checks: PasswordCheck[] = [
    { id: "upper", label: "An upper case letter", passed: /[A-Z]/.test(password) },
    { id: "lower", label: "A lower case letter", passed: /[a-z]/.test(password) },
    { id: "number", label: "A number", passed: /\d/.test(password) },
    { id: "symbol", label: "A symbol", passed: /[^A-Za-z0-9]/.test(password) },
  ];
  const passed = checks.filter((check) => check.passed).length;
  return { longEnough, checks, acceptable: longEnough && passed >= PASSWORD_MIN_CHARACTER_CHECKS };
}
