/**
 * Minimum age gate (13+) for Apex onboarding and sign-in.
 * Matches Terms of Use and Privacy Policy eligibility requirements.
 */

export const MIN_USER_AGE = 13;
export const MAX_USER_AGE = 120;

export type AgeValidationResult =
  | { ok: true; age: number }
  | { ok: false; reason: 'required' | 'invalid' | 'underage'; message: string };

/** Strips non-digit characters and caps length to 3 digits for numeric age inputs. */
export function sanitizeAgeInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 3);
}

/** Validates user-entered age against Apex's 13+ eligibility policy. */
export function validateUserAge(raw: string): AgeValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      reason: 'required',
      message: 'Please enter your age (must be 13 or older).',
    };
  }
  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'Please enter a valid age.',
    };
  }
  const age = Number(trimmed);
  if (!Number.isInteger(age) || age < 1 || age > MAX_USER_AGE) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'Please enter a valid age.',
    };
  }
  if (age < MIN_USER_AGE) {
    return {
      ok: false,
      reason: 'underage',
      message: `You must be at least ${MIN_USER_AGE} years old to use Apex.`,
    };
  }
  return { ok: true, age };
}
