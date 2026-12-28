// Account deletion (SECURITY_AUDIT L1; DECISIONS D30). The bundle Vercel runs is the hand-written copy
// api/account/delete.js (scripts/build_api.mjs is on the never-run list): keep both the same.
// Answers 200 only when the user's files, data and sign-in account are really gone; otherwise 500 and nothing is claimed.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://nxrtnexhyieiszgglhbn.supabase.co';
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54cnRuZXhoeWllaXN6Z2dsaGJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTExNTQsImV4cCI6MjEwMTQ4NzE1NH0.DJDskHmSI8BOTi9icFi8SP7EotGYhjgXQHIXcFJr-Ek';

const BUCKET = 'social-media';
// "Wrong car?" opt-in photos (DECISIONS D48). Optional: before the corrections migration the bucket does not exist.
const CORRECTION_BUCKET = 'correction-photos';
const isMissingBucket = (e: any) => /bucket not found|not_found|does not exist/i.test(String(e?.message || e?.error || '')) || e?.statusCode === '404' || e?.statusCode === 404;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 1000;
const MAX_FILES = 20000;
const ALLOWED_ORIGINS = new Set([
  'https://apex-spotter.vercel.app',
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'http://localhost:5173',
  'http://localhost:4173',
]);
const FAILED = 'Could not delete your account. Try again or contact support.';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Storage = { from(bucket: string): { list(dir: string, o: any): Promise<any>; remove(paths: string[]): Promise<any> } };
type Deps = { userClient: any; adminClient: any | null };

function setCors(req: VercelRequest, res: VercelResponse) {
  const origin = typeof req.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin && ALLOWED_ORIGINS.has(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  else if (!origin) res.setHeader('Access-Control-Allow-Origin', 'https://apex-spotter.vercel.app');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}

/** Every file path under `<uid>/` in the bucket (folders walked; Supabase lists one level at a time). */
export async function listUserFiles(storage: Storage, uid: string, bucket: string = BUCKET, optional = false): Promise<string[]> {
  if (!UUID_RE.test(uid)) throw new Error('refusing to list outside a user folder');
  const files: string[] = [];
  const stack = [uid];
  while (stack.length) {
    const dir = stack.pop() as string;
    for (let offset = 0; ; offset += PAGE) {
      const r = await storage.from(bucket).list(dir, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
      if (r.error && optional && isMissingBucket(r.error)) return [];
      if (r.error) throw new Error('list failed');
      const items: any[] = r.data || [];
      for (const it of items) {
        if (!it || typeof it.name !== 'string' || !it.name || it.name.includes('/')) continue;
        const p = `${dir}/${it.name}`;
        if (it.id == null && !it.metadata) stack.push(p);
        else files.push(p);
      }
      if (files.length > MAX_FILES) throw new Error('too many files');
      if (items.length < PAGE) break;
    }
  }
  return files;
}

export async function deleteUserFiles(storage: Storage, uid: string, bucket: string = BUCKET, optional = false): Promise<number> {
  const files = await listUserFiles(storage, uid, bucket, optional);
  for (let i = 0; i < files.length; i += 100) {
    const batch = files.slice(i, i + 100);
    if (!batch.every(p => p.startsWith(`${uid}/`))) throw new Error('path outside the user folder');
    const r = await storage.from(bucket).remove(batch);
    if (r.error) throw new Error('remove failed');
  }
  const left = await listUserFiles(storage, uid, bucket, optional);
  if (left.length) throw new Error('files left');
  return files.length;
}

function defaultDeps(token: string): Deps {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    userClient: createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    }),
    adminClient: serviceKey ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } }) : null,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse, makeDeps?: (token: string) => Deps) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed: Must be POST.' });

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header.' });
  }
  const token = authHeader.slice(7).trim();
  const deps = (makeDeps || defaultDeps)(token);
  if (!deps.adminClient) {
    console.error('[account/delete] not configured: service role key missing');
    return res.status(503).json({ error: FAILED, code: 'NOT_CONFIGURED' });
  }

  const u = await deps.userClient.auth.getUser().catch(() => ({ data: null, error: true }));
  const uid: string | undefined = u?.data?.user?.id;
  if (u.error || !uid || !UUID_RE.test(uid)) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }

  // 1. the user's files (public URLs stop working); first, so a failure leaves an account the user can delete again
  try {
    await deleteUserFiles(deps.adminClient.storage, uid);
    await deleteUserFiles(deps.adminClient.storage, uid, CORRECTION_BUCKET, true);
  } catch (e: any) {
    console.error('[account/delete] files step failed:', e?.message);
    return res.status(500).json({ error: FAILED, code: 'FILES_FAILED' });
  }

  // 2. the data and the sign-in account, through the database function, with the user's own session
  // supabase-js's rpc() returns a query builder that has .then() but no .catch(), so a .catch() here threw a
  // TypeError before the request was ever sent, and every deletion failed with a 500. Await it inside try instead.
  let rpc: any;
  try {
    rpc = await deps.userClient.rpc('delete_user_account');
  } catch {
    rpc = { error: true };
  }
  if (rpc?.error) {
    console.error('[account/delete] data step failed');
    return res.status(500).json({ error: FAILED, code: 'DATA_FAILED' });
  }

  // 3. verify: no profile, no sign-in account (delete the sign-in account here if the function left it)
  try {
    const prof = await deps.adminClient.from('profiles').select('id').eq('id', uid).maybeSingle();
    if (prof.error || prof.data) throw new Error('profile still there');
    const au = await deps.adminClient.auth.admin.getUserById(uid);
    if (au?.data?.user) {
      const del = await deps.adminClient.auth.admin.deleteUser(uid);
      if (del?.error) throw new Error('sign-in account still there');
    } else if (au?.error?.status && au.error.status !== 404) {
      throw new Error('sign-in account check failed');
    }
  } catch (e: any) {
    console.error('[account/delete] verify step failed:', e?.message);
    return res.status(500).json({ error: FAILED, code: 'VERIFY_FAILED' });
  }

  return res.status(200).json({ success: true, message: 'Your account and its data have been deleted.' });
}
