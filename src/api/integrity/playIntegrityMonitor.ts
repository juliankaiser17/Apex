/**
 * Play Integrity in monitor mode for /api/analyze (Part 0b, D57). Never blocks, slows or changes a scan.
 *
 * With INTEGRITY_MODE=monitor (default off) and an X-Apex-Integrity token, the token is decoded through Google's
 * decodeIntegrityToken with a service account (PLAY_INTEGRITY_SA_JSON, signed with Node crypto). It is then scored by
 * the existing evaluateIntegrityVerdict, bound to the photo through its request hash. The result is logged and
 * counted per user per day in integrity_events. Everything is capped at INTEGRITY_MAX_MS (1500).
 * The service-account key and the token are never logged.
 */
import crypto from 'crypto';
import { evaluateIntegrityVerdict } from '../verifyIntegrity';

export const PACKAGE_NAME = 'org.juliankaiser.apex';
const SCOPE = 'https://www.googleapis.com/auth/playintegrity';

export interface IntegrityOutcome {
  mode: 'off' | 'monitor';
  tier: string;              // TIER_1_CERTIFIED .. TIER_4_TAMPERED, or UNVERIFIED
  reason: string;            // short code, never the token
  ms: number;
}

interface ServiceAccount { client_email: string; private_key: string; token_uri: string }

export function integrityMode(env: Record<string, string | undefined> = process.env): 'off' | 'monitor' {
  return String(env.INTEGRITY_MODE ?? '').trim().toLowerCase() === 'monitor' ? 'monitor' : 'off';
}

export function serviceAccountFrom(json: string | undefined): ServiceAccount | null {
  if (!json) return null;
  try {
    const o = JSON.parse(json);
    if (typeof o?.client_email !== 'string' || typeof o?.private_key !== 'string') return null;
    return { client_email: o.client_email, private_key: o.private_key, token_uri: typeof o.token_uri === 'string' ? o.token_uri : 'https://oauth2.googleapis.com/token' };
  } catch {
    return null;
  }
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

export function signedAssertion(sa: ServiceAccount, nowSec: number): string {
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: sa.token_uri, iat: nowSec, exp: nowSec + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${claims}`).sign(sa.private_key);
  return `${head}.${claims}.${b64url(sig)}`;
}

let cachedToken: { value: string; expiresAt: number; email: string } | null = null;
export function resetTokenCache() { cachedToken = null; }

async function accessToken(sa: ServiceAccount, fetchImpl: typeof fetch, now: () => number, signal: AbortSignal): Promise<string | null> {
  if (cachedToken && cachedToken.email === sa.client_email && cachedToken.expiresAt - 60_000 > now()) return cachedToken.value;
  const res = await fetchImpl(sa.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedAssertion(sa, Math.floor(now() / 1000)) }).toString(),
    signal,
  });
  if (!res.ok) return null;
  const body: any = await res.json().catch(() => null);
  if (typeof body?.access_token !== 'string') return null;
  cachedToken = { value: body.access_token, expiresAt: now() + 1000 * Math.max(60, Number(body.expires_in) || 3600), email: sa.client_email };
  return cachedToken.value;
}

function reasonCode(v: { tier: string; reason: string }): string {
  if (v.tier !== 'TIER_4_TAMPERED') return 'verified';
  if (/package name/i.test(v.reason)) return 'package_mismatch';
  if (/requestHash/i.test(v.reason)) return 'hash_mismatch';
  if (/not recognized/i.test(v.reason)) return 'app_unrecognized';
  return 'device_failed';
}

export async function monitorIntegrity(o: {
  token: string | null;
  imageSha256: string;
  appBuild: number | null;
  minAppBuild?: number;
  userId: string | null;
  db: any;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): Promise<IntegrityOutcome> {
  const env = o.env ?? process.env;
  const now = o.now ?? Date.now;
  const start = now();
  const mode = integrityMode(env);
  if (mode === 'off') return { mode, tier: 'UNVERIFIED', reason: 'off', ms: 0 };
  const capMs = Math.max(200, Math.min(5000, Number(env.INTEGRITY_MAX_MS) || 1500));
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const work = async (): Promise<{ tier: string; reason: string; app?: string; device?: string }> => {
    if (!o.token) return { tier: 'UNVERIFIED', reason: 'no_token' };
    const sa = serviceAccountFrom(env.PLAY_INTEGRITY_SA_JSON);
    if (!sa) return { tier: 'UNVERIFIED', reason: 'no_credentials' };
    const f = o.fetchImpl ?? fetch;
    const at = await accessToken(sa, f, now, controller.signal);
    if (!at) return { tier: 'UNVERIFIED', reason: 'auth_failed' };
    const res = await f(`https://playintegrity.googleapis.com/v1/${PACKAGE_NAME}:decodeIntegrityToken`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ integrity_token: o.token }),
      signal: controller.signal,
    });
    if (!res.ok) return { tier: 'UNVERIFIED', reason: `decode_http_${res.status}` };
    const body: any = await res.json().catch(() => null);
    const payload = body?.tokenPayloadExternal;
    if (!payload) return { tier: 'UNVERIFIED', reason: 'decode_bad_response' };
    const verdict = evaluateIntegrityVerdict(payload, { photoHash: o.imageSha256 });
    const ts = Number(payload?.requestDetails?.timestampMillis);
    const stale = Number.isFinite(ts) && Math.abs(now() - ts) > 10 * 60_000;
    return {
      tier: verdict.tier,
      reason: stale && verdict.tier !== 'TIER_4_TAMPERED' ? 'stale' : reasonCode(verdict),
      app: String(payload?.appIntegrity?.appRecognitionVerdict ?? '').slice(0, 40),
      device: (Array.isArray(payload?.deviceIntegrity?.deviceRecognitionVerdict) ? payload.deviceIntegrity.deviceRecognitionVerdict : [])
        .map(String).sort().join(',').slice(0, 120),
    };
  };

  let r: { tier: string; reason: string; app?: string; device?: string };
  try {
    r = await Promise.race([
      work().catch(() => ({ tier: 'UNVERIFIED', reason: controller.signal.aborted ? 'timeout' : 'error' })),
      new Promise<{ tier: string; reason: string }>(resolve => {
        timer = setTimeout(() => { controller.abort(); resolve({ tier: 'UNVERIFIED', reason: 'timeout' }); }, capMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }

  // Native builds that should send a token are counted even without one (plugin or Play failures show up);
  // web and old builds are not counted.
  const counted = Boolean(o.token) || (o.appBuild !== null && o.appBuild >= (o.minAppBuild ?? 33));
  if (counted && o.db) {
    try {
      await o.db.rpc('integrity_record_event', {
        p_user_id: o.userId, p_tier: r.tier, p_reason: r.reason, p_app_verdict: r.app ?? '', p_device_verdicts: r.device ?? '',
      });
    } catch { /* monitoring only */ }
  }
  return { mode, tier: r.tier, reason: r.reason, ms: now() - start };
}
