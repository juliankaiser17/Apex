/**
 * Trial reminder rules (plan 2026-12-10, owner changes 1). Pure: the notifier and the store answers are passed in, so
 * scripts/ui-migration/test-onboarding-flow.ts runs it in Node. trialReminder.ts wires it to the phone.
 *
 * One local notification, 2 days before the free trial ends. It stays only while the account is in its trial AND
 * will renew. It is removed when the trial is cancelled (will-renew off), the trial turns into a paid period, or Pro
 * ends. Checked on every refreshProStatus() (launch, sign-in, app back in front, after a purchase).
 */
import type { TrialPeriod } from '../onboarding/flow';

export const TRIAL_REMINDER_ID = 7301;
export const reminderCopy = {
  title: 'Your Apex Pro trial ends in 2 days',
  body: 'Keep Pro and it renews automatically. Not for you? Cancel anytime in Google Play.',
};

const DAY = 86_400_000;
const DAYS_PER: Record<TrialPeriod['unit'], number> = { day: 1, week: 7, month: 30, year: 365 };

/** When to remind: trial start + (length − 2 days). Null for a trial of 2 days or less (nothing useful to say). */
export function reminderAt(start: Date, trial: TrialPeriod): Date | null {
  const days = trial.value * DAYS_PER[trial.unit];
  if (!(days > 2)) return null;
  return new Date(start.getTime() + (days - 2) * DAY);
}

/** RevenueCat's view of the apex_pro entitlement; null = unknown (offline, web, not configured). */
export type EntitlementInfo = { active: boolean; willRenew: boolean; periodType: string | null } | null;

/** The server's webhook can lag a purchase by seconds; its "not Pro" is ignored this long after scheduling. */
export const SERVER_GRACE_MS = 60 * 60 * 1000;

/**
 * Keep the reminder?
 * - The store's answer (RevenueCat) decides: in the trial, active and will renew → keep; anything else → remove.
 * - Store unknown (offline): the server's "not Pro" (apex_entitlements, Pro ended) removes it, except within the grace
 *   period after scheduling. Otherwise keep: never drop it on a guess.
 */
export function shouldKeepReminder(info: EntitlementInfo, serverPro: boolean | null, recentlyScheduled = false): boolean {
  if (info !== null) return info.active && info.willRenew && String(info.periodType ?? '').toUpperCase() === 'TRIAL';
  return !(serverPro === false && !recentlyScheduled);
}

export type ReminderDeps = {
  getInfo: () => Promise<EntitlementInfo>;
  /** apex_entitlements for this account; null = not known. */
  serverPro: boolean | null;
  /** Scheduled less than SERVER_GRACE_MS ago. */
  recentlyScheduled: boolean;
  pendingIds: () => Promise<number[]>;
  cancel: (id: number) => Promise<void>;
};

/** Removes the reminder when it should no longer fire. Returns what happened (tests). */
export async function syncReminder(d: ReminderDeps): Promise<'none' | 'kept' | 'removed'> {
  const pending = await d.pendingIds().catch(() => [] as number[]);
  if (!pending.includes(TRIAL_REMINDER_ID)) return 'none';
  const info = await d.getInfo().catch(() => null);
  if (shouldKeepReminder(info, d.serverPro, d.recentlyScheduled)) return 'kept';
  await d.cancel(TRIAL_REMINDER_ID);
  return 'removed';
}
