/**
 * Keep the Google profile photo (update 1.1.1 item 4, OQ-27). The server copies it into our own storage once
 * (api/account/import-avatar.js); this asks it to, for a Google account that has no photo yet, and shows the result.
 *
 * Kept off the sign-in path (1.1.1 item 2): it waits until onboarding is finished, then a few seconds more.
 * One request per account per phone once the server has decided (imported / no picture / refused / already).
 * "retry_later", a network error or an endpoint that isn't deployed yet: asked again on the next launch.
 */
import { supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { avatarToSave } from '../../utils/avatar';
import { isFinalImportStatus, shouldImportGoogleAvatar } from './importGoogleAvatar.rules';

const DONE_KEY = 'apex.googleAvatarImport.';
export const IMPORT_DELAY_MS = 4000;
function apiBase(): string {
  return typeof window !== 'undefined' && window.location.hostname === 'apex-spotter.vercel.app' ? '' : 'https://apex-spotter.vercel.app';
}

function readDone(uid: string): boolean {
  try {
    return localStorage.getItem(DONE_KEY + uid) === '1';
  } catch {
    return false;
  }
}

function markDone(uid: string): void {
  try {
    localStorage.setItem(DONE_KEY + uid, '1');
  } catch {
    /* asked again next launch */
  }
}

export const IMPORT_TIMEOUT_MS = 15_000;

/**
 * Fire-and-forget: never throws, never shows anything. Endpoint not deployed yet (404 / 405), offline, timeout or a
 * server error: nothing happens and nothing is remembered, so the next launch asks again (once per launch).
 */
async function importOnce(uid: string): Promise<void> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), IMPORT_TIMEOUT_MS) : null;
  try {
    await importRequest(uid, ctrl?.signal);
  } catch {
    /* harmless: asked again next launch */
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function importRequest(uid: string, signal?: AbortSignal): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const session = data?.session;
  if (!session || session.user.id !== uid) return;
  const r = await fetch(`${apiBase()}/api/account/import-avatar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: '{}',
    signal,
  });
  if (!r.ok) return;
  const body = (await r.json().catch(() => null)) as { status?: string; avatarUrl?: string } | null;
  if (!isFinalImportStatus(body?.status)) return;
  markDone(uid);
  const link = body?.avatarUrl;
  if (body?.status !== 'imported' || typeof link !== 'string') return;
  // Local only: the server already saved it on the profile. Never over a photo picked meanwhile.
  useApexStore.setState(st => (st.user?.id === uid && !avatarToSave(st.user.avatarUrl) ? { user: { ...st.user, avatarUrl: link } } : {}));
}

let started = false;
export function startGoogleAvatarImport(): void {
  if (started) return;
  started = true;
  const asked = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let checking = false;

  const check = async () => {
    try {
      await decide();
    } catch {
      /* harmless: checked again on the next store change or launch */
    }
  };

  const decide = async () => {
    const s = useApexStore.getState();
    const uid = s.authStatus === 'AUTHENTICATED' ? s.user?.id ?? null : null;
    if (!uid || asked.has(uid) || timer || checking) return;
    // cheap checks first: most store updates stop here without touching the session
    if (!s.onboardingCompleted || avatarToSave(s.user?.avatarUrl) || readDone(uid)) return;
    checking = true;
    const { data } = await supabase.auth.getSession().finally(() => { checking = false; });
    const meta = data?.session?.user?.app_metadata as { provider?: string; providers?: string[] } | undefined;
    const providers = [...(meta?.providers ?? []), ...(meta?.provider ? [meta.provider] : [])];
    const ok = shouldImportGoogleAvatar({
      authenticated: true,
      uid,
      onboardingCompleted: s.onboardingCompleted,
      avatarUrl: s.user?.avatarUrl,
      providers,
      alreadyDone: readDone(uid),
    });
    if (!ok || data?.session?.user?.id !== uid) return;
    asked.add(uid);
    timer = setTimeout(() => {
      timer = null;
      void importOnce(uid);
    }, IMPORT_DELAY_MS);
  };

  void check();
  useApexStore.subscribe(() => void check());
}
