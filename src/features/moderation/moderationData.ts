/**
 * Reports and blocks that reach the server (legal sprint A2, docs/legal/PROGRAM_LOG.md).
 * Server: docs/ui-migration/db/migrations/2026-11-27_moderation.sql (submit_report, block_user, unblock_user,
 * get_my_blocks; RESTRICTIVE policies hide blocked people's posts, comments, cards and messages both ways).
 * Rules for the screens: a report or block is shown as done ONLY after the server confirmed it; every failure has an
 * honest message. The store's `user.blockedUsers` mirrors the server list so the existing Feed / Comments filters work.
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';

export type ReportTargetType = 'post' | 'comment' | 'user' | 'message' | 'spot';

export const REPORT_REASONS = [
  { code: 'harassment', label: 'Harassment or hate' },
  { code: 'privacy_plate_or_face', label: 'Shows a number plate, a face or a home' },
  { code: 'doxxing_location', label: 'Reveals where someone lives or is right now' },
  { code: 'sexual_content', label: 'Sexual or violent content' },
  { code: 'child_safety', label: 'Child safety concern' },
  { code: 'dangerous_driving', label: 'Dangerous driving or chasing cars' },
  { code: 'trespass', label: 'Taken on private property' },
  { code: 'spam', label: 'Spam or scam' },
  { code: 'fake_vehicle', label: 'Fake or stolen photo' },
  { code: 'ip_trademark', label: 'Copyright or trademark' },
  { code: 'other', label: 'Something else' },
] as const;
export type ReasonCode = (typeof REPORT_REASONS)[number]['code'];

export type ModFailure = 'signin' | 'rate' | 'notfound' | 'own' | 'offline' | 'server';
export type ModResult = { ok: true; already?: boolean; hidden?: boolean } | { ok: false; reason: ModFailure };

export const moderationCopy = {
  reported: 'Report received. We review reports and remove content that breaks the Community Guidelines.',
  alreadyReported: 'You already reported this. It is waiting for review.',
  blocked: (h: string) => `@${h} is blocked. You won't see each other's posts, comments or cards, and you can't message each other.`,
  blockConfirm: (h: string) => `You won't see each other's posts, comments or cards, you can't message each other, and any friendship ends. @${h} is not told.`,
  failure: {
    signin: 'Sign in to report or block.',
    rate: 'Too many reports in a short time. Try again later.',
    notfound: 'This is no longer available.',
    own: "You can't report your own content.",
    offline: "Couldn't reach Apex. Check your connection and try again.",
    server: "Couldn't send it. Try again.",
  } satisfies Record<ModFailure, string>,
} as const;

type PgError = { code?: string; message?: string; details?: string } | null;
function classify(error: PgError): ModFailure {
  const text = `${error?.code ?? ''} ${error?.message ?? ''} ${error?.details ?? ''}`;
  if (/PT429|rate_limited/i.test(text)) return 'rate';
  if (/P0002|target_not_found/.test(text)) return 'notfound';
  if (/own_content/.test(text)) return 'own';
  if (/42501|Authentication required/i.test(text)) return 'signin';
  if (/Failed to fetch|NetworkError|network|fetch failed|Load failed/i.test(text)) return 'offline';
  return 'server';
}

const myId = () => {
  const id = useApexStore.getState().user?.id;
  return isValidUuid(id) ? id : null;
};

/** Sends a report. Resolves ok only when the server saved it (or already had it from you). */
export async function submitReport(targetType: ReportTargetType, targetId: string, reason: ReasonCode, details?: string): Promise<ModResult> {
  if (!myId()) return { ok: false, reason: 'signin' };
  if (!isValidUuid(targetId)) return { ok: false, reason: 'notfound' }; // a phone-only sample post: nothing to report
  try {
    const { data, error } = await supabase.rpc('submit_report', {
      p_target_type: targetType,
      p_target_id: targetId,
      p_reason_code: reason,
      p_details: details?.trim() ? details.trim().slice(0, 1000) : null,
    });
    if (error) return { ok: false, reason: classify(error) };
    const r = data as { ok?: boolean; already_reported?: boolean; hidden?: boolean } | null;
    if (!r || r.ok !== true) return { ok: false, reason: 'server' };
    return { ok: true, already: r.already_reported === true, hidden: r.hidden === true };
  } catch (e) {
    return { ok: false, reason: classify({ message: String((e as Error)?.message ?? e) }) };
  }
}

export type BlockedProfile = { id: string; username: string; avatarUrl: string | null };
type BlocksState = { list: BlockedProfile[]; status: 'idle' | 'loading' | 'ready' | 'error'; forUser: string | null };
export const useBlockedProfiles = create<BlocksState>(() => ({ list: [], status: 'idle', forUser: null }));

function mirrorToStore(ids: string[]) {
  const s = useApexStore.getState();
  const before = s.user?.blockedUsers ?? [];
  const same = before.length === ids.length && before.every(id => ids.includes(id));
  if (same) return;
  useApexStore.setState({
    user: { ...s.user, blockedUsers: ids },
    feedPosts: s.feedPosts.filter(p => !ids.includes(p.user.id)),
  });
}

/** Hides a blocked person on this phone (store filters) and adds them to the Settings list. */
export function applyBlockLocally(userId: string, username?: string): void {
  useApexStore.getState().blockUser(userId);
  if (!isValidUuid(userId)) return;
  const cur = useBlockedProfiles.getState();
  if (!cur.list.some(p => p.id === userId)) {
    useBlockedProfiles.setState({ list: [{ id: userId, username: username || 'spotter', avatarUrl: null }, ...cur.list] });
  }
}

/** Blocks on the server, then (unless `local: false`, for a caller that applies it later) hides them on this phone. */
export async function blockUserSaved(userId: string, username?: string, opts: { local?: boolean } = {}): Promise<ModResult> {
  const local = opts.local !== false;
  if (!isValidUuid(userId)) {
    // a sample spotter without an account: nothing on the server to block; hidden on this phone as before
    if (local) applyBlockLocally(userId, username);
    return { ok: true };
  }
  if (!myId()) return { ok: false, reason: 'signin' };
  try {
    const { error } = await supabase.rpc('block_user', { p_user: userId });
    if (error) return { ok: false, reason: classify(error) };
  } catch (e) {
    return { ok: false, reason: classify({ message: String((e as Error)?.message ?? e) }) };
  }
  if (local) applyBlockLocally(userId, username);
  return { ok: true };
}

export async function unblockUserSaved(userId: string): Promise<ModResult> {
  if (isValidUuid(userId)) {
    if (!myId()) return { ok: false, reason: 'signin' };
    try {
      const { error } = await supabase.rpc('unblock_user', { p_user: userId });
      if (error) return { ok: false, reason: classify(error) };
    } catch (e) {
      return { ok: false, reason: classify({ message: String((e as Error)?.message ?? e) }) };
    }
  }
  useApexStore.getState().unblockUser(userId);
  useBlockedProfiles.setState(s => ({ list: s.list.filter(p => p.id !== userId) }));
  return { ok: true };
}

const MIGRATED = (uid: string) => `apex.blocksOnServer.${uid}`;

/** Loads your blocks from the server (with names) and mirrors them into the store. Blocks that were saved only on
 *  this phone before reports and blocks reached the server are sent up once. */
export async function loadBlocks(): Promise<void> {
  const uid = myId();
  if (!uid) {
    useBlockedProfiles.setState({ list: [], status: 'idle', forUser: null });
    return;
  }
  useBlockedProfiles.setState({ status: 'loading', forUser: uid });
  let migrated = true;
  try { migrated = localStorage.getItem(MIGRATED(uid)) === '1'; } catch { /* storage blocked: skip the one-time upload */ }
  if (!migrated) {
    const local = (useApexStore.getState().user?.blockedUsers ?? []).filter(isValidUuid);
    let allOk = true;
    for (const id of local.slice(0, 100)) {
      const { error } = await supabase.rpc('block_user', { p_user: id }).then(r => r, e => ({ error: e }));
      if (error && classify(error as PgError) !== 'notfound') allOk = false;
    }
    if (allOk) try { localStorage.setItem(MIGRATED(uid), '1'); } catch { /* next start tries again */ }
  }
  const { data, error } = await supabase.rpc('get_my_blocks').then(r => r, e => ({ data: null, error: e }));
  if (myId() !== uid) return; // account changed meanwhile
  if (error || !Array.isArray(data)) {
    useBlockedProfiles.setState({ status: 'error' });
    return;
  }
  const list = (data as { user_id: string; username: string | null; avatar_url: string | null }[]).map(r => ({
    id: r.user_id,
    username: r.username || 'spotter',
    avatarUrl: r.avatar_url,
  }));
  useBlockedProfiles.setState({ list, status: 'ready', forUser: uid });
  // phone-only sample spotters stay blocked locally; server people come from the server
  const localOnly = (useApexStore.getState().user?.blockedUsers ?? []).filter(id => !isValidUuid(id));
  mirrorToStore([...list.map(p => p.id), ...localOnly]);
}

let started = false;
export function startModerationSync(): void {
  if (started) return;
  started = true;
  void loadBlocks();
  useApexStore.subscribe((state, prev) => {
    if (state.user?.id !== prev.user?.id) void loadBlocks();
  });
}
