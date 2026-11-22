/**
 * Creator attribution, app side (Part C, C4 / C5; DECISIONS D29). The server decides everything (`attach_referral`:
 * parsing, creator lookup, first-wins, locked after a purchase, self-referral); the app only carries the raw string.
 *
 * - Install referrer: read ONCE on the first launch through the local Android plugin `ApexInstallReferrer`
 *   (proposals/ANDROID_INSTALL_REFERRER.md, not built yet). While the plugin is missing the call fails and nothing is
 *   marked as read, so the first build that has it still reads the referrer (Play keeps it for 90 days).
 * - At the first sign-in after that, the stored string is sent to `attach_referral` once per account.
 * - Creator Code: typed on the paywall, sent as is (trimmed); the server answers.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';

type ReferrerPlugin = { getReferrer(): Promise<{ referrer: string | null }> };
const ApexInstallReferrer = registerPlugin<ReferrerPlugin>('ApexInstallReferrer');

const KEY_RAW = 'apex.installReferrer';
const KEY_READ = 'apex.installReferrer.read';
const doneKey = (uid: string) => `apex.installReferrer.sent.${uid}`;

const ls = {
  get(k: string): string | null {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set(k: string, v: string): void {
    try { localStorage.setItem(k, v); } catch { /* storage unavailable */ }
  },
};

/** For display / tests only; the server parses the raw string itself. */
export function parseReferrer(raw: string): { utmSource: string | null; utmCampaign: string | null } {
  let s = raw;
  try { s = decodeURIComponent(raw); } catch { /* keep raw */ }
  const p = new URLSearchParams(s);
  return { utmSource: p.get('utm_source'), utmCampaign: p.get('utm_campaign') };
}

export async function readInstallReferrerOnce(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android' || ls.get(KEY_READ) === '1') return;
  try {
    const { referrer } = await ApexInstallReferrer.getReferrer();
    const raw = typeof referrer === 'string' ? referrer.slice(0, 512) : '';
    if (raw) ls.set(KEY_RAW, raw);
    ls.set(KEY_READ, '1');
  } catch {
    /* plugin not in this build, or Play not reachable: try again next launch */
  }
}

export type AttachStatus = 'attached' | 'exists' | 'locked' | 'self' | 'not_found' | 'no_creator' | 'too_many' | 'error';

async function attach(raw: string | null, code: string | null): Promise<{ status: AttachStatus; handle?: string }> {
  const { data, error } = await supabase.rpc('attach_referral', { p_raw_referrer: raw, p_code: code });
  if (error || !data || typeof data.status !== 'string') return { status: 'error' };
  return { status: data.status as AttachStatus, handle: typeof data.handle === 'string' ? data.handle : undefined };
}

/** Sends the stored install referrer once per account. A network error is retried at the next sign-in / launch. */
export async function attachStoredReferrer(uid: string): Promise<void> {
  const raw = ls.get(KEY_RAW);
  if (!raw || ls.get(doneKey(uid)) === '1') return;
  const r = await attach(raw, null);
  if (r.status !== 'error' && r.status !== 'too_many') ls.set(doneKey(uid), '1');
}

export async function applyCreatorCode(code: string): Promise<{ status: AttachStatus; handle?: string }> {
  const c = code.trim();
  if (!c) return { status: 'not_found' };
  return attach(null, c);
}

let started = false;
export function startReferralSync(): void {
  if (started) return;
  started = true;
  void readInstallReferrerOnce().then(() => {
    let last: string | null = null;
    const onUser = () => {
      const id = useApexStore.getState().user?.id;
      if (!isValidUuid(id) || id === last) return;
      last = id;
      void attachStoredReferrer(id).catch(() => {});
    };
    onUser();
    useApexStore.subscribe(onUser);
  });
}
