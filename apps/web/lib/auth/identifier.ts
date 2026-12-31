/**
 * How a person identifies themselves on the sign-in and account setup screens:
 * employee code, phone number or email. Pure helpers, shared by
 * IdentifierInput and its tests.
 */
export type IdentifierMode = "code" | "phone" | "email";

export type IdentifierType = "phoneOrEmail" | "employeeCode";

export interface ResolvedIdentifier {
  /** What the API receives. Phone numbers come back with the country code, e.g. 254712345678. */
  value: string;
  type: IdentifierType;
  /** A validation message, or null when the value can be sent. */
  error: string | null;
}

/** Local numbers are at least 9 digits once a leading 0 is dropped. */
const MIN_PHONE_DIGITS = 9;

/** Drops spaces, dashes and brackets. Keeps a leading + so callers can tell it was typed. */
function stripPhoneFormatting(raw: string): string {
  return raw.trim().replace(/[\s\-()]/g, "");
}

/** Digits of the local part: no +, no country code, no leading 0. */
function localDigits(raw: string, countryCode: string): string {
  const cleaned = stripPhoneFormatting(raw);
  if (cleaned.startsWith("+")) {
    const digits = cleaned.slice(1);
    return digits.startsWith(countryCode) ? digits.slice(countryCode.length) : digits;
  }
  // Without a +, only treat the start as the country code when the number is too
  // long to be a local one. Otherwise a local number that happens to start with
  // the code (India is 91) would lose its first digits.
  if (cleaned.startsWith(countryCode) && cleaned.length - countryCode.length >= MIN_PHONE_DIGITS) {
    return cleaned.slice(countryCode.length);
  }
  return cleaned.replace(/^0/, "");
}

export function buildPhoneIdentifier(raw: string, countryCode: string): string {
  return `${countryCode}${localDigits(raw, countryCode)}`;
}

export function validatePhone(raw: string, countryCode: string): string | null {
  const digits = localDigits(raw, countryCode);
  if (!digits) return "Enter your phone number.";
  if (!/^\d+$/.test(digits)) return "A phone number can only contain digits.";
  if (digits.length < MIN_PHONE_DIGITS) {
    return `Enter the full phone number. That is at least ${MIN_PHONE_DIGITS} digits.`;
  }
  return null;
}

export function validateEmail(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "Enter your email address.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return "Enter a valid email address, for example jane@company.com.";
  }
  return null;
}

export function validateEmployeeCode(raw: string): string | null {
  return raw.trim() ? null : "Enter your employee code.";
}

export function resolveIdentifier(
  mode: IdentifierMode,
  raw: string,
  countryCode: string,
): ResolvedIdentifier {
  switch (mode) {
    case "phone":
      return {
        value: buildPhoneIdentifier(raw, countryCode),
        type: "phoneOrEmail",
        error: validatePhone(raw, countryCode),
      };
    case "email":
      return { value: raw.trim(), type: "phoneOrEmail", error: validateEmail(raw) };
    case "code":
      return { value: raw.trim(), type: "employeeCode", error: validateEmployeeCode(raw) };
  }
}
