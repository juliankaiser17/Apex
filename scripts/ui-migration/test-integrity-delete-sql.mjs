// Offline SQL test for 2026-12-27_integrity_delete_with_account.sql (PGlite). No network.
// Run: node scripts/ui-migration/test-integrity-delete-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/ui-migration/db/migrations');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
const BASE = read('2026-12-14_integrity_events.sql');
const MIGRATION = read('2026-12-27_integrity_delete_with_account.sql');
const ROLLBACK = read('2026-12-27_integrity_delete_with_account_rollback.sql');

let failed = 0, passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
};
const ZERO = '00000000-0000-0000-0000-000000000000';
const id = n => `00000000-0000-4000-8000-00000000000${n}`;
const [A, B, C, GONE] = ['a', 'b', 'c', 'd'].map(id);

const db = new PGlite();
const attempt = async sql => { try { await db.exec(sql); return null; } catch (e) { await db.exec('rollback').catch(() => {}); return String(e.message || e); } };
const rows = async uid => (await db.query('select count(*)::int n from public.integrity_events where user_id = $1', [uid])).rows[0].n;
const record = (uid, reason = 'verified') => db.query(`select public.integrity_record_event($1, 'TIER_1_CERTIFIED', $2, 'ok', 'ok')`, [uid, reason]);

// The same shape as live: profiles.id -> auth.users without a cascade; deletion runs as a SECURITY DEFINER function.
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
grant usage on schema public to anon, authenticated, service_role;
create table public.profiles (id uuid primary key references auth.users (id));
alter table public.profiles enable row level security;
insert into auth.users values ('${A}'), ('${B}'), ('${C}');
insert into public.profiles values ('${A}'), ('${B}'), ('${C}');
create function public.fixture_delete_account(p uuid) returns void language plpgsql security definer set search_path = public as $$
begin delete from public.profiles where id = p; delete from auth.users where id = p; end $$;
grant execute on function public.fixture_delete_account(uuid) to authenticated;
`);

const early = await attempt(MIGRATION);
check('stops with a clear message when integrity_events is missing', /nothing changed/.test(early || ''), early);

await db.exec(BASE);
for (const u of [A, B, C, GONE, null]) { await record(u); await record(u, 'no_token'); }
await db.exec(`select public.fixture_delete_account('${C}')`);
check('before: records outlive the account (the problem)', await rows(C) === 2, `rows ${await rows(C)}`);

const first = await attempt(MIGRATION);
check('applies', first === null, first);
check('clears records of accounts already gone', await rows(C) === 0 && await rows(GONE) === 0);
check('keeps live accounts and guests', await rows(A) === 2 && await rows(B) === 2 && await rows(ZERO) === 2);
const again = await attempt(MIGRATION);
check('safe to run twice', again === null, again);

const asUser = await attempt(`set role authenticated; select public.fixture_delete_account('${A}');`);
await db.exec('reset role');
check('deleting an account works from a user session', asUser === null, asUser);
check('its records are gone', await rows(A) === 0);
check('other accounts and guests untouched', await rows(B) === 2 && await rows(ZERO) === 2);

const direct = await attempt(`set role authenticated; select public.apex_delete_integrity_events();`);
await db.exec('reset role');
check('app users cannot call the function', /permission denied/.test(direct || ''), direct);
const table = await attempt(`set role authenticated; delete from public.integrity_events;`);
await db.exec('reset role');
check('app users still cannot touch the table', /permission denied/.test(table || ''), table);
await record(B);
check('new scans are still recorded', await rows(B) === 2 && (await db.query('select sum(n)::int n from public.integrity_events where user_id = $1', [B])).rows[0].n === 3);

const back = await attempt(ROLLBACK);
await db.exec(`select public.fixture_delete_account('${B}')`);
check('rollback: applies, and deletion works as before', back === null && await rows(B) === 2, back);

console.log(`${passed} passed, ${failed} failed`);
await db.close();
process.exitCode = failed ? 1 : 0;
