import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

const DEFAULT_COUNTRY = (process.env.DEFAULT_PHONE_COUNTRY as CountryCode) || "IN";

/**
 * Normalizes a mobile number into E.164 format (e.g., "+919876543210").
 * Returns null if the number is invalid.
 */
export function normalizeMobileNumber(
  rawMobile: string,
  defaultCountry: CountryCode = DEFAULT_COUNTRY
): string | null {
  const trimmed = rawMobile.trim();
  if (!trimmed) return null;

  const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return null;
  }

  return parsed.number; // E.164 string
}

/**
 * Normalizes an optional email address (lowercase + trimmed).
 */
export function normalizeEmail(email?: string | null): string | undefined {
  if (!email) return undefined;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : undefined;
}
