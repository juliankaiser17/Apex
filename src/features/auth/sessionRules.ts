/**
 * Sign-in session rules (D60). Pure functions, so they can be tested offline and shared by the store and onboarding.
 *
 * Found on a real Google sign-up (2026-12-15): the profile request answered after the store's 4 s limit, the store
 * took "no answer" for "no profile", wrote a username made from the email, and the next session load read that name
 * as a returning user. Onboarding was skipped and Home opened ~50 s after sign-in.
 */

/** Extra time to wait for a profile request that missed the first 4 s, before treating it as unanswered. */
export const PROFILE_EXTRA_WAIT_MS = 10_000;

/** A real-looking username alone marks an account as established only after this age. */
export const ESTABLISHED_NAME_MIN_AGE_MS = 24 * 60 * 60 * 1000;

export type ProfileFacts = {
  username?: string | null;
  xp?: number | null;
  level?: number | null;
  total_spots?: number | null;
  created_at?: string | null;
};

/** True for the server's placeholder names (`hunter_…`, `spotter_…`) and for a missing name. */
export function isPlaceholderUsername(username: string | null | undefined): boolean {
  return !username || username.startsWith('hunter_') || username.startsWith('spotter_');
}

/**
 * Does this profile row show a user who has used the app before?
 * Progress (XP, level, spots) always counts. A chosen-looking username counts only on an account older than a day,
 * because a brand-new account can get its name from the email before onboarding runs.
 */
export function profileLooksEstablished(profile: ProfileFacts | null | undefined, nowMs: number = Date.now()): boolean {
  if (!profile) return false;
  if ((profile.xp ?? 0) > 0 || (profile.level ?? 1) > 1 || (profile.total_spots ?? 0) > 0) return true;
  if (isPlaceholderUsername(profile.username)) return false;
  const createdMs = profile.created_at ? Date.parse(profile.created_at) : NaN;
  return Number.isFinite(createdMs) && nowMs - createdMs > ESTABLISHED_NAME_MIN_AGE_MS;
}

/** Did the profile query get an answer from the server (a row, or a clear "no row")? Timeouts and errors are not answers. */
export function profileAnswered(res: { error?: unknown } | null | undefined): boolean {
  return Boolean(res) && !res!.error;
}

/**
 * Has sign-in already loaded this user's session? Supabase waits for the app's auth listener (which loads the
 * session) before `signInWithIdToken` / `signInWithPassword` return, so onboarding need not load it a second time.
 */
export function sessionAlreadyLoaded(state: { authStatus: string; user: { id: string } }, uid: string): boolean {
  return state.authStatus === 'AUTHENTICATED' && state.user.id === uid;
}
