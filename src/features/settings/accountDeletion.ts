/**
 * Account deletion from the new Settings (SECURITY_AUDIT L1; DECISIONS D30). The protected store's `deleteAccount`
 * ignores the server's answer and signs out either way, so Settings asks the server itself first and only clears the
 * phone (the store call) when the server says everything is gone. A guest has nothing on the server: phone only.
 */
import { supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';

export type DeletionResult = { ok: true } | { ok: false; message: string };
export const DELETE_FAILED = 'Could not delete your account. Try again or contact support.';
const OFFLINE = 'You’re offline. Your account was not deleted.';
export const SIGN_IN_AGAIN = 'Your sign-in has expired. Sign in again, then delete your account.';

/** Same address as the store: the deployed site itself, or the production API from the app / dev. */
function apiBase(): string {
  return typeof window !== 'undefined' && window.location.hostname === 'apex-spotter.vercel.app' ? '' : 'https://apex-spotter.vercel.app';
}

export async function requestAccountDeletion(): Promise<DeletionResult | { ok: true; guest: true }> {
  const { data } = await supabase.auth.getSession();
  let token = data?.session?.access_token;
  if (!token) {
    // A real guest has nothing on the server. But a signed-in user whose session was lost (refresh failed) also has
    // no token here: treating them as a guest wiped the phone and signed them out while the account stayed.
    if (useApexStore.getState().authStatus === 'GUEST') return { ok: true, guest: true };
    const refreshed = await supabase.auth.refreshSession().catch(() => null);
    token = refreshed?.data?.session?.access_token;
    if (!token) return { ok: false, message: SIGN_IN_AGAIN };
  }
  let r: Response;
  try {
    r = await fetch(`${apiBase()}/api/account/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
  } catch {
    return { ok: false, message: OFFLINE };
  }
  let body: { success?: boolean } | null = null;
  try { body = await r.json(); } catch { body = null; }
  return r.ok && body?.success === true ? { ok: true } : { ok: false, message: DELETE_FAILED };
}
