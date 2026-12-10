// Offline SQL test for 2026-12-10_app_config.sql: get_app_config() returns only the minimum versionCode and the
// scan_tiers_live switch, to anon and authenticated, while apex_settings stays closed. PGlite (WebAssembly Postgres,
// dev only) with a small stub; no network. Also checks the app's parser reads the function's real answer.
// Run: node scripts/ui-migration/test-app-config-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const { parseConfig, resolveConfig, needsUpdate } = await import('../../src/features/update/appConfig.ts');
const { visiblePerks } = await import('../../src/features/pro/proPerks.ts');

const UP = read('2026-12-10_app_config.sql');
const DOWN = read('2026-12-10_app_config_rollback.sql');

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const err = async fn => { try { await fn(); return null; } catch (e) { return e.message || String(e); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) }; };

const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin;
grant usage on schema public to anon, authenticated;
-- cost_guards (live): the table exists, closed to clients, with its own key
create table public.apex_settings (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table public.apex_settings enable row level security;
revoke all on public.apex_settings from anon, authenticated;
insert into public.apex_settings (key, value) values ('client_ip_source', 'none');
`);
const cfgAs = async role => {
  await db.exec(`set role ${role}`);
  try { return (await db.query('select public.get_app_config() as c')).rows[0].c; } finally { await db.exec('reset role'); }
};

check('before: get_app_config() does not exist', (await err(() => db.query('select public.get_app_config()'))) !== null);

await db.exec(UP);
check('applies', true);
const c1 = await cfgAs('anon');
check('anon: seeded config = {32, false}', JSON.stringify(c1) === JSON.stringify({ scan_tiers_live: false, min_supported_version_code: 32 }), JSON.stringify(c1));
check('authenticated can call it', (await cfgAs('authenticated')).min_supported_version_code === 32);
check('only the two keys are returned (no client_ip_source)', Object.keys(c1).sort().join() === 'min_supported_version_code,scan_tiers_live', Object.keys(c1).join());
await db.exec('set role anon');
check('apex_settings stays closed to anon', (await err(() => db.query('select * from public.apex_settings'))) !== null);
await db.exec('reset role');
await db.exec('set role authenticated');
check('apex_settings stays closed to authenticated (no update either)',
  (await err(() => db.query(`update public.apex_settings set value = 'true' where key = 'scan_tiers_live'`))) !== null);
await db.exec('reset role');

const fn = (await db.query(`select prosecdef, proconfig, provolatile from pg_proc where proname = 'get_app_config'`)).rows[0];
check('security definer, search_path empty, stable', fn.prosecdef && String(fn.proconfig).includes('search_path=""') && fn.provolatile === 's', JSON.stringify(fn));
const pub = (await db.query(`select has_function_privilege('public', 'public.get_app_config()', 'execute') as p`)).rows[0].p;
check('PUBLIC has no execute (only anon / authenticated)', pub === false);

// The app sees the seeded answer: build 32 is not blocked, no scan perk.
const r1 = resolveConfig(parseConfig(c1), mem());
check('app: build 32 not blocked by the seed', !needsUpdate(32, r1));
check('app: seed → no perk listed (scan_tiers_live false)', visiblePerks(r1.config).length === 0);

// Release day: scan_tiers + scan_tiers_live in one step; later the owner raises the minimum.
await db.exec(`update public.apex_settings set value = 'true', updated_at = now() where key = 'scan_tiers_live'`);
await db.exec(`update public.apex_settings set value = '33', updated_at = now() where key = 'min_supported_version_code'`);
const c2 = await cfgAs('anon');
const r2 = resolveConfig(parseConfig(c2), mem());
check('after flip: scan_tiers_live true → scan perk listed', c2.scan_tiers_live === true && visiblePerks(r2.config).map(p => p.id).join() === 'scans');
check('after raise to 33: build 32 blocked, 33 not', needsUpdate(32, r2) && !needsUpdate(33, r2));

// Bad values never break the call
await db.exec(`update public.apex_settings set value = 'abc' where key = 'min_supported_version_code'`);
await db.exec(`update public.apex_settings set value = 'yes' where key = 'scan_tiers_live'`);
const c3 = await cfgAs('anon');
check('non-numeric minimum → null (never blocks)', c3.min_supported_version_code === null && !needsUpdate(1, resolveConfig(parseConfig(c3), mem())));
check('scan_tiers_live other than "true" → false', c3.scan_tiers_live === false);
await db.exec(`delete from public.apex_settings where key in ('min_supported_version_code', 'scan_tiers_live')`);
const c4 = await cfgAs('anon');
check('keys missing → {null, false}', c4.min_supported_version_code === null && c4.scan_tiers_live === false, JSON.stringify(c4));

// Re-run keeps values the owner changed
await db.exec(`insert into public.apex_settings (key, value) values ('min_supported_version_code', '40'), ('scan_tiers_live', 'true')`);
await db.exec(UP);
const c5 = await cfgAs('anon');
check('re-run keeps the owner\'s values (40, true)', c5.min_supported_version_code === 40 && c5.scan_tiers_live === true, JSON.stringify(c5));

// Rollback
await db.exec(DOWN);
check('rollback: function gone', (await err(() => db.query('select public.get_app_config()'))) !== null);
const keys = (await db.query('select key from public.apex_settings order by key')).rows.map(r => r.key);
check('rollback: only its two keys removed (client_ip_source kept)', keys.join() === 'client_ip_source', keys.join());
check('rollback: offline-style app answer → nothing blocked, no perk', (() => {
  const r = resolveConfig(null, mem());
  return !needsUpdate(1, r) && visiblePerks(r.config).length === 0;
})());
await db.exec(UP);
check('re-apply after rollback → seeds again {32, false}', JSON.stringify(await cfgAs('anon')) === JSON.stringify({ scan_tiers_live: false, min_supported_version_code: 32 }));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
