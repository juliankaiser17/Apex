// Offline SQL test for 2026-11-22_apex_pro.sql (Part C core, DECISIONS D28). PGlite (WebAssembly Postgres, dev only),
// a small Supabase-like stub (roles, auth.uid(), RLS) and the apex_entitlements / apex_settings / apex_pro_active parts
// of 2026-11-21_cost_guards.sql, copied as they are there. No network.
// Run: node scripts/ui-migration/test-apex-pro-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db', rel), 'utf8');
const MIGRATION = read('migrations/2026-11-22_apex_pro.sql');
const ROLLBACK = read('migrations/2026-11-22_apex_pro_rollback.sql');

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const D = '00000000-0000-4000-8000-00000000000d';
const E = '00000000-0000-4000-8000-00000000000e';
const NOPROFILE = '00000000-0000-4000-8000-0000000000ff';

const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create table public.profiles (id uuid primary key, username text);
alter table public.profiles enable row level security;
create policy p_sel on public.profiles for select using (true);
-- from 2026-11-21_cost_guards.sql
create table if not exists public.apex_settings (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table public.apex_settings enable row level security;
revoke all on public.apex_settings from anon, authenticated;
create table if not exists public.apex_entitlements (
  user_id uuid primary key references public.profiles (id) on delete cascade, is_pro boolean not null default false,
  pro_expires_at timestamptz, product_id text, store text, environment text, updated_at timestamptz not null default now());
alter table public.apex_entitlements enable row level security;
revoke all on public.apex_entitlements from anon, authenticated;
grant select on public.apex_entitlements to authenticated;
create policy "apex_own_entitlement_read" on public.apex_entitlements for select to authenticated using (auth.uid() = user_id);
create or replace function public.apex_pro_active(p_user_ids uuid[]) returns setof uuid language sql stable security definer
  set search_path = public, pg_temp as $$
  select e.user_id from public.apex_entitlements e where e.user_id = any (p_user_ids[1:500]) and e.is_pro and e.pro_expires_at > now() $$;
grant execute on function public.apex_pro_active(uuid[]) to anon, authenticated;
insert into public.profiles (id, username) values ('${A}','a'),('${B}','b'),('${C}','c'),('${D}','d'),('${E}','e');
grant service_role to postgres;
`;

const db = new PGlite();
await db.exec(STUB);
await db.exec(MIGRATION);

const now = Date.now();
const H = 3600 * 1000;
const DAY = 24 * H;
let seq = 0;
const ev = (o) => ({
  id: o.id ?? `evt-${++seq}`,
  type: o.type,
  app_user_id: o.user ?? A,
  original_app_user_id: o.user ?? A,
  product_id: o.product ?? 'apex_pro_monthly',
  entitlement_ids: o.ents ?? ['pro'],
  period_type: o.period ?? 'NORMAL',
  purchased_at_ms: o.purchased ?? now - H,
  expiration_at_ms: o.expires === null ? null : (o.expires ?? now + 30 * DAY),
  event_timestamp_ms: o.ts ?? now,
  environment: o.env ?? 'PRODUCTION',
  store: 'PLAY_STORE',
  transaction_id: o.tx ?? 'GPA.1',
  original_transaction_id: o.otx ?? 'GPA.1',
  price: o.price ?? 4.99,
  price_in_purchased_currency: o.localPrice ?? 3.99,
  currency: 'GBP',
  country_code: 'GB',
  cancel_reason: o.cancel ?? null,
  subscriber_attributes: { $email: { value: 'someone@example.com' } },
  ...(o.extra || {}),
});

async function asService(sql, params = []) {
  await db.exec('set role service_role');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
const apply = async (o) => (await asService('select public.apex_apply_revenuecat_event($1::jsonb) r', [JSON.stringify(ev(o))])).rows[0].r;
const ent = async (u) => (await db.query('select is_pro, pro_expires_at, product_id, environment, last_event_id from public.apex_entitlements where user_id = $1', [u])).rows[0];
const active = async (u) => (await db.query('select count(*)::int n from public.apex_pro_active($1::uuid[])', [[u]])).rows[0].n === 1;
const evrow = async (id) => (await db.query('select * from public.subscription_events where event_id = $1', [id])).rows[0];

// ---- purchase, duplicate ----
let r = await apply({ id: 'p1', type: 'INITIAL_PURCHASE', ts: now - 10 * H });
check('INITIAL_PURCHASE applied', r.outcome === 'applied', JSON.stringify(r));
check('Pro on with the expiry, apex_pro_active says Pro', (await ent(A))?.is_pro === true && await active(A));
r = await apply({ id: 'p1', type: 'INITIAL_PURCHASE', ts: now - 10 * H });
check('same event id again -> duplicate, one row', r.status === 'duplicate' && (await db.query("select count(*)::int n from public.subscription_events where event_id='p1'")).rows[0].n === 1);
const p1 = await evrow('p1');
check('raw stored without subscriber_attributes (no email)', p1.raw.subscriber_attributes === undefined && !JSON.stringify(p1.raw).includes('example.com'));
check('raw holds no account id (user_id is the only link, set null on deletion)', !JSON.stringify(p1.raw).includes(A) && p1.raw.app_user_id === undefined && p1.raw.original_app_user_id === undefined);
check('price_usd and local price stored', Number(p1.price_usd) === 4.99 && Number(p1.price_in_purchased_currency) === 3.99 && p1.currency === 'GBP');

// ---- renewal, cancel (auto-renew off), uncancel ----
const exp2 = now + 60 * DAY;
r = await apply({ id: 'r1', type: 'RENEWAL', ts: now - 9 * H, expires: exp2, tx: 'GPA.1..1' });
check('RENEWAL extends the expiry', r.outcome === 'applied' && new Date((await ent(A)).pro_expires_at).getTime() === exp2);
r = await apply({ id: 'c1', type: 'CANCELLATION', ts: now - 8 * H, expires: exp2, cancel: 'UNSUBSCRIBE', price: 4.99 });
check('CANCELLATION (auto-renew off) keeps Pro until it ends', r.outcome === 'applied' && (await ent(A)).is_pro && await active(A));
check('  not marked as a refund', (await evrow('c1')).is_refund === false);
r = await apply({ id: 'u1', type: 'UNCANCELLATION', ts: now - 7 * H, expires: exp2 });
check('UNCANCELLATION applied', r.outcome === 'applied' && await active(A));

// ---- out of order ----
r = await apply({ id: 'x-old', type: 'EXPIRATION', ts: now - 9.5 * H, expires: now - 9.5 * H });
check('an older EXPIRATION arriving late is stale; Pro stays', r.outcome === 'stale' && await active(A), JSON.stringify(r));
check('  the stale event is still stored', (await evrow('x-old'))?.outcome === 'stale');

// ---- billing issue ----
r = await apply({ id: 'b1', type: 'BILLING_ISSUE', ts: now - 6 * H, expires: now + 3 * DAY });
check('BILLING_ISSUE: Pro until the grace end', r.outcome === 'applied' && Math.abs(new Date((await ent(A)).pro_expires_at).getTime() - (now + 3 * DAY)) < 1000);

// ---- refund (CANCELLATION with negative price) ----
r = await apply({ id: 'rf1', type: 'CANCELLATION', ts: now - 5 * H, price: -4.99, cancel: 'CUSTOMER_SUPPORT', tx: 'GPA.1..1' });
check('refund: Pro ends at once', r.outcome === 'refund' && (await ent(A)).is_pro === false && !(await active(A)), JSON.stringify(r));
check('  is_refund set, same transaction as the renewal kept (not deduped)', (await evrow('rf1')).is_refund === true && (await evrow('r1')) !== undefined);

// ---- expiration ----
await apply({ id: 'p2', type: 'INITIAL_PURCHASE', user: B, ts: now - 4 * H, otx: 'GPA.2', tx: 'GPA.2' });
r = await apply({ id: 'x2', type: 'EXPIRATION', user: B, ts: now - 3 * H, expires: now - 3 * H, otx: 'GPA.2' });
check('EXPIRATION: Pro off', r.outcome === 'applied' && !(await active(B)));
r = await apply({ id: 'p2-late', type: 'INITIAL_PURCHASE', user: B, ts: now - 4.5 * H, otx: 'GPA.2' });
check('a late older purchase after the expiration does not turn Pro back on', r.outcome === 'stale' && !(await active(B)));

// ---- no expiration, not pro, unknown type, unmapped users ----
r = await apply({ id: 'ne', type: 'INITIAL_PURCHASE', user: C, expires: null });
check('purchase without expiration is not granted', r.outcome === 'no_expiration' && !(await active(C)));
r = await apply({ id: 'np', type: 'INITIAL_PURCHASE', user: C, ents: ['coins'] });
check('event for another entitlement -> not_pro', r.outcome === 'not_pro' && !(await active(C)));
r = await apply({ id: 'tst', type: 'TEST', user: C });
check('unknown type (TEST) -> stored only', r.outcome === 'stored_only');
r = await apply({ id: 'pc', type: 'PRODUCT_CHANGE', user: C });
check('PRODUCT_CHANGE -> stored only (the new product\'s own event decides)', r.outcome === 'stored_only' && !(await active(C)));
r = await apply({ id: 'anon', type: 'INITIAL_PURCHASE', user: '$RCAnonymousID:abc123' });
check('anonymous RevenueCat id -> unmapped, no entitlement row', r.outcome === 'unmapped_user' && (await evrow('anon')).user_id === null);
r = await apply({ id: 'ghost', type: 'INITIAL_PURCHASE', user: NOPROFILE });
check('uuid without a profile -> unmapped, no row', r.outcome === 'unmapped_user' && (await ent(NOPROFILE)) === undefined);

// ---- sandbox ----
r = await apply({ id: 'sb1', type: 'INITIAL_PURCHASE', user: D, env: 'SANDBOX' });
check('SANDBOX ignored by default', r.outcome === 'ignored_sandbox' && !(await active(D)) && (await evrow('sb1')).is_sandbox === true);
await db.query("update public.apex_settings set value = 'true' where key = 'revenuecat_sandbox_grants_pro'");
r = await apply({ id: 'sb2', type: 'INITIAL_PURCHASE', user: D, env: 'SANDBOX' });
check('SANDBOX grants Pro only with the owner\'s test setting', r.outcome === 'applied' && await active(D) && (await ent(D)).environment === 'SANDBOX');
await db.query("update public.apex_settings set value = 'false' where key = 'revenuecat_sandbox_grants_pro'");

// ---- transfer ----
await apply({ id: 'pe', type: 'INITIAL_PURCHASE', user: E, ts: now - 2 * H, expires: now + 20 * DAY, otx: 'GPA.E' });
r = await apply({ id: 'tr1', type: 'TRANSFER', user: C, ts: now - H, extra: { transferred_from: [E], transferred_to: [C] } });
check('TRANSFER moves Pro to the new account', r.outcome === 'transferred' && await active(C), JSON.stringify(r));
check('  and clears it on the old account', !(await active(E)) && (await ent(E)).is_pro === false);
check('  with the old expiry and product', Math.abs(new Date((await ent(C)).pro_expires_at).getTime() - (now + 20 * DAY)) < 1000 && (await ent(C)).product_id === 'apex_pro_monthly');
r = await apply({ id: 'tr2', type: 'TRANSFER', user: '$RCAnonymousID:zz', ts: now - H / 2, extra: { transferred_from: [E], transferred_to: ['$RCAnonymousID:zz'] } });
check('TRANSFER to an anonymous id -> no target, nothing granted', r.outcome === 'transfer_no_target');

// ---- referral lock ----
await db.query(`insert into public.creators (id, code, handle) values ('00000000-0000-4000-8000-00000000c001', 'speedhk', '@speedhk')`);
const CR = '00000000-0000-4000-8000-00000000c001';
// D: attributed before the first real purchase (D's only purchases so far are sandbox)
await db.query(`insert into public.referrals (user_id, creator_id, source, attributed_at) values ($1, $2, 'creator_code', now() - interval '2 days')`, [D, CR]);
r = await apply({ id: 'dp', type: 'INITIAL_PURCHASE', user: D, purchased: now - H, ts: now - H });
let ref = (await db.query('select locked_at, eligible from public.referrals where user_id = $1', [D])).rows[0];
check('referral attributed before the first real purchase: locked, eligible', ref.locked_at !== null && ref.eligible === true);
check('  sandbox purchases did not count as the first purchase', (await evrow('dp')).creator_id === CR);
r = await apply({ id: 'dr', type: 'RENEWAL', user: D, purchased: now, ts: now, expires: now + 40 * DAY });
check('  each paid renewal snapshots the creator', (await evrow('dr')).creator_id === CR);
await apply({ id: 'drf', type: 'CANCELLATION', user: D, ts: now + 1000, price: -4.99 });
check('  the refund row names the creator (for claw-back)', (await evrow('drf')).creator_id === CR);
// A: already bought before the code was attached (code entered between purchase and webhook, or later)
await db.query(`insert into public.referrals (user_id, creator_id, source, attributed_at) values ($1, $2, 'creator_code', now())`, [A, CR]);
r = await apply({ id: 'ar', type: 'RENEWAL', user: A, purchased: now + 2000, ts: now + 2000, expires: now + 90 * DAY });
ref = (await db.query('select locked_at, eligible from public.referrals where user_id = $1', [A])).rows[0];
check('referral attributed after the first purchase: locked, not eligible, no creator', ref.locked_at !== null && ref.eligible === false && (await evrow('ar')).creator_id === null);
// B: code attached between the purchase and its late webhook
await db.query(`insert into public.referrals (user_id, creator_id, source, attributed_at) values ($1, $2, 'creator_code', now() - interval '30 minutes')`, [C, CR]);
r = await apply({ id: 'cp', type: 'INITIAL_PURCHASE', user: C, purchased: now - H, ts: now + 3000, otx: 'GPA.C' });
ref = (await db.query('select eligible from public.referrals where user_id = $1', [C])).rows[0];
check('code attached after buying but before the webhook arrived does not count', ref.eligible === false && (await evrow('cp')).creator_id === null);

// ---- validation ----
let err = null;
try { await asService('select public.apex_apply_revenuecat_event($1::jsonb)', [JSON.stringify({ type: 'RENEWAL' })]); } catch (e) { err = e; }
check('event without id is rejected (22023)', err?.code === '22023', String(err?.message));
err = null;
try { await asService('select public.apex_apply_revenuecat_event($1::jsonb)', [JSON.stringify({ id: 'x'.repeat(200), type: 'RENEWAL' })]); } catch (e) { err = e; }
check('over-long event id is rejected', err?.code === '22023');

// ---- grants / RLS ----
async function asUser(u, sql, params = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: u, role: 'authenticated' })}', false)`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role; select set_config('request.jwt.claims', '', false)"); }
}
async function denied(fn) { try { await fn(); return false; } catch { return true; } }
check('a signed-in user cannot call the webhook function', await denied(() => asUser(A, 'select public.apex_apply_revenuecat_event($1::jsonb)', [JSON.stringify(ev({ id: 'hack', type: 'INITIAL_PURCHASE' }))])));
await db.exec('set role anon');
const anonDenied = await denied(() => db.query('select public.apex_apply_revenuecat_event($1::jsonb)', [JSON.stringify(ev({ id: 'hack2', type: 'INITIAL_PURCHASE' }))]));
await db.exec('reset role');
check('anon cannot call the webhook function', anonDenied);
check('a user cannot read subscription_events', await denied(() => asUser(A, 'select * from public.subscription_events')));
check('a user cannot read creators', await denied(() => asUser(A, 'select * from public.creators')));
check('a user cannot write referrals', await denied(() => asUser(B, `insert into public.referrals (user_id, source) values ('${B}', 'creator_code')`)));
const own = await asUser(D, 'select user_id from public.referrals');
check('a user reads only their own referral', own.rows.length === 1 && own.rows[0].user_id === D);
check('a user cannot change their own entitlement', await denied(() => asUser(A, `update public.apex_entitlements set is_pro = true where user_id = '${A}'`)));

// ---- account deletion ----
await db.query('delete from public.profiles where id = $1', [D]);
const dEv = (await db.query("select count(*)::int n, count(user_id)::int u from public.subscription_events where event_id in ('dp','dr','drf')")).rows[0];
check('deleting an account keeps the ledger anonymised (user_id null), drops referral and entitlement',
  dEv.n === 3 && dEv.u === 0 && (await db.query('select 1 from public.referrals where user_id = $1', [D])).rows.length === 0 && (await ent(D)) === undefined);

// ---- re-apply and rollback ----
let reapplyOk = true;
try { await db.exec(MIGRATION); } catch (e) { reapplyOk = false; console.log(e.message); }
check('migration can run twice (idempotent)', reapplyOk);
await db.exec(ROLLBACK);
const left = (await db.query("select count(*)::int n from information_schema.tables where table_schema='public' and table_name in ('creators','referrals','subscription_events')")).rows[0].n;
const cols = (await db.query("select count(*)::int n from information_schema.columns where table_name='apex_entitlements' and column_name in ('last_event_at','last_event_id','original_transaction_id')")).rows[0].n;
check('rollback removes exactly what the migration added', left === 0 && cols === 0 && (await db.query("select 1 from public.apex_settings where key='revenuecat_sandbox_grants_pro'")).rows.length === 0);
check('rollback keeps apex_entitlements and apex_pro_active', (await db.query("select count(*)::int n from public.apex_entitlements")).rows[0].n > 0);
await db.exec(MIGRATION);
check('migration applies again after the rollback', true);

console.log(`\napex-pro SQL: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
