/**
 * The trial reminder on the phone (@capacitor/local-notifications), rules in trialReminderLogic.ts. Native Android
 * only; everywhere else every call is a no-op. Never asks for permission itself: the onboarding notifications step
 * does. Not an exact alarm (no SCHEDULE_EXACT_ALARM): it may arrive a little late, which is fine 2 days ahead.
 */
import { Capacitor } from '@capacitor/core';
import type { TrialPeriod } from '../onboarding/flow';
import { getProEntitlementInfo } from './billing';
import { reminderAt, reminderCopy, SERVER_GRACE_MS, syncReminder, TRIAL_REMINDER_ID } from './trialReminderLogic';

const SCHEDULED_AT_KEY = 'apex.trialReminder.scheduledAt';
const isNativeAndroid = () => Capacitor.getPlatform() === 'android';
const notifier = () => import('@capacitor/local-notifications').then(m => m.LocalNotifications);

/** After a trial purchase (and again once notifications are allowed). Same id, so calling twice is harmless. */
export async function scheduleTrialReminder(trial: TrialPeriod, start = new Date()): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const at = reminderAt(start, trial);
  if (!at) return false;
  try {
    const notes = await notifier();
    if ((await notes.checkPermissions()).display !== 'granted') return false;
    await notes.schedule({
      notifications: [{ id: TRIAL_REMINDER_ID, title: reminderCopy.title, body: reminderCopy.body, schedule: { at, allowWhileIdle: false } }],
    });
    try {
      localStorage.setItem(SCHEDULED_AT_KEY, String(Date.now()));
    } catch {
      /* storage unavailable */
    }
    return true;
  } catch {
    return false;
  }
}

/** Called from refreshProStatus(): removes the reminder once the trial is cancelled, converted or over. */
export async function syncTrialReminder(serverPro: boolean | null): Promise<void> {
  if (!isNativeAndroid()) return;
  let scheduledAt = 0;
  try {
    scheduledAt = Number(localStorage.getItem(SCHEDULED_AT_KEY)) || 0;
  } catch {
    /* storage unavailable */
  }
  try {
    const notes = await notifier();
    await syncReminder({
      serverPro,
      recentlyScheduled: Date.now() - scheduledAt < SERVER_GRACE_MS,
      getInfo: getProEntitlementInfo,
      pendingIds: async () => (await notes.getPending()).notifications.map(n => n.id),
      cancel: async id => notes.cancel({ notifications: [{ id }] }),
    });
  } catch {
    /* plugin missing in this build: nothing was scheduled either */
  }
}
