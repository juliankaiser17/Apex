/**
 * Part 0b (D57): offline test of Play Integrity monitor mode (src/api/integrity/playIntegrityMonitor.ts) and the
 * integrity_events migration (PGlite). Google is a stub; the service-account key is generated for the test.
 * Run: node node_modules/tsx/dist/cli.mjs --import ./scripts/ui-migration/no-network.mjs scripts/ui-migration/test-integrity-monitor.ts
 */
for (const k of Object.keys(process.env)) if (/^(INTEGRITY_|PLAY_INTEGRITY_|SUPABASE_|GOOGLE_)/i.test(k)) delete process.env[k];

import crypto from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { monitorIntegrity, signedAssertion, serviceAccountFrom, resetTokenCache, integrityMode } from '../../src/api/integrity/playIntegrityMonitor';
import { computeServerRequestHash } from '../../src/api/verifyIntegrity';
import { computeRequestHash } from '../../src/services/playIntegrityService';

let failed = 0, passed = 0;
const check = (ok: boolean, name: string, detail = '') => {
  if (ok) { passed++; console.log(`  PASS ${name}`); } else { failed++; console.log(`  FAIL ${name} ${detail}`); }
};
const logged: string[] = [];
for (const fn of ['log', 'warn', 'error'] as const) {
  const orig = console[fn].bind(console);
  (console as any)[fn] = (...a: any[]) => { logged.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); orig(...a); };
}

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = { client_email: 'monitor@apex-test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), token_uri: 'https://oauth2.googleapis.com/token' };
const SA_JSON = JSON.stringify(SA);
const SHA = 'cd'.repeat(32);
const TOKEN = 'integrity-token-' + 'z'.repeat(40);
const env = { INTEGRITY_MODE: 'monitor', PLAY_INTEGRITY_SA_JSON: SA_JSON };
const USER = '00000000-0000-4000-8000-0000000000aa';

const payload = (over: any = {}) => ({
  requestDetails: { requestPackageName: 'org.juliankaiser.apex', requestHash: computeServerRequestHash({ photoHash: SHA }), timestampMillis: String(Date.now()) },
  appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' },
  deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
  ...over,
});
function google(decoded: any, opts: { tokenStatus?: number; decodeStatus?: number; hang?: boolean } = {}) {
  const seen: { url: string; init: any }[] = [];
  const f = (async (url: any, init: any) => {
    seen.push({ url: String(url), init });
    if (opts.hang) return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 'ya29.test', expires_in: 3600 }), { status: opts.tokenStatus ?? 200 });
    return new Response(JSON.stringify({ tokenPayloadExternal: decoded }), { status: opts.decodeStatus ?? 200 });
  }) as typeof fetch;
  return { f, seen };
}
const fakeDb = () => { const calls: any[] = []; return { calls, rpc: async (fn: string, args: any) => { calls.push({ fn, args }); return { data: null, error: null }; } }; };

console.log('request hash');
check(await computeRequestHash({ photoHash: SHA }) === computeServerRequestHash({ photoHash: SHA }), 'client and server compute the same request hash for a photo');

console.log('service account');
check(integrityMode({}) === 'off' && integrityMode({ INTEGRITY_MODE: 'Monitor' }) === 'monitor' && integrityMode({ INTEGRITY_MODE: 'enforce' }) === 'off', 'mode: off unless "monitor" (no enforce mode)');
check(serviceAccountFrom('nope') === null && serviceAccountFrom('{}') === null && serviceAccountFrom(SA_JSON)?.client_email === SA.client_email, 'service-account JSON parsing');
{
  const jwt = signedAssertion(serviceAccountFrom(SA_JSON)!, 1_800_000_000);
  const [h, c, s] = jwt.split('.');
  const ok = crypto.createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
  const claims = JSON.parse(Buffer.from(c, 'base64').toString());
  check(ok && claims.iss === SA.client_email && claims.scope === 'https://www.googleapis.com/auth/playintegrity' && claims.exp - claims.iat === 3600,
    'JWT assertion is RS256-signed with the right claims');
}

console.log('monitor');
{
  const db = fakeDb(); const g = google(payload());
  const r = await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db, env: {}, fetchImpl: g.f });
  check(r.mode === 'off' && g.seen.length === 0 && db.calls.length === 0, 'off by default: no Google call, no database write');
}
resetTokenCache();
{
  const db = fakeDb(); const g = google(payload());
  const r = await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db, env, fetchImpl: g.f });
  check(r.tier === 'TIER_1_CERTIFIED' && r.reason === 'verified', 'certified device + matching photo → TIER_1, verified', JSON.stringify(r));
  check(g.seen[1]?.url === 'https://playintegrity.googleapis.com/v1/org.juliankaiser.apex:decodeIntegrityToken'
    && JSON.parse(g.seen[1].init.body).integrity_token === TOKEN && g.seen[1].init.headers.Authorization === 'Bearer ya29.test', 'decodes through Google with the service account');
  const ev = db.calls[0]?.args;
  check(db.calls[0]?.fn === 'integrity_record_event' && ev.p_user_id === USER && ev.p_tier === 'TIER_1_CERTIFIED' && ev.p_device_verdicts === 'MEETS_DEVICE_INTEGRITY', 'counted per user');
  const g2 = google(payload());
  await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db, env, fetchImpl: g2.f });
  check(g2.seen.length === 1 && !g2.seen[0].url.includes('oauth2'), 'Google access token is reused (one sign-in per hour)');
}
const tamper: [string, any, string, string][] = [
  ['another photo (replayed token)', payload({ requestDetails: { ...payload().requestDetails, requestHash: computeServerRequestHash({ photoHash: 'ef'.repeat(32) }) } }), 'TIER_4_TAMPERED', 'hash_mismatch'],
  ['another app', payload({ requestDetails: { ...payload().requestDetails, requestPackageName: 'com.evil.apex' } }), 'TIER_4_TAMPERED', 'package_mismatch'],
  ['sideloaded / modified app', payload({ appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION' } }), 'TIER_4_TAMPERED', 'app_unrecognized'],
  ['emulator', payload({ deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_VIRTUAL_INTEGRITY'] } }), 'TIER_3_VIRTUAL', 'verified'],
  ['no device verdict', payload({ deviceIntegrity: {} }), 'TIER_4_TAMPERED', 'device_failed'],
  ['old token', payload({ requestDetails: { ...payload().requestDetails, timestampMillis: String(Date.now() - 3600_000) } }), 'TIER_1_CERTIFIED', 'stale'],
];
for (const [label, p, tier, reason] of tamper) {
  const r = await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db: fakeDb(), env, fetchImpl: google(p).f });
  check(r.tier === tier && r.reason === reason, `${label} → ${tier} / ${reason}`, JSON.stringify(r));
}
{
  const db = fakeDb();
  const r = await monitorIntegrity({ token: null, imageSha256: SHA, appBuild: 33, userId: USER, db, env, fetchImpl: google(payload()).f });
  check(r.reason === 'no_token' && db.calls.length === 1, 'build 33 without a token: counted as no_token');
  const db2 = fakeDb();
  const r2 = await monitorIntegrity({ token: null, imageSha256: SHA, appBuild: null, userId: null, db: db2, env, fetchImpl: google(payload()).f });
  check(r2.reason === 'no_token' && db2.calls.length === 0, 'web / old builds without a token: not counted');
}
{
  const r = await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db: fakeDb(), env: { INTEGRITY_MODE: 'monitor' } });
  check(r.reason === 'no_credentials', 'no service account → unverified:no_credentials (no Google call)');
}
resetTokenCache();
{
  const r = await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db: fakeDb(), env, fetchImpl: google(payload(), { tokenStatus: 400 }).f });
  check(r.reason === 'auth_failed', 'service account refused → auth_failed');
  const r2 = await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db: fakeDb(), env, fetchImpl: google(payload(), { decodeStatus: 400 }).f });
  check(r2.reason === 'decode_http_400', 'bad token → decode_http_400');
}
resetTokenCache();
{
  const t0 = Date.now();
  const r = await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db: fakeDb(), env: { ...env, INTEGRITY_MAX_MS: '300' }, fetchImpl: google(payload(), { hang: true }).f });
  check(r.reason === 'timeout' && Date.now() - t0 < 1000, 'Google hangs → timeout at the cap', `${Date.now() - t0} ms`);
}
{
  const r = await monitorIntegrity({ token: TOKEN, imageSha256: SHA, appBuild: 33, userId: USER, db: { rpc: () => { throw new Error('x'); } }, env,
    fetchImpl: (async () => { throw new Error('network down'); }) as typeof fetch });
  check(r.tier === 'UNVERIFIED' && r.reason === 'error', 'network and database errors never throw');
}
check(!logged.some(l => l.includes(TOKEN) || l.includes('PRIVATE KEY') || l.includes('ya29')), 'token, key and access token never logged');

console.log('integrity_events migration (PGlite)');
{
  const dir = 'docs/ui-migration/db/migrations/';
  const fwd = fs.readFileSync(dir + '2026-12-14_integrity_events.sql', 'utf8');
  const back = fs.readFileSync(dir + '2026-12-14_integrity_events_rollback.sql', 'utf8');
  const db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  const tryExec = async (sql: string, role?: string) => {
    try { if (role) await db.exec(`set role ${role}`); await db.exec(sql); return null; }
    catch (e: any) { await db.exec('rollback').catch(() => {}); return e.message as string; }
    finally { await db.exec('reset role').catch(() => {}); }
  };
  check(await tryExec(fwd) === null && await tryExec(fwd) === null, 'applies, and applies twice');
  const call = `select public.integrity_record_event('${USER}', 'TIER_1_CERTIFIED', 'verified', 'PLAY_RECOGNIZED', 'MEETS_DEVICE_INTEGRITY')`;
  await tryExec(call, 'service_role'); await tryExec(call, 'service_role');
  await tryExec(`select public.integrity_record_event(null, 'UNVERIFIED', 'no_token', '', '')`, 'service_role');
  const rows = (await db.query<any>(`select user_id::text, tier, n from public.integrity_events order by n desc`)).rows;
  check(rows.length === 2 && rows[0].n === 2 && rows[1].user_id === '00000000-0000-0000-0000-000000000000', 'counts per user/day/outcome; guests on the zero uuid', JSON.stringify(rows));
  await db.exec(`insert into public.integrity_events (day, tier, reason, n) values (current_date - 91, 'X', 'y', 1)`);
  await tryExec(call, 'service_role');
  check((await db.query<any>(`select count(*)::int n from public.integrity_events where day < current_date - 90`)).rows[0].n === 0, 'rows older than 90 days purged');
  for (const role of ['anon', 'authenticated']) {
    check(String(await tryExec(`select * from public.integrity_events`, role)).includes('permission denied'), `${role}: cannot read`);
    check(String(await tryExec(call, role)).includes('permission denied'), `${role}: cannot write`);
  }
  check(await tryExec(back) === null && (await db.query<any>(`select count(*)::int n from pg_class where relname = 'integrity_events'`)).rows[0].n === 0, 'rollback removes it');
  check(await tryExec(fwd) === null, 'applies again after the rollback');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
