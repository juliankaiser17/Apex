/** Client for /api/cards/correct (DECISIONS D48). Same address and session as the other app endpoints. */
import { supabase } from '../../lib/supabase';

export interface CorrectionPick {
  make: string;
  model: string;
  generation?: string | null;
  registryId?: string | null;
  other?: boolean;
  sharePhoto?: boolean;
}
export interface ServerIdentity { make: string; model: string; generation: string | null; registryId: string | null; isOther: boolean }
export type CorrectionResult =
  | { ok: true; identitySource: 'ai' | 'user'; identity: ServerIdentity | null; correctionsLeftForCard: number; correctionsLeftToday: number }
  | { ok: false; code: string; message: string; retry: boolean };

export const NOT_AVAILABLE = 'Not available right now.';
const OFFLINE = 'You’re offline. Your correction will be sent when you’re back online.';

function apiBase(): string {
  return typeof window !== 'undefined' && window.location.hostname === 'apex-spotter.vercel.app' ? '' : 'https://apex-spotter.vercel.app';
}

export async function sendCorrection(cardId: string, action: 'correct' | 'revert', pick?: CorrectionPick): Promise<CorrectionResult> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) return { ok: false, code: 'signed_out', message: 'Sign in to correct a card.', retry: false };
  let r: Response;
  try {
    r = await fetch(`${apiBase()}/api/cards/correct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, cardId, ...pick }),
    });
  } catch {
    return { ok: false, code: 'offline', message: OFFLINE, retry: true };
  }
  let body: any = null;
  try { body = await r.json(); } catch { body = null; }
  if (r.ok && body?.ok) {
    return {
      ok: true,
      identitySource: body.identity_source === 'user' ? 'user' : 'ai',
      identity: body.identity ?? null,
      correctionsLeftForCard: Number(body.correctionsLeftForCard ?? 0),
      correctionsLeftToday: Number(body.correctionsLeftToday ?? 0),
    };
  }
  if (r.status === 404) return { ok: false, code: 'CORRECTIONS_OFF', message: NOT_AVAILABLE, retry: false };
  const code = typeof body?.code === 'string' ? body.code : `http_${r.status}`;
  // a card not yet on the server (saved a moment ago) answers not_owner: worth retrying from the queue
  const retry = r.status >= 500 || r.status === 503 || code === 'not_owner';
  return { ok: false, code, message: typeof body?.error === 'string' ? body.error : 'Could not save the correction. Try again.', retry };
}
