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
import { billingLogIn, billingLogOut, isProBillingEnabled } from './billing';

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
    return useProStatus.getState();
  }
  const exp = data?.pro_expires_at ? String(data.pro_expires_at) : null;
  const isPro = Boolean(data?.is_pro) && !!exp && new Date(exp).getTime() > Date.now();
  useProStatus.setState({ userId: uid, isPro, expiresAt: isPro ? exp : null, checked: true });
  return useProStatus.getState();
}

/**
 * After a purchase or restore: the webhook usually lands within seconds. Checks a few times; resolves with the last
 * state (the sheet says "being confirmed" if the server has not caught up).
 */
export async function waitForServerPro(tries = 6, delayMs = 2000): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if ((await refreshProStatus()).isPro) return true;
    await new Promise(r => setTimeout(r, delayMs));
  }
  return false;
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
    if (isProBillingEnabled()) void (id ? billingLogIn(id) : billingLogOut());
    void refreshProStatus().catch(() => {});
  };
  onUser();
  useApexStore.subscribe(onUser);
  useProStatus.subscribe(syncPremiumFlag);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && signedInId()) void refreshProStatus().catch(() => {});
    });
  }
}
