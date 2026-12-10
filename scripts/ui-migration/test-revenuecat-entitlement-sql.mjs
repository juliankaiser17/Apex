// Offline SQL test for 2026-12-10_revenuecat_entitlement_id.sql: RevenueCat's entitlement is `apex_pro`, not `pro`.
// PGlite (WebAssembly Postgres, dev only), the same small stub as test-revenuecat-webhook.mjs, and the REAL
// 2026-11-22_apex_pro.sql (its function body equals the live one: md5 49bd0fb0, read 2026-12-10). No network.
// Also checks that every SQL copy of the entitlement check uses the app's one constant (PRO_ENTITLEMENT_ID).
// Run: node scripts/ui-migration/test-revenuecat-entitlement-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const { PRO_ENTITLEMENT_ID } = await import('../../src/features/pro/proEntitlement.ts');

const APEX_PRO = read('2026-11-22_apex_pro.sql');
const FIX = read('2026-12-10_revenuecat_entitlement_id.sql');
const FIX_DOWN = read('2026-12-10_revenuecat_entitlement_id_rollback.sql');

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const err = async fn => { try { await fn(); return null; } catch (e) { return e.message || String(e); } };
const md5 = s => crypto.createHash('md5').update(s).digest('hex');
/** The body of apex_apply_revenuecat_event in a migration file, line endings normalised (what prosrc holds). */
function bodyIn(sql) {
  const s = sql.replace(/\r/g, '');
  const i = s.search(/create or replace function public\.apex_apply_revenuecat_event/i);
  if (i < 0) return null;
  const rest = s.slice(i);
  const m = rest.match(/\bas\s+(\$[a-z_]*\$)/i);
  const a = rest.indexOf(m[1], m.index) + m[1].length;
  return rest.slice(a, rest.indexOf(m[1], a));
}
const constIn = (sql, name) => sql.match(new RegExp(`${name}\\s+constant text := '([0-9a-f]{32})'`))?.[1];
const C_BEFORE = constIn(FIX, 'c_before');
const C_AFTER = constIn(FIX, 'c_after');

// ---------- the one id, everywhere ----------
check('PRO_ENTITLEMENT_ID is apex_pro', PRO_ENTITLEMENT_ID === 'apex_pro');
check(`fix migration replaces the check with '${PRO_ENTITLEMENT_ID}'`, FIX.includes(`$q$v_ents ? '${PRO_ENTITLEMENT_ID}'$q$`));
for (const f of ['2026-12-06_entitlement_status.sql', '2026-12-06_entitlement_status_rollback.sql']) {
  const b = bodyIn(read(f));
  const ids = [...b.matchAll(/v_ents \? '([^']+)'/g)].map(m => m[1]);
  check(`${f}: entitlement check is exactly ['${PRO_ENTITLEMENT_ID}']`, ids.length === 1 && ids[0] === PRO_ENTITLEMENT_ID, JSON.stringify(ids));
}
check('saved copy (2026-11-22_apex_pro.sql) has md5 c_before (= live 2026-12-10)', md5(bodyIn(APEX_PRO)) === C_BEFORE, md5(bodyIn(APEX_PRO)));
check('c_after = the saved copy with only the id changed',
  md5(bodyIn(APEX_PRO).replace(`v_ents ? 'pro'`, `v_ents ? '${PRO_ENTITLEMENT_ID}'`)) === C_AFTER);
check('entitlement_status rollback restores exactly the fixed body (md5 c_after)', md5(bodyIn(read('2026-12-06_entitlement_status_rollback.sql'))) === C_AFTER);

// ---------- database ----------
const U_YES = '00000000-0000-4000-8000-0000000000a1';
const U_NO = '00000000-0000-4000-8000-0000000000a2';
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
insert into public.profiles values ('${U_YES}'), ('${U_NO}');
grant service_role to postgres;`);
await db.exec(APEX_PRO);

const fn = async () => (await db.query(`select md5(replace(prosrc, E'\\r', '')) m, prosecdef, proconfig, proowner::regrole::text owner,
  has_function_privilege('authenticated', oid, 'execute') auth_exec, has_function_privilege('service_role', oid, 'execute') svc_exec
  from pg_proc where oid = to_regprocedure('public.apex_apply_revenuecat_event(jsonb)')`)).rows[0];
let seq = 0;
const apply = async (user, ents) => {
  await db.exec('set role service_role');
  try {
    const r = await db.query('select public.apex_apply_revenuecat_event($1::jsonb) r', [JSON.stringify({
      id: `ev-${++seq}`, type: 'INITIAL_PURCHASE', app_user_id: user, original_app_user_id: user, environment: 'PRODUCTION',
      store: 'PLAY_STORE', product_id: 'apex_pro_annual:annual', entitlement_ids: ents, period_type: 'TRIAL',
      event_timestamp_ms: Date.now() + seq, purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + 7 * 86400000 })]);
    return r.rows[0].r;
  } finally { await db.exec('reset role'); }
};
const isPro = async u => (await db.query('select coalesce(bool_or(is_pro and pro_expires_at > now()), false) p from public.apex_entitlements where user_id = $1', [u])).rows[0].p;

const before = await fn();
check('before: function is the saved copy (md5 c_before)', before.m === C_BEFORE, before.m);
let r = await apply(U_YES, [PRO_ENTITLEMENT_ID]);
check(`before the fix (the live bug): '${PRO_ENTITLEMENT_ID}' event -> not_pro, no Pro`, r.outcome === 'not_pro' && !(await isPro(U_YES)), JSON.stringify(r));

let x = await err(() => db.exec(FIX));
check('fix applies', !x, x);
const after = await fn();
check('after: md5 c_after', after.m === C_AFTER, after.m);
check('after: SECURITY DEFINER, search_path, owner and grants unchanged',
  after.prosecdef === before.prosecdef && JSON.stringify(after.proconfig) === JSON.stringify(before.proconfig) && after.owner === before.owner
  && after.auth_exec === before.auth_exec && after.svc_exec === before.svc_exec && after.auth_exec === false,
  JSON.stringify({ before, after }));

r = await apply(U_YES, [PRO_ENTITLEMENT_ID]);
check(`event with entitlement ${PRO_ENTITLEMENT_ID} -> applied, is_pro = true`, r.outcome === 'applied' && await isPro(U_YES), JSON.stringify(r));
r = await apply(U_NO, ['pro']);
check(`event with only the old id 'pro' -> not_pro, is_pro false`, r.outcome === 'not_pro' && !(await isPro(U_NO)), JSON.stringify(r));
r = await apply(U_NO, ['other', PRO_ENTITLEMENT_ID]);
check(`event with several entitlements incl. ${PRO_ENTITLEMENT_ID} -> applied`, r.outcome === 'applied' && await isPro(U_NO), JSON.stringify(r));

x = await err(() => db.exec(FIX));
check('re-apply: "already applied", no error, body unchanged', !x && (await fn()).m === C_AFTER, x);

x = await err(() => db.exec(FIX_DOWN));
check('rollback applies, back to the saved copy', !x && (await fn()).m === C_BEFORE, x);
x = await err(() => db.exec(FIX));
check('apply again after rollback', !x && (await fn()).m === C_AFTER, x);

// guard: a live body that is not the saved copy -> stop, nothing changed
await db.exec(`create or replace function public.apex_apply_revenuecat_event(p_event jsonb) returns jsonb language plpgsql
  security definer set search_path = public, pg_temp as $$ begin return '{}'::jsonb; end $$`);
const odd = (await fn()).m;
x = await err(() => db.exec(FIX));
await db.exec('rollback').catch(() => {});
check('unknown live body -> stops with "nothing changed", body untouched', !!x && /nothing changed/.test(x) && (await fn()).m === odd, x || 'it ran');

console.log(`\nrevenuecat entitlement SQL: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
