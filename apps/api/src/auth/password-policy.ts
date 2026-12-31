import { ValidateBy, ValidationOptions } from 'class-validator';

/**
 * The one rule for every new password: account setup, password reset, EMS
 * invitations, account links and company signup. It matches
 * apps/web/lib/auth/password-rules.ts, so change both together.
 *
 * Signing in is not checked against it, so older passwords keep working.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 200;
export const PASSWORD_MIN_CHARACTER_CHECKS = 3;

const CHARACTER_CHECKS = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/];

/** Why a new password is not acceptable, or null when it is. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH)
    return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  const passed = CHARACTER_CHECKS.filter((check) =>
    check.test(password),
  ).length;
  return passed >= PASSWORD_MIN_CHARACTER_CHECKS
    ? null
    : 'Mix at least three of: capital letters, small letters, numbers and symbols.';
}

/** class-validator decorator for a DTO field that sets a new password. */
export function IsAcceptablePassword(
  options?: ValidationOptions,
): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isAcceptablePassword',
      validator: {
        validate: (value: unknown) => passwordProblem(value) === null,
        defaultMessage: (args) =>
          passwordProblem(args?.value) ?? 'Choose a different password.',
      },
    },
    options,
  );
}
