// Offline SQL test for 2026-12-14_revenuecat_tester_sandbox.sql (D58): Google Play test (SANDBOX) purchases grant Pro
// only for accounts in apex_settings.revenuecat_sandbox_tester_ids. PGlite (WebAssembly Postgres, dev only), the same
// small stub as test-revenuecat-entitlement-sql.mjs, then the REAL saved migrations in order:
// 2026-11-22_apex_pro.sql -> 2026-12-10_revenuecat_entitlement_id.sql -> 2026-12-06_entitlement_status.sql (whose body
// equals the live one: md5 c3a4a2e9, read 2026-12-14) -> this migration. No network.
// Run: node scripts/ui-migration/test-revenuecat-tester-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const UP = read('2026-12-14_revenuecat_tester_sandbox.sql');
const DOWN = read('2026-12-14_revenuecat_tester_sandbox_rollback.sql');
const constIn = (sql, name) => sql.match(new RegExp(`${name}\\s+constant text := '([0-9a-f]{32})'`))?.[1];
const C_BEFORE = constIn(UP, 'c_before');
const C_AFTER = constIn(UP, 'c_after');

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const err = async fn => { try { await fn(); return null; } catch (e) { return e.message || String(e); } };

const TESTER = '4d8ec738-31cb-4c38-84ed-471cf2f1d933'; // the seeded tester (same id as in the migration)
const OTHER = '00000000-0000-4000-8000-0000000000b2';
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
insert into public.profiles values ('${TESTER}'), ('${OTHER}');
insert into public.apex_settings (key, value) values ('revenuecat_sandbox_grants_pro', 'false');
grant service_role to postgres;`);
for (const f of ['2026-11-22_apex_pro.sql', '2026-12-10_revenuecat_entitlement_id.sql', '2026-12-06_entitlement_status.sql']) {
  const e = await err(() => db.exec(read(f)));
  check(`base: ${f} applies`, !e, e);
}

const fn = async () => (await db.query(`select md5(replace(prosrc, E'\\r', '')) m, prosecdef, proconfig, proowner::regrole::text owner,
  has_function_privilege('authenticated', oid, 'execute') auth_exec, has_function_privilege('service_role', oid, 'execute') svc_exec
  from pg_proc where oid = to_regprocedure('public.apex_apply_revenuecat_event(jsonb)')`)).rows[0];
let seq = 0;
const apply = async (user, env, type = 'INITIAL_PURCHASE') => {
  await db.exec('set role service_role');
  try {
    const now = Date.now() + (++seq) * 1000;
    const r = await db.query('select public.apex_apply_revenuecat_event($1::jsonb) r', [JSON.stringify({
      id: `ev-${seq}`, type, app_user_id: user, original_app_user_id: user, environment: env,
      store: 'PLAY_STORE', product_id: 'apex_pro_monthly:monthly', entitlement_ids: ['apex_pro'], period_type: 'NORMAL',
      event_timestamp_ms: now, purchased_at_ms: now, expiration_at_ms: now + 5 * 60000 })]);
    return r.rows[0].r;
  } finally { await db.exec('reset role'); }
};
const isPro = async u => (await db.query('select coalesce(bool_or(is_pro and pro_expires_at > now()), false) p from public.apex_entitlements where user_id = $1', [u])).rows[0].p;
const resetPro = () => db.exec('delete from public.apex_entitlements');
const setTesters = v => db.query(`update public.apex_settings set value = $1 where key = 'revenuecat_sandbox_tester_ids'`, [v]);

const before = await fn();
check('before: live-equal body (md5 c_before)', before.m === C_BEFORE, before.m);
let r = await apply(TESTER, 'SANDBOX');
check('before the fix: tester sandbox purchase -> ignored_sandbox (today\'s behaviour)', r.outcome === 'ignored_sandbox' && !(await isPro(TESTER)), JSON.stringify(r));

let x = await err(() => db.exec(UP));
check('migration applies', !x, x);
const after = await fn();
check('after: md5 c_after (only the one line changed)', after.m === C_AFTER, after.m);
check('after: SECURITY DEFINER, search_path, owner and grants unchanged',
  after.prosecdef === before.prosecdef && JSON.stringify(after.proconfig) === JSON.stringify(before.proconfig)
  && after.owner === before.owner && after.auth_exec === before.auth_exec && after.svc_exec === before.svc_exec,
  JSON.stringify({ before, after }));
const helperGrants = (await db.query(`select has_function_privilege('authenticated', 'public.apex_is_sandbox_tester(uuid)', 'execute') a,
  has_function_privilege('anon', 'public.apex_is_sandbox_tester(uuid)', 'execute') n`)).rows[0];
check('helper not callable by anon / authenticated', !helperGrants.a && !helperGrants.n, JSON.stringify(helperGrants));

await resetPro();
r = await apply(TESTER, 'SANDBOX');
check('tester: sandbox purchase -> applied, Pro on', r.outcome === 'applied' && await isPro(TESTER), JSON.stringify(r));
r = await apply(TESTER, 'SANDBOX', 'EXPIRATION');
check('tester: sandbox expiration -> applied, Pro off', r.outcome === 'applied' && !(await isPro(TESTER)), JSON.stringify(r));
r = await apply(OTHER, 'SANDBOX');
check('non-tester: sandbox purchase -> ignored_sandbox, no Pro', r.outcome === 'ignored_sandbox' && !(await isPro(OTHER)), JSON.stringify(r));
r = await apply(OTHER, 'PRODUCTION');
check('non-tester: real purchase -> applied, Pro on (unchanged)', r.outcome === 'applied' && await isPro(OTHER), JSON.stringify(r));
const sandboxReferral = (await db.query(`select count(*)::int n from public.subscription_events where is_sandbox and creator_id is not null`)).rows[0].n;
check('sandbox events never name a creator (referrals untouched)', sandboxReferral === 0);

await resetPro();
await setTesters(` not-a-uuid , ,${TESTER.toUpperCase()} ,`);
r = await apply(TESTER, 'SANDBOX');
check('messy list (spaces, junk, upper case): tester still recognised', r.outcome === 'applied' && await isPro(TESTER), JSON.stringify(r));
await setTesters('garbage');
r = await apply(TESTER, 'SANDBOX');
check('list without valid ids: no error, ignored_sandbox', r.outcome === 'ignored_sandbox', JSON.stringify(r));
await setTesters('');
r = await apply(TESTER, 'SANDBOX');
check('empty list (before launch): ignored_sandbox', r.outcome === 'ignored_sandbox', JSON.stringify(r));

x = await err(() => db.exec(UP));
check('re-apply: "already applied", no error, body unchanged', !x && (await fn()).m === C_AFTER, x);
x = await err(() => db.exec(DOWN));
check('rollback applies, back to the live body, helper and setting gone', !x && (await fn()).m === C_BEFORE
  && !(await db.query(`select to_regprocedure('public.apex_is_sandbox_tester(uuid)') p`)).rows[0].p
  && (await db.query(`select count(*)::int n from apex_settings where key = 'revenuecat_sandbox_tester_ids'`)).rows[0].n === 0, x);
x = await err(() => db.exec(UP));
check('apply again after rollback', !x && (await fn()).m === C_AFTER, x);

await db.exec(`create or replace function public.apex_apply_revenuecat_event(p_event jsonb) returns jsonb language plpgsql
  security definer set search_path = public, pg_temp as $$ begin return '{}'::jsonb; end $$`);
const odd = (await fn()).m;
x = await err(() => db.exec(UP));
await db.exec('rollback').catch(() => {});
check('unknown live body -> stops with "nothing changed", body untouched', !!x && /nothing changed/.test(x) && (await fn()).m === odd, x || 'it ran');

console.log(`\nrevenuecat tester sandbox SQL: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
