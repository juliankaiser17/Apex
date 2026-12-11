/**
 * The signed-in user's scan count from get_my_scan_quota() (plan 2026-12-11). Read only: the server counts and
 * enforces (consume_scan_quota); this only shows it.
 *
 * Loaded at launch and on every account change, when the app comes back to the front, when the scanner opens,
 * after each finished scan (the garage grows), and when Pro status changes, so a stale count is rare.
 * Kept per account on the phone: offline shows the last answer for this account only, never another account's.
 * Guests have no server count (the RPC needs a session): nothing is loaded for them.
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { useProStatus } from '../pro/proStatus';
import { loadAppConfig, useAppConfig } from '../update/appConfigClient';
import { setLocalFreeCap, setServerScanQuota } from '../../utils/scanLimit';
import { parseQuota, scanLimitInputs, type ScanQuota } from './scanQuota';

export type ScanQuotaState = {
  /** the account the quota belongs to */
  userId: string | null;
  quota: ScanQuota | null;
  /** true when the quota came from the server in this session (not the phone's last copy) */
  fresh: boolean;
};

export const useScanQuota = create<ScanQuotaState>(() => ({ userId: null, quota: null, fresh: false }));

export const quotaCacheKey = (uid: string) => `apex.scanQuota.v1.${uid}`;

function signedInUser(): string | null {
  const id = useApexStore.getState().user?.id;
  return id && isValidUuid(id) ? id : null;
}

function readCache(uid: string): ScanQuota | null {
  try {
    const raw = localStorage.getItem(quotaCacheKey(uid));
    return raw ? parseQuota(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeCache(uid: string, raw: unknown): void {
  try {
    localStorage.setItem(quotaCacheKey(uid), JSON.stringify(raw));
  } catch {
    /* storage unavailable */
  }
}

let token = 0;

export async function loadScanQuota(): Promise<void> {
  const mine = ++token;
  const uid = signedInUser();
  if (!uid) {
    useScanQuota.setState({ userId: null, quota: null, fresh: false });
    return;
  }
  // a different account: drop the old one's numbers at once, show this account's last copy until the answer
  if (useScanQuota.getState().userId !== uid) useScanQuota.setState({ userId: uid, quota: readCache(uid), fresh: false });
  let raw: unknown = null;
  try {
    const { data, error } = await supabase.rpc('get_my_scan_quota');
    if (!error) raw = data;
  } catch {
    /* offline */
  }
  if (mine !== token || signedInUser() !== uid) return; // a newer load or another account meanwhile
  const q = parseQuota(raw);
  if (q) {
    writeCache(uid, raw);
    useScanQuota.setState({ userId: uid, quota: q, fresh: true });
  }
}

/** A scan just went through: show one less at once; the reload brings the server's number. */
function countOneScan(): void {
  const s = useScanQuota.getState();
  if (!s.quota || s.quota.remaining === null) return;
  const q = s.quota;
  useScanQuota.setState({
    quota: {
      ...q,
      used: q.used + 1,
      remaining: Math.max(0, q.remaining! - 1),
      usedMonth: q.usedMonth + 1,
      remainingMonth: q.remainingMonth === null ? null : Math.max(0, q.remainingMonth - 1),
    },
  });
}

/** Tells the scanner's limit (src/utils/scanLimit.ts, window 8) the server's count, or the cap to count against. */
function pushToScanLimit(): void {
  const { quota, fresh } = useScanQuota.getState();
  const { server, localCap } = scanLimitInputs(quota, fresh, useAppConfig.getState().config);
  setServerScanQuota(server);
  setLocalFreeCap(localCap);
}

let started = false;

/** Call once at app start (App.tsx). Safe to call twice. */
export function startScanQuotaSync(): void {
  if (started) return;
  started = true;
  pushToScanLimit();
  useScanQuota.subscribe(pushToScanLimit);
  useAppConfig.subscribe(pushToScanLimit);
  void loadScanQuota();
  // the caps and scan_tiers_live (get_app_config); UpdateGate loads it too, but only on Android
  void loadAppConfig();

  let account = signedInUser();
  let scannerOpen = useApexStore.getState().scannerOpen;
  let garageCount = useApexStore.getState().garage?.length ?? 0;
  useApexStore.subscribe(state => {
    const now = state.user?.id && isValidUuid(state.user.id) ? state.user.id : null;
    const opened = state.scannerOpen && !scannerOpen;
    const count = state.garage?.length ?? 0;
    // the garage also grows when it is first loaded after sign-in: only one new card while the scanner is open is a scan
    const grew = count > garageCount && now !== null && now === account;
    const scanned = grew && count === garageCount + 1 && state.scannerOpen;
    scannerOpen = state.scannerOpen;
    garageCount = count;
    if (now !== account) {
      account = now;
      void loadScanQuota();
      return;
    }
    if (scanned) countOneScan();
    if (opened || grew) void loadScanQuota();
  });

  let pro = useProStatus.getState().isPro;
  useProStatus.subscribe(s => {
    if (s.isPro === pro) return;
    pro = s.isPro;
    void loadScanQuota();
  });

  // back to the front: the native resume event, and the page becoming visible (web)
  void import('@capacitor/app')
    .then(({ App }) => App.addListener('resume', () => { void loadScanQuota(); void loadAppConfig(); }))
    .catch(() => {});
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void loadScanQuota();
    });
  }
}
