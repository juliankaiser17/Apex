/**
 * Onboarding acquisition attribution ("How did you hear about Apex?").
 * Separated completely from creator referral codes (`src/features/pro/referral.ts`).
 *
 * - Validates against the 10 canonical allowed options.
 * - Persists selections locally (`apex.discovery.attribution`) so Guest Spotters and offline sessions
 *   retain their choice across restarts and sync idempotently when an authenticated account becomes active.
 * - Also tracks an in-progress onboarding checkpoint (`apex.onboarding.checkpoint`) so interrupted onboarding
 *   after permissions resumes cleanly without repeating permission prompts.
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';

export type DiscoverySource =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'friend_family'
  | 'community_forum'
  | 'creator_influencer'
  | 'google_search'
  | 'app_store'
  | 'car_meet_event'
  | 'other';

export interface DiscoveryOption {
  readonly id: DiscoverySource;
  readonly label: string;
}

export const DISCOVERY_OPTIONS: ReadonlyArray<DiscoveryOption> = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'friend_family', label: 'A friend / Family' },
  { id: 'community_forum', label: 'Car community / Forum' },
  { id: 'creator_influencer', label: 'Creator / Influencer' },
  { id: 'google_search', label: 'Google / Search' },
  { id: 'app_store', label: 'App Store / Google Play' },
  { id: 'car_meet_event', label: 'Car meet / Automotive event' },
  { id: 'other', label: 'Other' },
] as const;

const ALLOWED_SOURCES = new Set<string>(DISCOVERY_OPTIONS.map(o => o.id));

export function isValidDiscoverySource(value: unknown): value is DiscoverySource {
  return typeof value === 'string' && ALLOWED_SOURCES.has(value);
}

const ATTRIBUTION_KEY = 'apex.discovery.attribution';
const CHECKPOINT_KEY = 'apex.onboarding.checkpoint';

export type ResumableOnboardingStep =
  | 'profile_setup'
  | 'trial'
  | 'plans'
  | 'interests'
  | 'frequency'
  | 'cam_perm'
  | 'loc_perm'
  | 'notif_perm'
  | 'celebration'
  | 'discovery';

const RESUMABLE_STEPS = new Set<string>([
  'profile_setup',
  'trial',
  'plans',
  'interests',
  'frequency',
  'cam_perm',
  'loc_perm',
  'notif_perm',
  'celebration',
  'discovery',
]);

type StoredAttribution = {
  pendingSource: DiscoverySource | null;
  syncedByUser: Record<string, DiscoverySource>;
  skippedByUser: Record<string, boolean>;
  guestHandled: boolean;
  recordedAt: string | null;
};

type StoredCheckpoint = {
  step: ResumableOnboardingStep;
  accountKey: string;
  discoveryEligible?: boolean;
  verifiedAge?: number;
};

export interface OnboardingCheckpointData {
  step: ResumableOnboardingStep;
  discoveryEligible: boolean;
  verifiedAge: number | null;
}

const ls = {
  get(key: string): string | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  },
  set(key: string, val: string): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, val);
    } catch {
      /* storage unavailable */
    }
  },
  remove(key: string): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  },
};

function readAttribution(): StoredAttribution {
  const empty: StoredAttribution = {
    pendingSource: null,
    syncedByUser: {},
    skippedByUser: {},
    guestHandled: false,
    recordedAt: null,
  };
  const raw = ls.get(ATTRIBUTION_KEY);
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAttribution> | null;
    if (!parsed || typeof parsed !== 'object') return empty;
    const syncedByUser: Record<string, DiscoverySource> = {};
    if (parsed.syncedByUser && typeof parsed.syncedByUser === 'object') {
      for (const [uid, src] of Object.entries(parsed.syncedByUser)) {
        if (isValidUuid(uid) && isValidDiscoverySource(src)) syncedByUser[uid] = src;
      }
    }
    const skippedByUser: Record<string, boolean> = {};
    if (parsed.skippedByUser && typeof parsed.skippedByUser === 'object') {
      for (const [uid, v] of Object.entries(parsed.skippedByUser)) {
        if (isValidUuid(uid) && v === true) skippedByUser[uid] = true;
      }
    }
    return {
      pendingSource: isValidDiscoverySource(parsed.pendingSource) ? parsed.pendingSource : null,
      syncedByUser,
      skippedByUser,
      guestHandled: parsed.guestHandled === true,
      recordedAt: typeof parsed.recordedAt === 'string' ? parsed.recordedAt : null,
    };
  } catch {
    return empty;
  }
}

function writeAttribution(next: StoredAttribution): void {
  ls.set(ATTRIBUTION_KEY, JSON.stringify(next));
}

export function getSavedDiscoveryState(): Readonly<StoredAttribution> {
  return readAttribution();
}

export function hasHandledDiscovery(userId?: string | null): boolean {
  const uid = isValidUuid(userId) ? userId : null;
  const st = readAttribution();
  if (uid) return Boolean(st.syncedByUser[uid] || st.skippedByUser[uid]);
  return st.guestHandled || st.pendingSource !== null;
}

export function loadOnboardingCheckpointData(userId?: string | null): OnboardingCheckpointData | null {
  const raw = ls.get(CHECKPOINT_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredCheckpoint> | null;
    if (!parsed || typeof parsed.step !== 'string' || !RESUMABLE_STEPS.has(parsed.step)) return null;
    const expectedKey = isValidUuid(userId) ? userId : 'guest';
    if (parsed.accountKey !== expectedKey) return null;
    return {
      step: parsed.step as ResumableOnboardingStep,
      discoveryEligible: parsed.discoveryEligible !== false,
      verifiedAge:
        typeof parsed.verifiedAge === 'number' && Number.isInteger(parsed.verifiedAge) && parsed.verifiedAge >= 13
          ? parsed.verifiedAge
          : null,
    };
  } catch {
    return null;
  }
}

export function saveOnboardingCheckpoint(
  step: ResumableOnboardingStep,
  userId?: string | null,
  extras?: { discoveryEligible?: boolean; verifiedAge?: number | null },
): void {
  const accountKey = isValidUuid(userId) ? userId : 'guest';
  const prev = loadOnboardingCheckpointData(userId);
  const discoveryEligible =
    extras?.discoveryEligible !== undefined ? extras.discoveryEligible : (prev?.discoveryEligible ?? true);
  const verifiedAge =
    extras?.verifiedAge !== undefined
      ? (extras.verifiedAge ?? undefined)
      : (prev?.verifiedAge ?? undefined);
  const next: StoredCheckpoint = {
    step,
    accountKey,
    discoveryEligible,
    ...(typeof verifiedAge === 'number' ? { verifiedAge } : {}),
  };
  ls.set(CHECKPOINT_KEY, JSON.stringify(next));
}

export function loadOnboardingCheckpoint(userId?: string | null): ResumableOnboardingStep | null {
  return loadOnboardingCheckpointData(userId)?.step ?? null;
}

export function clearOnboardingCheckpoint(): void {
  ls.remove(CHECKPOINT_KEY);
}

const REMOTE_CHECK_TIMEOUT_MS = 2000;

/**
 * Checks whether an authenticated user already has a discovery attribution saved on Supabase
 * (e.g. after reinstalling or signing in on a new device). Fails open (returns false) on network/schema error.
 */
export async function hasRemoteDiscoverySource(userId?: string | null): Promise<boolean> {
  if (!isValidUuid(userId)) return false;
  if (hasHandledDiscovery(userId)) return true;
  try {
    const query = supabase
      .from('user_discovery_sources')
      .select('source')
      .eq('user_id', userId)
      .maybeSingle();
    const timeout = new Promise<{ data: null; error: Error }>(resolve =>
      setTimeout(() => resolve({ data: null, error: new Error('timeout') }), REMOTE_CHECK_TIMEOUT_MS),
    );
    const { data, error } = await Promise.race([query, timeout]);
    if (error || !data) return false;
    const src = (data as { source?: unknown }).source;
    if (isValidDiscoverySource(src)) {
      const latest = readAttribution();
      writeAttribution({
        ...latest,
        pendingSource: latest.pendingSource && !latest.syncedByUser[userId] ? null : latest.pendingSource,
        syncedByUser: { ...latest.syncedByUser, [userId]: src },
      });
    }
    return true;
  } catch {
    return false;
  }
}

const RPC_TIMEOUT_MS = 4000;

async function callRecordDiscoveryRpc(source: DiscoverySource): Promise<DiscoverySource | null> {
  try {
    const rpcCall = supabase.rpc('record_discovery_source', { p_source: source });
    const timeout = new Promise<{ data: null; error: Error }>(resolve =>
      setTimeout(() => resolve({ data: null, error: new Error('timeout') }), RPC_TIMEOUT_MS),
    );
    const { data, error } = await Promise.race([rpcCall, timeout]);
    if (error || !data || typeof data !== 'object') return null;
    const rec = data as { status?: unknown; source?: unknown };
    if (rec.status !== 'recorded' && rec.status !== 'exists') return null;
    return isValidDiscoverySource(rec.source) ? rec.source : source;
  } catch {
    return null;
  }
}

export type DiscoverySubmitResult =
  | { ok: true; source: DiscoverySource; synced: boolean }
  | { ok: false; error: string };

let submitInFlight: Promise<DiscoverySubmitResult> | null = null;
let syncInFlight: Promise<void> | null = null;

/**
 * Validates and persists the user's selected discovery source.
 * Prevents duplicate concurrent submissions, persists locally for guests/offline resilience,
 * and syncs immediately to Supabase when authenticated.
 */
export async function submitDiscoveryAttribution(
  source: DiscoverySource,
): Promise<DiscoverySubmitResult> {
  if (!isValidDiscoverySource(source)) {
    return { ok: false, error: 'Please select an option to continue.' };
  }
  if (submitInFlight) return submitInFlight;

  submitInFlight = (async (): Promise<DiscoverySubmitResult> => {
    const state = useApexStore.getState();
    const uid = state.authStatus === 'AUTHENTICATED' && isValidUuid(state.user?.id) ? state.user.id : null;
    const prev = readAttribution();

    if (uid && prev.syncedByUser[uid]) {
      return { ok: true, source: prev.syncedByUser[uid], synced: true };
    }

    const recordedAt = prev.recordedAt || new Date().toISOString();
    const staged: StoredAttribution = {
      ...prev,
      pendingSource: prev.pendingSource ?? source,
      guestHandled: uid ? prev.guestHandled : true,
      recordedAt,
    };
    writeAttribution(staged);

    if (!uid) {
      return { ok: true, source: staged.pendingSource ?? source, synced: false };
    }

    const syncedSource = await callRecordDiscoveryRpc(staged.pendingSource ?? source);
    if (syncedSource) {
      const latest = readAttribution();
      writeAttribution({
        ...latest,
        pendingSource: null,
        syncedByUser: { ...latest.syncedByUser, [uid]: syncedSource },
        recordedAt: latest.recordedAt || recordedAt,
      });
      return { ok: true, source: syncedSource, synced: true };
    }

    return { ok: true, source: staged.pendingSource ?? source, synced: false };
  })();

  try {
    return await submitInFlight;
  } finally {
    submitInFlight = null;
  }
}

/** Records an explicit skip without forcing authentication or writing a fake source. */
export function skipDiscoveryAttribution(): void {
  const state = useApexStore.getState();
  const uid = state.authStatus === 'AUTHENTICATED' && isValidUuid(state.user?.id) ? state.user.id : null;
  const prev = readAttribution();
  writeAttribution({
    ...prev,
    guestHandled: uid ? prev.guestHandled : true,
    skippedByUser: uid ? { ...prev.skippedByUser, [uid]: true } : prev.skippedByUser,
  });
}

/** Syncs any pending local discovery attribution (e.g. from prior guest onboarding) after authentication. */
export async function syncPendingDiscoveryAttribution(uid: string): Promise<void> {
  if (!isValidUuid(uid)) return;
  const cur = readAttribution();
  if (!cur.pendingSource || cur.syncedByUser[uid]) return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const syncedSource = await callRecordDiscoveryRpc(cur.pendingSource!);
    if (!syncedSource) return;
    const latest = readAttribution();
    writeAttribution({
      ...latest,
      pendingSource: null,
      syncedByUser: { ...latest.syncedByUser, [uid]: syncedSource },
    });
  })();

  try {
    await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}

let started = false;
/** Subscribes to auth/onboarding transitions to sync guest attributions on sign-up and clear checkpoints on sign-out. */
export function startDiscoveryAttributionSync(): void {
  if (started) return;
  started = true;

  let prevOnboarded = useApexStore.getState().onboardingCompleted;
  let lastSyncedUid: string | null = null;

  const check = () => {
    const s = useApexStore.getState();
    if (prevOnboarded && !s.onboardingCompleted) {
      clearOnboardingCheckpoint();
    }
    prevOnboarded = s.onboardingCompleted;

    if (s.onboardingCompleted) {
      clearOnboardingCheckpoint();
    }

    const uid = s.authStatus === 'AUTHENTICATED' && isValidUuid(s.user?.id) ? s.user.id : null;
    if (uid && uid !== lastSyncedUid) {
      lastSyncedUid = uid;
      void syncPendingDiscoveryAttribution(uid).catch(() => {});
    } else if (!uid) {
      lastSyncedUid = null;
    }
  };

  check();
  useApexStore.subscribe(check);

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      const s = useApexStore.getState();
      if (s.authStatus === 'AUTHENTICATED' && isValidUuid(s.user?.id)) {
        void syncPendingDiscoveryAttribution(s.user.id).catch(() => {});
      }
    });
  }
}
