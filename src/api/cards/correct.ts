// /api/cards/correct — "Wrong car?" (DECISIONS D48). The bundle Vercel runs is the hand-written copy
// api/cards/correct.js (scripts/build_api.mjs is on the never-run list): keep both the same.
//
// POST { action: 'correct' | 'revert', cardId, make?, model?, generation?, registryId?, other?, sharePhoto? }
// - Off unless CARD_CORRECTIONS=on (404, code CORRECTIONS_OFF: the app shows "Not available right now").
// - The caller's Supabase session proves who they are; the database function apex_card_correction (service role
//   only) does the rest: ownership, 3 corrections per card, 30 actions per user per UTC day, the word list. It never
//   touches rewards (garage rarity / XP, profiles, economy_ledger).
// - A photo is shared only when the user ticked the box AND apex_is_adult() says yes (false for everyone until the
//   age work); then the card photo is copied to the private bucket correction-photos/<user id>/ and only its path is
//   stored. Photos older than 12 months are removed here (a few per call), then their rows go on the next purge.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://nxrtnexhyieiszgglhbn.supabase.co';
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54cnRuZXhoeWllaXN6Z2dsaGJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTExNTQsImV4cCI6MjEwMTQ4NzE1NH0.DJDskHmSI8BOTi9icFi8SP7EotGYhjgXQHIXcFJr-Ek';

export const PHOTO_BUCKET = 'correction-photos';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_ORIGINS = new Set(['https://apex-spotter.vercel.app', 'capacitor://localhost', 'https://localhost', 'http://localhost', 'http://localhost:5173', 'http://localhost:4173']);

/* eslint-disable @typescript-eslint/no-explicit-any */
export const ERRORS: Record<string, [number, string]> = {
  not_owner: [403, 'This is not your card.'],
  card_limit: [429, 'This card has already been corrected 3 times.'],
  daily_limit: [429, 'You have reached today\'s limit of 30 corrections. Try again tomorrow.'],
  profanity: [422, 'That name is not allowed. Try another.'],
  invalid_name: [422, 'Pick a make and model, or type a name of up to 40 characters.'],
  nothing_to_revert: [409, 'This card already shows the AI\'s answer.'],
  invalid_action: [400, 'Unknown action.'],
};

// Supabase query builders are thenables without .catch(): await them inside try instead.
async function safe<T>(p: PromiseLike<T>, fallback: T): Promise<T> {
  try { return await p; } catch { return fallback; }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max + 1) : '');

function setCors(req: VercelRequest, res: VercelResponse) {
  const origin = typeof req.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin && ALLOWED_ORIGINS.has(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  else if (!origin) res.setHeader('Access-Control-Allow-Origin', 'https://apex-spotter.vercel.app');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}

function dataUrlBytes(url: unknown): { bytes: Uint8Array; type: string } | null {
  if (typeof url !== 'string') return null;
  const m = url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return null;
  return { bytes: Uint8Array.from(Buffer.from(m[2], 'base64')), type: m[1] };
}

/** Removes up to `limit` correction photos older than 12 months; returns how many. Never throws. */
export async function removeExpiredPhotos(admin: any, limit = 20): Promise<number> {
  try {
    const { data, error } = await admin.rpc('apex_expired_correction_photos', { p_limit: limit });
    if (error || !Array.isArray(data)) return 0;
    const paths = data.map((r: any) => (typeof r === 'string' ? r : r?.apex_expired_correction_photos)).filter((p: any) => typeof p === 'string');
    let n = 0;
    for (const p of paths) {
      const rm = await admin.storage.from(PHOTO_BUCKET).remove([p]);
      if (rm?.error) continue;
      const cl = await admin.rpc('apex_clear_correction_photo', { p_path: p });
      if (!cl?.error) n++;
    }
    return n;
  } catch {
    return 0;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse, fetchImpl: typeof fetch = fetch) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed: Must be POST.' });
  if (process.env.CARD_CORRECTIONS !== 'on') {
    return res.status(404).json({ error: 'Not available right now.', code: 'CORRECTIONS_OFF' });
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return res.status(503).json({ error: 'Not available right now.', code: 'NOT_CONFIGURED' });

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return res.status(401).json({ error: 'Sign in to correct a card.' });
  const token = authHeader.slice(7).trim();

  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const action = body.action === 'revert' ? 'revert' : body.action === 'correct' ? 'correct' : null;
  const cardId = typeof body.cardId === 'string' ? body.cardId : '';
  if (!action) return res.status(400).json({ error: ERRORS.invalid_action[1], code: 'invalid_action' });
  if (!UUID_RE.test(cardId)) return res.status(400).json({ error: 'Unknown card.', code: 'invalid_card' });
  const isOther = body.other === true;
  const make = str(body.make, isOther ? 40 : 60);
  const model = isOther ? '' : str(body.model, 60);
  const generation = isOther ? '' : str(body.generation, 60);
  const registryId = isOther ? '' : str(body.registryId, 80);

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` }, fetch: fetchImpl },
  });
  const u: any = await safe(userClient.auth.getUser(token) as PromiseLike<any>, { data: null, error: true });
  const uid: string | undefined = u?.data?.user?.id;
  if (u?.error || !uid || !UUID_RE.test(uid)) return res.status(401).json({ error: 'Your session expired. Sign in again.' });
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false }, global: { fetch: fetchImpl } });

  // Optional photo: only for an adult who ticked the box, and only the card's own photo
  let photoPath: string | null = null;
  if (action === 'correct' && body.sharePhoto === true) {
    const adult: any = await safe(admin.rpc('apex_is_adult', { p_user_id: uid }) as PromiseLike<any>, { data: false });
    if (adult?.data === true) {
      const card = await admin.from('garage').select('image_url, user_id').eq('id', cardId).maybeSingle();
      const img = card?.data?.user_id === uid ? dataUrlBytes(card.data.image_url) : null;
      if (img) {
        const p = `${uid}/${cardId}-${Date.now()}.${img.type === 'image/png' ? 'png' : img.type === 'image/webp' ? 'webp' : 'jpg'}`;
        const up = await admin.storage.from(PHOTO_BUCKET).upload(p, img.bytes, { contentType: img.type, upsert: false });
        if (!up?.error) photoPath = p;
      }
    }
  }

  const rpc: any = await safe(admin.rpc('apex_card_correction', {
    p_user_id: uid, p_card_id: cardId, p_action: action,
    p_make: action === 'correct' ? make : null, p_model: action === 'correct' ? model : null,
    p_generation: action === 'correct' && generation ? generation : null,
    p_registry_id: action === 'correct' && registryId ? registryId : null,
    p_is_other: action === 'correct' ? isOther : false, p_photo_path: photoPath,
  }) as PromiseLike<any>, { data: null, error: { message: 'request failed' } });

  // A photo that was uploaded but not kept (refused correction, or not stored) is removed again
  const stored = rpc?.data && (rpc.data as any).photo_stored === true;
  if (photoPath && !stored) await safe(admin.storage.from(PHOTO_BUCKET).remove([photoPath]) as PromiseLike<any>, null);

  if (rpc?.error) {
    const code = String(rpc.error.message || '').match(/apex:([a-z_]+)/)?.[1] || '';
    const known = ERRORS[code];
    if (known) return res.status(known[0]).json({ error: known[1], code });
    console.error('[api/cards/correct] correction failed:', (rpc.error as any).code || 'unknown');
    return res.status(500).json({ error: 'Could not save the correction. Try again.', code: 'server_error' });
  }
  await removeExpiredPhotos(admin);
  const d = (rpc?.data || {}) as any;
  return res.status(200).json({
    ok: true,
    identity_source: d.identity_source === 'user' ? 'user' : 'ai',
    identity: d.identity ? {
      make: d.identity.make, model: d.identity.model || '', generation: d.identity.generation ?? null,
      registryId: d.identity.registry_id ?? null, isOther: d.identity.is_other === true,
    } : null,
    photoShared: stored === true,
    correctionsLeftForCard: Number(d.corrections_left_for_card ?? 0),
    correctionsLeftToday: Number(d.corrections_left_today ?? 0),
  });
}
