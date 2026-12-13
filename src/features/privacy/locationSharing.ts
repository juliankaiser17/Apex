/**
 * Location sharing: who can see where you spotted a car (A2; DECISIONS D19, D20, D22; fixes B-8).
 *
 * The setting lives on the server (`profiles.location_sharing`: 'approx' | 'hidden', written only through the RPC
 * `set_location_sharing`), and the server applies it (migration 2026-11-20_location_sharing.sql, live since
 * 2026-11-20; grid: 2026-12-13_location_grid.sql, D56): Approx. = others see the centre of the ~1.5 km grid cell
 * holding the spot, 5 minutes after the server got it; Hidden =
 * never. This module reads it back on app start and on every sign-in, saves changes, and keeps a copy on the phone
 * (the value for a guest, and what shows until the server answers).
 *
 * The app store is protected (OQ-1), so its old `locationDisplayMode` ('exact' | 'radius' | 'hidden') is kept in
 * step both ways: this value is mirrored into it (the composer and the old Settings read it), and a change made by
 * an old screen through `setLocationDisplayMode` is saved here ('exact' and 'radius' both mean Approx.: Exact is not
 * offered any more, D19).
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';

export type LocationSharing = 'approx' | 'hidden';
export const DEFAULT_SHARING: LocationSharing = 'approx';

export const sharingCopy = {
  title: 'Who can see where you spotted a car',
  approxShort: 'Approx.',
  approx: 'Approx. · ~1.5 km area, after 5 min',
  /** next to the short pill on the Map: "Approx." + this = the label above */
  approxDetail: '~1.5 km area, after 5 min',
  hiddenDetail: 'never shown to others',
  approxDesc: 'Others see the centre of the ~1.5 km area you were in, 5 minutes after it is saved.',
  hidden: 'Hidden',
  hiddenDesc: 'Others never see where you spotted it.',
  note: 'Applies to new spots. Spots already shown stay where they are. You always see your own spots.',
  saving: 'Saving…',
  saveFailed: 'Could not save your choice. Check your connection and try again.',
  guest: 'Saved on this phone. Sign in to keep it on your account.',
} as const;

type Display = 'exact' | 'radius' | 'hidden';
export const toDisplay = (m: LocationSharing): Display => (m === 'hidden' ? 'hidden' : 'radius');
export const fromDisplay = (d: Display | string | null | undefined): LocationSharing => (d === 'hidden' ? 'hidden' : 'approx');
const isSharing = (v: unknown): v is LocationSharing => v === 'approx' || v === 'hidden';

const storageKey = (who: string) => `apex.locationSharing.${who}`;
function readLocal(who: string): LocationSharing | null {
  try {
    const v = localStorage.getItem(storageKey(who));
    return isSharing(v) ? v : null;
  } catch {
    return null;
  }
}
function writeLocal(who: string, m: LocationSharing): void {
  try {
    localStorage.setItem(storageKey(who), m);
  } catch {
    /* storage blocked: the server copy still counts for a signed-in user */
  }
}

/** The account the setting belongs to: a signed-in user's id, or 'guest'. */
function currentAccount(): { who: string; signedIn: boolean } {
  const id = useApexStore.getState().user?.id;
  const signedIn = !!id && isValidUuid(id);
  return { who: signedIn ? (id as string) : 'guest', signedIn };
}

/** Puts the value into the app store's old field, so the screens that read it agree. */
function mirror(m: LocationSharing): void {
  const s = useApexStore.getState();
  if (fromDisplay(s.locationDisplayMode) !== m || s.locationDisplayMode === 'exact') s.setLocationDisplayMode(toDisplay(m));
}

interface SharingState {
  mode: LocationSharing;
  /** where the current value came from */
  source: 'default' | 'device' | 'server';
  /** false until the server answered for a signed-in user (or at once for a guest) */
  ready: boolean;
  saving: boolean;
  error: string | null;
  signedIn: boolean;
  setMode: (m: LocationSharing) => Promise<void>;
}

let loadToken = 0;

export const useLocationSharing = create<SharingState>((set, get) => ({
  mode: DEFAULT_SHARING,
  source: 'default',
  ready: false,
  saving: false,
  error: null,
  signedIn: false,
  setMode: async m => {
    if (!isSharing(m)) return;
    const { who, signedIn } = currentAccount();
    const prev = get().mode;
    if (m === prev && !get().error) return;
    set({ mode: m, saving: signedIn, error: null, signedIn });
    writeLocal(who, m);
    mirror(m);
    if (!signedIn) {
      set({ source: 'device', saving: false });
      return;
    }
    const { error } = await supabase.rpc('set_location_sharing', { p_mode: m });
    if (currentAccount().who !== who) return; // signed out meanwhile
    if (error) {
      set({ mode: prev, saving: false, error: sharingCopy.saveFailed });
      writeLocal(who, prev);
      mirror(prev);
      return;
    }
    set({ saving: false, source: 'server' });
  },
}));

/** Reads the setting for the current account: the phone's copy at once, then the server's. */
export async function loadLocationSharing(): Promise<void> {
  const token = ++loadToken;
  const { who, signedIn } = currentAccount();
  const local = readLocal(who);
  useLocationSharing.setState({ mode: local ?? DEFAULT_SHARING, source: local ? 'device' : 'default', ready: !signedIn, saving: false, error: null, signedIn });
  mirror(local ?? DEFAULT_SHARING);
  if (!signedIn) return;
  // Own row through get_my_profile(): location_sharing is not a public profile column (2026-12-08 profiles privacy fix).
  const { data, error } = await supabase.rpc('get_my_profile').select('location_sharing').maybeSingle();
  if (token !== loadToken) return; // another account meanwhile
  const value = (data as { location_sharing?: unknown } | null)?.location_sharing;
  if (!error && isSharing(value)) {
    useLocationSharing.setState({ mode: value, source: 'server', ready: true });
    writeLocal(who, value);
    mirror(value);
  } else {
    // offline or not readable: keep the phone's copy; the next sign-in or app start tries again
    useLocationSharing.setState({ ready: true });
  }
}

let started = false;

/** Call once at app start: loads now and on every account change, and saves changes made by old screens. */
export function startLocationSharingSync(): void {
  if (started) return;
  started = true;
  let account = currentAccount().who;
  let auth = useApexStore.getState().authStatus;
  void loadLocationSharing();
  useApexStore.subscribe(state => {
    const now = currentAccount().who;
    const authChanged = state.authStatus !== auth;
    auth = state.authStatus;
    if (now !== account || (authChanged && state.authStatus === 'AUTHENTICATED')) {
      account = now;
      void loadLocationSharing();
      return;
    }
    const sh = useLocationSharing.getState();
    if (sh.saving) return;
    if (sh.ready && fromDisplay(state.locationDisplayMode) !== sh.mode) void sh.setMode(fromDisplay(state.locationDisplayMode));
    // an old screen's "exact" means Approx. (D19); when that is already the setting, only the old field is put right
    else if (state.locationDisplayMode === 'exact') mirror(sh.mode);
  });
}
