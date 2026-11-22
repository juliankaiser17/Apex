// Offline SQL test for 2026-11-22_profile_columns.sql (SECURITY_AUDIT L6; DECISIONS D30). PGlite with the live
// profiles columns (as in test-cost-guards-sql.mjs), its RLS policies and the app's write shapes. No network.
// Run: node scripts/ui-migration/test-profile-columns-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create table public.profiles (
  id uuid primary key, username text, display_name text, avatar_url text, level integer default 1, xp integer default 0,
  coins integer default 50, streak_days integer default 0, last_scan_at timestamptz, total_spots integer default 0,
  rarest_find text, created_at timestamptz default now(), daily_scans_count integer default 0,
  daily_scans_reset_at timestamptz, last_login_at timestamptz, city text, country text,
  latitude double precision default 0, longitude double precision default 0, allow_hunts boolean default true,
  default_privacy_level text, updated_at timestamptz, location_sharing text default 'approx');
alter table public.profiles enable row level security;
create policy p_sel on public.profiles for select using (true);
create policy p_ins on public.profiles for insert with check (auth.uid() = id);
create policy p_upd on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
insert into public.profiles (id, username, coins, last_scan_at, last_login_at, city) values
  ('${A}', 'alice', 120, now() - interval '1 hour', now() - interval '5 minutes', 'London'),
  ('${B}', 'bob', 75, now() - interval '2 days', now(), 'Hong Kong');
create view public.leaderboard_public as select id, username, level, xp from public.profiles; -- an invoker view on public columns
grant select on public.leaderboard_public to anon, authenticated;`);
let orderGuard = false;
try { await db.exec(read('2026-11-22_profile_columns.sql')); } catch (e) { orderGuard = /get_my_profile/.test(e.message); await db.exec('rollback'); }
await db.exec(read('2026-11-22_get_my_profile.sql'));
await db.exec(read('2026-11-22_profile_columns.sql'));

async function as(role, sub, sql, params = []) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claims', '${sub ? JSON.stringify({ sub, role }) : ''}', false)`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role; select set_config('request.jwt.claims', '', false)"); }
}
async function denied(fn) { try { await fn(); return false; } catch (e) { return e.code === '42501'; } }

check('step 2 refuses to run before step 1 (get_my_profile)', orderGuard);
const PUBLIC = 'id, username, display_name, avatar_url, level, xp, total_spots, rarest_find, created_at, city, country, streak_days, allow_hunts, location_sharing';
let r = await as('authenticated', A, `select ${PUBLIC} from public.profiles order by username`);
check('public columns of every profile stay readable (feed, rank, friends, public profile)', r.rows.length === 2 && r.rows[1].city === 'Hong Kong');
r = await as('anon', null, 'select id, username, avatar_url, level from public.profiles');
check('anon reads public columns (post link page, search)', r.rows.length === 2);
for (const col of ['coins', 'last_scan_at', 'last_login_at', 'daily_scans_count', 'daily_scans_reset_at', 'latitude', 'longitude', 'default_privacy_level', 'updated_at']) {
  check(`another user cannot read ${col}`, await denied(() => as('authenticated', A, `select ${col} from public.profiles where id = '${B}'`)));
}
check('anon cannot read last_login_at', await denied(() => as('anon', null, 'select last_login_at from public.profiles')));
check('select * is refused (callers must name public columns)', await denied(() => as('authenticated', A, 'select * from public.profiles')));
check('even your own private columns are refused by a plain select', await denied(() => as('authenticated', A, `select coins from public.profiles where id = '${A}'`)));
r = await as('authenticated', A, 'select id, username, display_name, avatar_url, level, xp, coins, streak_days, last_scan_at, total_spots, rarest_find, created_at, daily_scans_count, daily_scans_reset_at, last_login_at, city, country from public.get_my_profile()');
check('get_my_profile(): your own full row (the store\'s column list)', r.rows.length === 1 && r.rows[0].id === A && r.rows[0].coins === 120 && r.rows[0].last_login_at !== null);
r = await as('authenticated', B, 'select id, coins from public.get_my_profile()');
check('get_my_profile() returns only the caller\'s row', r.rows.length === 1 && r.rows[0].id === B && r.rows[0].coins === 75);
check('anon cannot call get_my_profile()', await denied(() => as('anon', null, 'select * from public.get_my_profile()')));
// writes keep working (the store's shapes)
await as('authenticated', A, `update public.profiles set display_name = 'Alice A', avatar_url = '' where id = '${A}'`);
check('update own profile (display name, photo) still works', (await db.query(`select display_name from public.profiles where id = '${A}'`)).rows[0].display_name === 'Alice A');
await as('authenticated', A, `update public.profiles set last_login_at = now(), coins = 130 where id = '${A}'`);
check('update own private columns still works (write privilege is separate)', (await db.query(`select coins from public.profiles where id = '${A}'`)).rows[0].coins === 130);
const C = '00000000-0000-4000-8000-00000000000c';
await db.exec(`insert into public.profiles (id) values ('${C}')`);
let upsertOk = true;
try {
  // PostgREST's statement for the store's upsert([{ id, username, display_name }], { onConflict: 'id' })
  await as('authenticated', C, `insert into public.profiles (id, username, display_name) values ('${C}', 'carol', 'Carol')
    on conflict (id) do update set id = excluded.id, username = excluded.username, display_name = excluded.display_name`);
} catch (e) { upsertOk = false; console.log(e.message); }
check('the store\'s upsert (id, username, display_name; on conflict id) still works', upsertOk && (await db.query(`select username from public.profiles where id = '${C}'`)).rows[0].username === 'carol');
check('an upsert that sets a private column is refused (write the private ones with a plain update)', await denied(() => as('authenticated', C, `insert into public.profiles (id, coins) values ('${C}', 1) on conflict (id) do update set coins = excluded.coins`)));
check('another user still cannot update your row (RLS)', (await as('authenticated', B, `update public.profiles set display_name = 'x' where id = '${A}' returning 1`).catch(() => ({ rows: [] }))).rows.length === 0);
check('returning a private column after a write is refused (no leak through return=representation)', await denied(() => as('authenticated', A, `update public.profiles set display_name = 'y' where id = '${A}' returning coins`)));
r = await as('authenticated', A, 'select count(*)::int n from public.leaderboard_public');
check('a view over public columns keeps working', r.rows[0].n === 3);
// re-apply and rollback
let ok = true;
try { await db.exec(read('2026-11-22_profile_columns.sql')); } catch (e) { ok = false; console.log(e.message); }
check('migration runs twice', ok);
await db.exec(read('2026-11-22_profile_columns_rollback.sql'));
r = await as('authenticated', A, `select coins from public.profiles where id = '${B}'`);
check('rollback: every column readable again (as before); get_my_profile() stays', r.rows[0].coins === 75 && (await db.query("select count(*)::int n from pg_proc where proname = 'get_my_profile'")).rows[0].n === 1);
await db.exec(read('2026-11-22_get_my_profile_rollback.sql'));
check('step 1 rollback drops the function', (await db.query("select count(*)::int n from pg_proc where proname = 'get_my_profile'")).rows[0].n === 0);

console.log(`\nprofile columns SQL: ${passed}/${passed + failed} passed`);
// close PGlite and let Node exit by itself: process.exit() while PGlite closes trips a libuv assertion on Windows
await db.close();
process.exitCode = failed ? 1 : 0;
