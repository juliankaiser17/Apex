/**
 * Update 1 onboarding questions (plan 2026-12-10). The ids match the checks in complete_onboarding()
 * (docs/ui-migration/db/migrations/2026-12-06_profile_settings.sql). Pure: the RPC and storage are passed in, so
 * scripts/ui-migration/test-onboarding-flow.ts runs it in Node.
 *
 * Saving never blocks onboarding. When the call cannot reach the function (offline, or profile_settings not applied
 * yet: PGRST202 / 42883 / 404), the answers stay on the phone per user and are sent again on the next launch.
 * A validation refusal (22023) is not retried: the answers are dropped.
 */

export const INTEREST_OPTIONS = [
  { id: 'hunting', label: 'Hunting rare cars' },
  { id: 'collecting', label: 'Building my collection' },
  { id: 'competing', label: 'Competing on leaderboards' },
  { id: 'friends', label: 'Spotting with friends' },
  { id: 'crowns', label: 'Taking crowns' },
] as const;

export const FREQUENCY_OPTIONS = [
  { id: 'daily', label: 'Daily' },
  { id: 'few_per_week', label: 'A few times a week' },
  { id: 'weekends', label: 'Weekends' },
  { id: 'whenever', label: 'Whenever I see something' },
] as const;

export type InterestId = (typeof INTEREST_OPTIONS)[number]['id'];
export type FrequencyId = (typeof FREQUENCY_OPTIONS)[number]['id'];
export type OnboardingAnswers = { interests: InterestId[]; frequency: FrequencyId | null };

const INTEREST_IDS = new Set<string>(INTEREST_OPTIONS.map(o => o.id));
const FREQUENCY_IDS = new Set<string>(FREQUENCY_OPTIONS.map(o => o.id));

/** Known ids only, no duplicates, in a stable order (the RPC sorts too). */
export function normalizeAnswers(a: { interests?: readonly string[]; frequency?: string | null }): OnboardingAnswers {
  const interests = [...new Set((a.interests ?? []).filter(x => INTEREST_IDS.has(x)))].sort() as InterestId[];
  const frequency = a.frequency && FREQUENCY_IDS.has(a.frequency) ? (a.frequency as FrequencyId) : null;
  return { interests, frequency };
}

export function rpcArgs(a: OnboardingAnswers): { p_interests: string[]; p_spotting_frequency: string | null } {
  return { p_interests: a.interests, p_spotting_frequency: a.frequency };
}

export type RpcError = { code?: string; message?: string; status?: number } | null;
export type RpcFn = (name: 'complete_onboarding', args: ReturnType<typeof rpcArgs>) => PromiseLike<{ error: RpcError }>;
export type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

export const pendingKey = (uid: string) => `apex.onboardingAnswers.pending.${uid}`;

/** Worth sending again later: the network, the function not deployed yet, or no session yet. */
export function isRetryable(err: RpcError): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  if (code === '22023' || code === 'P0002') return false; // invalid answer / no profile row: retrying cannot help
  return true;
}

export type SaveResult = 'saved' | 'pending' | 'dropped';

export async function submitAnswers(uid: string, answers: OnboardingAnswers, rpc: RpcFn, kv: KV): Promise<SaveResult> {
  const a = normalizeAnswers(answers);
  let error: RpcError = null;
  try {
    ({ error } = await rpc('complete_onboarding', rpcArgs(a)));
  } catch (e) {
    error = { message: e instanceof Error ? e.message : String(e) };
  }
  try {
    if (!error) {
      kv.removeItem(pendingKey(uid));
      return 'saved';
    }
    if (isRetryable(error)) {
      kv.setItem(pendingKey(uid), JSON.stringify(a));
      return 'pending';
    }
    kv.removeItem(pendingKey(uid));
  } catch {
    /* storage unavailable: nothing more to do */
  }
  return 'dropped';
}

/** On launch: sends answers left on this phone for this user, if any. */
export async function retryPendingAnswers(uid: string, rpc: RpcFn, kv: KV): Promise<SaveResult | null> {
  let raw: string | null = null;
  try {
    raw = kv.getItem(pendingKey(uid));
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    kv.removeItem(pendingKey(uid));
    return 'dropped';
  }
  return submitAnswers(uid, normalizeAnswers(parsed as OnboardingAnswers), rpc, kv);
}
