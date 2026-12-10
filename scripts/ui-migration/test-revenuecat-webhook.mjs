// Offline end-to-end test for api/revenuecat-webhook.js (Part C core, DECISIONS D28). No network: the handler's fetch
// is a stand-in that runs the RPC in PGlite with the real 2026-11-22_apex_pro.sql. Sample payloads only; no money.
// Run: node scripts/ui-migration/test-revenuecat-webhook.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import handler, { safeEqual, verifySignature } from '../../api/revenuecat-webhook.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MIGRATION = fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations/2026-11-22_apex_pro.sql'), 'utf8');
// Entitlement id `apex_pro` (2026-12-10): applied on top of the live function, as production will have it.
const RC_ENTITLEMENT_FIX = fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations/2026-12-10_revenuecat_entitlement_id.sql'), 'utf8');
const { PRO_ENTITLEMENT_ID } = await import('../../src/features/pro/proEntitlement.ts');

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const U = '00000000-0000-4000-8000-0000000000aa';
const U_ENT_YES = '00000000-0000-4000-8000-0000000000ab';
const U_ENT_NO = '00000000-0000-4000-8000-0000000000ac';
const AUTH = 'Bearer fixture-webhook-auth-7f3a';
const SIGN = 'fixture-signing-secret-91c2';
const SERVICE = 'fixture-service-role';
const SUPA = 'http://supabase.test';

const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create table public.profiles (id uuid primary key);
create table public.apex_settings (key text primary key, value text not null, updated_at timestamptz not null default now());
create table public.apex_entitlements (user_id uuid primary key references public.profiles (id) on delete cascade,
  is_pro boolean not null default false, pro_expires_at timestamptz, product_id text, store text, environment text,
  updated_at timestamptz not null default now());
insert into public.profiles values ('${U}'), ('${U_ENT_YES}'), ('${U_ENT_NO}');
grant service_role to postgres;`);
await db.exec(MIGRATION);
await db.exec(RC_ENTITLEMENT_FIX);

const rpcCalls = [];
let dbMode = 'ok';
async function fakeFetch(url, init) {
  const u = new URL(url);
  rpcCalls.push({ path: u.pathname, auth: init.headers.Authorization, apikey: init.headers.apikey });
  if (dbMode === 'down') throw new Error('ECONNREFUSED');
  if (dbMode === '500') return new Response(JSON.stringify({ message: 'boom' }), { status: 500 });
  if (u.origin !== SUPA || u.pathname !== '/rest/v1/rpc/apex_apply_revenuecat_event') {
    return new Response(JSON.stringify({ message: 'unexpected' }), { status: 404 });
  }
  const { p_event } = JSON.parse(init.body);
  await db.exec('set role service_role');
  try {
    const r = await db.query('select public.apex_apply_revenuecat_event($1::jsonb) r', [JSON.stringify(p_event)]);
    return new Response(JSON.stringify(r.rows[0].r), { status: 200, headers: { 'content-type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ code: e.code, message: e.message }), { status: 400 });
  } finally {
    await db.exec('reset role');
  }
}

const logs = [];
const quietly = async fn => {
  const saved = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(' '));
  try { return await fn(); } finally { [console.log, console.warn, console.error] = saved; }
};

function event(o = {}) {
  return {
    api_version: '1.0',
    event: {
      id: o.id ?? crypto.randomUUID(), type: o.type ?? 'INITIAL_PURCHASE', app_user_id: o.user ?? U,
      product_id: 'apex_pro_monthly:monthly', entitlement_ids: o.ents ?? [PRO_ENTITLEMENT_ID], period_type: 'NORMAL', environment: o.env ?? 'PRODUCTION',
      purchased_at_ms: Date.now() - 1000, expiration_at_ms: Date.now() + 30 * 86400000, event_timestamp_ms: o.ts ?? Date.now(),
      store: 'PLAY_STORE', transaction_id: 'GPA.9', original_transaction_id: 'GPA.9', price: o.price ?? 4.99, currency: 'GBP',
      subscriber_attributes: { $email: { value: 'fan@example.com' } },
    },
  };
}

function sign(raw, t = Math.floor(Date.now() / 1000), mode = 'withT') {
  const h = crypto.createHmac('sha256', SIGN);
  if (mode === 'withT') h.update(`${t}.`);
  return `t=${t},v1=${h.update(raw).digest('hex')}`;
}

/** body: object (sent as a stream of its JSON), {raw: string}, {parsed: object} (platform already parsed it). */
function call({ body, headers = {}, method = 'POST', as = 'stream' } = {}) {
  return new Promise(resolve => {
    const raw = body?.raw ?? (body === undefined ? '' : JSON.stringify(body));
    let req;
    if (as === 'stream') {
      req = Readable.from([Buffer.from(raw)]);
    } else {
      req = {};
    }
    req.method = method;
    req.headers = { authorization: AUTH, ...headers };
    if (as === 'string') req.body = raw;
    if (as === 'parsed') req.body = body;
    const res = {
      statusCode: 200, h: {},
      setHeader(k, v) { this.h[k.toLowerCase()] = v; },
      status(c) { this.statusCode = c; return this; },
      json(p) { resolve({ status: this.statusCode, body: p, headers: this.h }); return this; },
    };
    Promise.resolve(handler(req, res, fakeFetch)).catch(e => resolve({ status: 'threw', body: String(e) }));
  });
}
const isPro = async (user = U) => (await db.query('select coalesce(bool_or(is_pro and pro_expires_at > now()), false) p from public.apex_entitlements where user_id = $1', [user])).rows[0].p;

const env = (o) => {
  for (const k of ['REVENUECAT_WEBHOOK_AUTH', 'REVENUECAT_WEBHOOK_SIGNING_SECRET', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL']) delete process.env[k];
  Object.assign(process.env, o);
};
const BASE = { REVENUECAT_WEBHOOK_AUTH: AUTH, SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_URL: SUPA };

// ---- helpers ----
check('safeEqual: equal / different / different length / non-string', safeEqual('abc', 'abc') && !safeEqual('abc', 'abd') && !safeEqual('abc', 'abcd') && !safeEqual(undefined, 'x'));

await quietly(async () => {
  // ---- configuration and method ----
  env({});
  let r = await call({ body: event() });
  check('not configured -> 500 (never accepts without a secret)', r.status === 500 && rpcCalls.length === 0);
  env(BASE);
  r = await call({ method: 'GET' });
  check('GET -> 405', r.status === 405);

  // ---- authorization ----
  r = await call({ body: event(), headers: { authorization: 'Bearer wrong' } });
  check('wrong Authorization -> 401, no database call', r.status === 401 && rpcCalls.length === 0);
  r = await call({ body: event(), headers: { authorization: undefined } });
  check('missing Authorization -> 401', r.status === 401);
  r = await call({ body: event(), headers: { authorization: AUTH + 'x' } });
  check('Authorization with extra characters -> 401', r.status === 401);

  // ---- malformed ----
  r = await call({ body: { raw: '{not json' } });
  check('invalid JSON -> 400', r.status === 400);
  r = await call({ body: { hello: 1 } });
  check('no event -> 400', r.status === 400 && rpcCalls.length === 0);
  r = await call({ body: { event: { id: 5, type: 'RENEWAL' } } });
  check('event id not a string -> 400', r.status === 400);
  r = await call({ body: { raw: JSON.stringify({ event: { id: 'big', type: 'TEST', pad: 'x'.repeat(300 * 1024) } }) } });
  check('body over 256 KB -> 413', r.status === 413 && rpcCalls.length === 0);

  // ---- purchase, duplicate delivery ----
  const p = event({ id: 'wh-p1' });
  r = await call({ body: p });
  check('purchase -> 200 stored / applied', r.status === 200 && r.body.status === 'stored' && r.body.outcome === 'applied', JSON.stringify(r.body));
  check('  Pro is on in the database', await isPro());
  check('  the RPC got the service key, only the RPC path', rpcCalls.at(-1).auth === `Bearer ${SERVICE}` && rpcCalls.at(-1).apikey === SERVICE && rpcCalls.every(c => c.path === '/rest/v1/rpc/apex_apply_revenuecat_event'));
  check('  no-store', r.headers['cache-control'] === 'no-store');
  r = await call({ body: p });
  check('the same delivery again -> 200 duplicate (RevenueCat stops retrying)', r.status === 200 && r.body.status === 'duplicate');

  // ---- body forms ----
  r = await call({ body: event({ id: 'wh-str', type: 'TEST' }), as: 'string' });
  check('raw body as a string works', r.status === 200 && r.body.outcome === 'stored_only');
  r = await call({ body: event({ id: 'wh-parsed', type: 'TEST' }), as: 'parsed' });
  check('already-parsed body works without a signing secret', r.status === 200);

  // ---- database errors -> retry ----
  dbMode = 'down';
  r = await call({ body: event({ id: 'wh-down' }) });
  check('database unreachable -> 500 (RevenueCat retries)', r.status === 500);
  dbMode = '500';
  r = await call({ body: event({ id: 'wh-500' }) });
  check('database 500 -> 500', r.status === 500);
  dbMode = 'ok';
  r = await call({ body: { event: { id: 'x'.repeat(200), type: 'RENEWAL' } } });
  check('event the database rejects (22023) -> 400', r.status === 400);

  // ---- refund through the webhook ----
  r = await call({ body: event({ id: 'wh-refund', type: 'CANCELLATION', price: -4.99, ts: Date.now() + 1000 }) });
  check('refund via webhook -> 200 refund, Pro off', r.status === 200 && r.body.outcome === 'refund' && !(await isPro()), JSON.stringify(r.body));

  // ---- signature ----
  env({ ...BASE, REVENUECAT_WEBHOOK_SIGNING_SECRET: SIGN });
  const sb = JSON.stringify(event({ id: 'wh-sig1', type: 'TEST' }));
  r = await call({ body: { raw: sb } });
  check('signing secret set, no signature -> 401', r.status === 401);
  r = await call({ body: { raw: sb }, headers: { 'x-revenuecat-webhook-signature': sign(sb + ' ') } });
  check('signature over another body -> 401', r.status === 401);
  r = await call({ body: { raw: sb }, headers: { 'x-revenuecat-webhook-signature': sign(sb, Math.floor(Date.now() / 1000) - 900) } });
  check('signature older than 5 minutes -> 401', r.status === 401);
  r = await call({ body: { raw: sb }, headers: { 'x-revenuecat-webhook-signature': sign(sb) } });
  check('valid signature over "t.body" -> 200', r.status === 200, JSON.stringify(r.body));
  const sb2 = JSON.stringify(event({ id: 'wh-sig2', type: 'TEST' }));
  r = await call({ body: { raw: sb2 }, headers: { 'x-revenuecat-webhook-signature': sign(sb2, undefined, 'bodyOnly') } });
  check('valid signature over the body alone -> 200', r.status === 200);
  r = await call({ body: { raw: sb2 }, headers: { 'x-revenuecat-webhook-signature': sign(sb2), authorization: 'Bearer wrong' } });
  check('valid signature but wrong Authorization -> 401 (both are required)', r.status === 401);
  r = await call({ body: event({ id: 'wh-sig3', type: 'TEST' }), as: 'parsed', headers: { 'x-revenuecat-webhook-signature': 't=1,v1=00' } });
  check('signing secret set but raw body unavailable -> 500 (retry), never accepted unchecked', r.status === 500);
  check('verifySignature: rejects garbage headers', !verifySignature('', Buffer.from('x'), SIGN) && !verifySignature('v1=ab', Buffer.from('x'), SIGN) && !verifySignature('t=abc,v1=ab', Buffer.from('x'), SIGN));
});

// ---- entitlement id (owner, 2026-12-10): RevenueCat's entitlement is `apex_pro` (PRO_ENTITLEMENT_ID) ----
await quietly(async () => {
  env(BASE);
  check(`shared constant is apex_pro`, PRO_ENTITLEMENT_ID === 'apex_pro');
  let r = await call({ body: event({ id: 'wh-ent-yes', type: 'INITIAL_PURCHASE', user: U_ENT_YES, ents: [PRO_ENTITLEMENT_ID] }) });
  check(`event with entitlement ${PRO_ENTITLEMENT_ID} -> 200 applied, is_pro = true`,
    r.status === 200 && r.body.outcome === 'applied' && await isPro(U_ENT_YES), JSON.stringify(r.body));
  r = await call({ body: event({ id: 'wh-ent-no', type: 'INITIAL_PURCHASE', user: U_ENT_NO, ents: ['pro'] }) });
  check(`event without ${PRO_ENTITLEMENT_ID} (old id 'pro') -> 200 not_pro, is_pro stays false`,
    r.status === 200 && r.body.outcome === 'not_pro' && !(await isPro(U_ENT_NO)), JSON.stringify(r.body));
  r = await call({ body: event({ id: 'wh-ent-other', type: 'INITIAL_PURCHASE', user: U_ENT_NO, ents: ['something_else'] }) });
  check(`event with another entitlement only -> not_pro, is_pro stays false`,
    r.status === 200 && r.body.outcome === 'not_pro' && !(await isPro(U_ENT_NO)), JSON.stringify(r.body));
});

// ---- logs ----
const allLogs = logs.join('\n');
check('logs never contain the secrets, the user id or an email', !allLogs.includes(AUTH) && !allLogs.includes('fixture-webhook-auth') && !allLogs.includes(SIGN) && !allLogs.includes(SERVICE) && !allLogs.includes(U) && !allLogs.includes('example.com'), allLogs.slice(0, 400));
const stored = (await db.query("select raw from public.subscription_events where event_id = 'wh-p1'")).rows[0].raw;
check('stored event has no subscriber_attributes', stored.subscriber_attributes === undefined);

console.log(`\nrevenuecat webhook: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
