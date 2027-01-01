/**
 * Apex Pro status from the server (Part C core, C0; DECISIONS D28). The truth is the signed-in user's own
 * `apex_entitlements` row (RLS: own row only), written only by the RevenueCat webhook. The 30-scan cap is enforced by
 * the server from the same row (consume_scan_quota); this module only shows it and keeps RevenueCat's app user id in
 * step with the Supabase account.
 *
 * It also owns the store's `user.isPremium` (window 3, DECISIONS D31; it replaced `mockPremiumReset.ts`): always equal
 * to the server's Pro for the signed-in account, false for guests and until the first answer. `isPremium` lifts the
 * phone's own scan gate (the server still caps Pro at 30) and unlocks the Enthusiast-only card skins; it no longer
 * changes XP (the store's +10 % bonus was removed in window 3). A value set by hand on a phone is put back at once.
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { isMonetizationEnabled } from '../../ui/flags';
import { billingLogIn, billingLogOut, restore } from './billing';
import { CONFIRM_WINDOW_MS, RESTORE_SCREEN_WAIT_MS, confirmDelays, watchUntilPro } from './proConfirm';
import { reportAppVersion } from '../funnel/funnelLog';
import { logAppOpen } from '../funnel/appOpens';

/** Trial reminder (Update 1): drop it once the trial is cancelled, converted or Pro ended. Lazy: Android only. */
const syncReminder = (serverPro: boolean | null) => {
  if (!isMonetizationEnabled()) return;
  void import('./trialReminder').then(m => m.syncTrialReminder(serverPro)).catch(() => {});
};

export type ProState = { userId: string | null; isPro: boolean; expiresAt: string | null; checked: boolean };
export const useProStatus = create<ProState>(() => ({ userId: null, isPro: false, expiresAt: null, checked: false }));

const signedInId = (): string | null => {
  const id = useApexStore.getState().user?.id;
  return isValidUuid(id) ? id : null;
};

/** Reads the own entitlement row. A read error keeps the last known value (never turns Pro on). */
export async function refreshProStatus(): Promise<ProState> {
  const uid = signedInId();
  if (!uid) {
    useProStatus.setState({ userId: null, isPro: false, expiresAt: null, checked: true });
    return useProStatus.getState();
  }
  const { data, error } = await supabase
    .from('apex_entitlements')
    .select('is_pro, pro_expires_at')
    .eq('user_id', uid)
    .maybeSingle();
  if (signedInId() !== uid) return useProStatus.getState(); // signed out or switched meanwhile
  if (error) {
    useProStatus.setState(s => ({ ...s, userId: uid, checked: true, isPro: s.userId === uid ? s.isPro : false }));
    syncReminder(null);
    return useProStatus.getState();
  }
  const exp = data?.pro_expires_at ? String(data.pro_expires_at) : null;
  const isPro = Boolean(data?.is_pro) && !!exp && new Date(exp).getTime() > Date.now();
  useProStatus.setState({ userId: uid, isPro, expiresAt: isPro ? exp : null, checked: true });
  syncReminder(isPro);
  return useProStatus.getState();
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** The one background check after a purchase or restore (proConfirm.ts). A second request restarts its schedule. */
let watch: { uid: string; promise: Promise<boolean>; restart: boolean } | null = null;

/** Starts (or restarts) the ~2-minute background check for Pro on the signed-in account. */
export function watchServerPro(): Promise<boolean> {
  const uid = signedInId();
  if (!uid) return Promise.resolve(false);
  if (watch && watch.uid === uid) {
    watch.restart = true;
    return watch.promise;
  }
  const entry: { uid: string; promise: Promise<boolean>; restart: boolean } = { uid, promise: Promise.resolve(false), restart: false };
  entry.promise = watchUntilPro(confirmDelays(), {
    check: async () => (await refreshProStatus()).isPro,
    sleep,
    stillValid: () => signedInId() === uid,
    takeRestart: () => {
      const r = entry.restart;
      entry.restart = false;
      return r;
    },
  }).finally(() => {
    if (watch === entry) watch = null;
  });
  watch = entry;
  return entry.promise;
}

/**
 * After a purchase or restore: true as soon as the server has Pro, false if `screenMs` passes first. The background
 * check keeps going for its full ~2 minutes either way, and Pro shows up on its own when it lands.
 */
export async function waitForServerPro(screenMs: number = CONFIRM_WINDOW_MS): Promise<boolean> {
  return Promise.race([watchServerPro(), sleep(screenMs).then(() => false)]);
}

export type RestoreOutcome =
  | { kind: 'sign_in' }
  | { kind: 'restored'; confirmed: boolean }
  | { kind: 'none' }
  | { kind: 'offline' }
  | { kind: 'failed'; message: string };

/** Restores an existing Google Play subscription through RevenueCat and refreshes server entitlement state. */
export async function restoreExistingSubscription(): Promise<RestoreOutcome> {
  if (!signedInId()) return { kind: 'sign_in' };
  const r = await restore();
  if (r.kind === 'cancelled') return { kind: 'failed', message: 'Restore didn’t finish. Try again.' };
  if (r.kind === 'offline') return { kind: 'offline' };
  if (r.kind === 'failed') return { kind: 'failed', message: r.message };
  if (r.kind === 'pending') return { kind: 'failed', message: 'A payment is still pending with Google Play. Try again once it’s confirmed.' };
  if (r.proNow) {
    const confirmed = await waitForServerPro(RESTORE_SCREEN_WAIT_MS);
    return { kind: 'restored', confirmed };
  }
  const st = await refreshProStatus();
  return st.isPro ? { kind: 'restored', confirmed: true } : { kind: 'none' };
}

/** Keeps `user.isPremium` equal to the server's Pro for the signed-in account (and clears the old mock's date). */
function syncPremiumFlag(): void {
  const user = useApexStore.getState().user;
  if (!user) return;
  const pro = useProStatus.getState();
  const want = pro.isPro && pro.userId !== null && pro.userId === signedInId();
  if (Boolean(user.isPremium) !== want || user.premiumUntil) {
    useApexStore.setState({ user: { ...user, isPremium: want, premiumUntil: undefined } });
  }
}

let started = false;
/** Safe to call more than once (StrictMode). */
export function startProSync(): void {
  if (started) return;
  started = true;
  let lastId: string | null | undefined;
  const onUser = () => {
    syncPremiumFlag();
    const id = signedInId();
    if (id === lastId) return;
    lastId = id;
    void (id ? billingLogIn(id) : billingLogOut());
    void refreshProStatus().catch(() => {});
    // the app version per account (D65): once after sign-in, at most once a day; fire-and-forget, never throws
    if (id) void reportAppVersion(id);
    // app opens (2027-01-01): a start after sign-in counts as an open; fire-and-forget, never throws
    if (id) logAppOpen(false);
  };
  onUser();
  useApexStore.subscribe(onUser);
  useProStatus.subscribe(syncPremiumFlag);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && signedInId()) {
        void refreshProStatus().catch(() => {});
        logAppOpen(true);
      }
    });
  }
}
