// RevenueCat webhook -> Apex Pro on the server (Part C core, C6; DECISIONS D28). Hand-written, no build step.
//
// Checks that the request is from RevenueCat, then hands the event to apex_apply_revenuecat_event() (service role),
// which stores it once and is the only writer of apex_entitlements (Pro, the 30-scan cap, badges).
// Pro or not is decided there, in one place: an event counts for Pro only if its entitlement_ids include `apex_pro`
// (PRO_ENTITLEMENT_ID, src/features/pro/proEntitlement.ts; migration 2026-12-10_revenuecat_entitlement_id.sql).
// Other events are stored with outcome `not_pro`. This file forwards the event unchanged and never decides it itself.
//
// Env (Vercel, server only; never in the app, never logged):
//   REVENUECAT_WEBHOOK_AUTH            required. The exact Authorization header value set in RevenueCat's webhook settings.
//   REVENUECAT_WEBHOOK_SIGNING_SECRET  optional. When set, the X-RevenueCat-Webhook-Signature header (t=<unix s>,v1=<hex>)
//                                      is required too: HMAC-SHA256 with this secret, over "<t>.<raw body>" (or the raw
//                                      body alone), at most 5 minutes old. Set it only if RevenueCat offers a signing
//                                      secret for the project; check the first test event's answer (APPLY_apex_pro.md).
//   SUPABASE_SERVICE_ROLE_KEY          required (the function is callable by the service role only).
//   SUPABASE_URL or VITE_SUPABASE_URL  the project URL.
// Answers: 200 stored / duplicate (RevenueCat stops retrying), 401 not from RevenueCat, 400 malformed, 405 method,
// 413 too large, 500 not configured or database error (RevenueCat retries later).
import crypto from 'node:crypto';

export const config = { api: { bodyParser: false } };

const MAX_BODY = 256 * 1024;
const MAX_SKEW_S = 300;

function sha(v) {
  return crypto.createHash('sha256').update(String(v)).digest();
}
/** Constant-time compare of two strings of any length. */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ok = crypto.timingSafeEqual(sha(a), sha(b));
  return ok && a.length === b.length;
}

// The stream is read first: on Vercel `req.body` is a getter that parses the body, so touching it first could lose
// the raw bytes. Only when the stream gave nothing (already consumed) does it fall back to `req.body`.
async function readRawBody(req) {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
  if (typeof req[Symbol.asyncIterator] === 'function' && !req.readableEnded) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) {
        const err = new Error('too large');
        err.code = 'TOO_LARGE';
        throw err;
      }
      chunks.push(Buffer.from(chunk));
    }
    if (size > 0) return Buffer.concat(chunks);
  }
  let b;
  try { b = req.body; } catch { b = undefined; }
  if (typeof b === 'string') return Buffer.from(b);
  if (Buffer.isBuffer(b)) return b;
  if (b && typeof b === 'object') return null; // parsed by the platform: raw bytes are gone
  return Buffer.alloc(0);
}

/** Checks a `t=…,v1=…` signature header against the raw body. */
export function verifySignature(header, raw, secret, nowS = Math.floor(Date.now() / 1000)) {
  if (typeof header !== 'string' || !header) return false;
  const parts = Object.create(null);
  for (const piece of header.split(',')) {
    const i = piece.indexOf('=');
    if (i > 0) {
      const k = piece.slice(0, i).trim();
      const v = piece.slice(i + 1).trim();
      if (k === 'v1') (parts.v1 ||= []).push(v);
      else parts[k] = v;
    }
  }
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1) return false;
  if (Math.abs(nowS - t) > MAX_SKEW_S) return false;
  const withT = crypto.createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex');
  const bodyOnly = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  return parts.v1.some(v => safeEqual(v.toLowerCase(), withT) || safeEqual(v.toLowerCase(), bodyOnly));
}

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(status).json(body);
}

export default async function handler(req, res, fetchImpl = globalThis.fetch) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Method not allowed' });
  }
  const expectedAuth = process.env.REVENUECAT_WEBHOOK_AUTH || '';
  const signingSecret = process.env.REVENUECAT_WEBHOOK_SIGNING_SECRET || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  if (!expectedAuth || !serviceKey || !supabaseUrl) {
    console.error('[revenuecat-webhook] not configured (auth secret, service key or project URL missing)');
    return send(res, 500, { error: 'Not configured' });
  }

  // 1. Authorization header (always)
  if (!safeEqual(String(req.headers?.authorization || ''), expectedAuth)) {
    console.warn('[revenuecat-webhook] rejected: authorization mismatch');
    return send(res, 401, { error: 'Unauthorized' });
  }

  // 2. raw body (size-capped), signature when a signing secret is set
  let raw;
  try {
    raw = await readRawBody(req);
  } catch (err) {
    if (err?.code === 'TOO_LARGE') return send(res, 413, { error: 'Too large' });
    return send(res, 400, { error: 'Unreadable body' });
  }
  if (raw && raw.length > MAX_BODY) return send(res, 413, { error: 'Too large' });
  if (signingSecret) {
    if (!raw) {
      console.error('[revenuecat-webhook] raw body unavailable; cannot check the signature');
      return send(res, 500, { error: 'Raw body unavailable' });
    }
    if (!verifySignature(req.headers?.['x-revenuecat-webhook-signature'], raw, signingSecret)) {
      console.warn('[revenuecat-webhook] rejected: signature mismatch or too old');
      return send(res, 401, { error: 'Unauthorized' });
    }
  }

  // 3. the event
  let body;
  try {
    body = raw ? JSON.parse(raw.toString('utf8')) : req.body;
  } catch {
    return send(res, 400, { error: 'Invalid JSON' });
  }
  const event = body && typeof body === 'object' ? body.event : null;
  if (!event || typeof event !== 'object' || Array.isArray(event) || typeof event.id !== 'string' || typeof event.type !== 'string') {
    return send(res, 400, { error: 'Missing event' });
  }

  // 4. store + apply, atomically, in the database
  let r;
  try {
    r = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/apex_apply_revenuecat_event`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ p_event: event }),
    });
  } catch {
    console.error('[revenuecat-webhook] database unreachable');
    return send(res, 500, { error: 'Database unavailable' });
  }
  let out = null;
  try { out = await r.json(); } catch { out = null; }
  if (!r.ok) {
    if (out && out.code === '22023') return send(res, 400, { error: 'Invalid event' });
    console.error(`[revenuecat-webhook] database error ${r.status} for a ${String(event.type).slice(0, 40)} event`);
    return send(res, 500, { error: 'Database error' });
  }
  const status = out && typeof out.status === 'string' ? out.status : 'stored';
  const outcome = out && typeof out.outcome === 'string' ? out.outcome : null;
  console.log(`[revenuecat-webhook] ${String(event.type).slice(0, 40)}: ${status}${outcome ? ` / ${outcome}` : ''}`);
  return send(res, 200, { ok: true, status, outcome });
}
