// Offline SQL test for 2026-12-08_profiles_public_columns.sql (profiles privacy fix). PGlite with the live profiles
// columns (as in test-profile-columns-sql.mjs), its RLS policies, the live profile guard (cost_guards section 4), the
// level trigger (total_xp), set_location_sharing, and every read / write shape the app sends. No network.
// Run: node scripts/ui-migration/test-profiles-public-columns-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const slice = (rel, from, to) => {
  const s = read(rel);
  const a = s.indexOf(from);
  const b = s.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`slice markers not found in ${rel}`);
  return s.slice(a, b);
};
let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const MIGRATION = '2026-12-08_profiles_public_columns.sql';
const ROLLBACK = '2026-12-08_profiles_public_columns_rollback.sql';
const PUBLIC = ['id', 'username', 'display_name', 'avatar_url', 'level', 'xp', 'total_spots', 'rarest_find', 'streak_days', 'city', 'country', 'created_at'];
const PRIVATE = ['latitude', 'longitude', 'last_login_at', 'coins', 'daily_scans_count', 'daily_scans_reset_at', 'last_scan_at', 'location_sharing', 'allow_hunts', 'default_privacy_level', 'updated_at'];

async function fresh({ update1 = false } = {}) {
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
create function public.calculate_level_from_xp(p integer) returns integer language sql immutable as $$
  select case when p >= 1200 then 3 when p >= 500 then 2 else 1 end $$;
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
create table public.posts (id uuid primary key, user_id uuid references public.profiles (id), caption text);
alter table public.posts enable row level security;
create policy posts_sel on public.posts for select using (true);
insert into public.profiles (id, username, display_name, coins, xp, level, total_spots, last_scan_at, last_login_at, city, country, latitude, longitude, location_sharing) values
  ('${A}', 'alice', 'Alice', 120, 600, 2, 4, now() - interval '1 hour', now() - interval '5 minutes', 'London', 'UK', 51.5, -0.12, 'hidden'),
  ('${B}', 'bob', 'Bob', 75, 1300, 3, 9, now() - interval '2 days', now(), 'Hong Kong', 'HK', 22.3, 114.2, 'approx');
insert into public.posts values ('00000000-0000-4000-8000-0000000000f1', '${B}', 'hello');`);
  // live objects that touch profiles: profile guard + avatar check (cost_guards §4), level trigger (total_xp), location RPC
  await db.exec(slice('2026-11-21_cost_guards.sql', 'create or replace function public.apex_avatar_allowed', '-- Review fix 7: the app cannot delete'));
  await db.exec(slice('2026-11-26_total_xp.sql', 'create or replace function public.apex_profile_level_from_xp', 'commit;'));
  await db.exec(slice('2026-11-20_location_sharing.sql', 'create or replace function public.set_location_sharing', 'grant execute on function public.set_location_sharing(text) to authenticated;')
    + 'grant execute on function public.set_location_sharing(text) to authenticated;');
  await db.exec(read('2026-11-22_get_my_profile.sql')); // live since 2026-11-22
  if (update1) {
    await db.exec(`alter table public.profiles add column rank text, add column rank_tier smallint, add column rank_points integer not null default 0,
      add column rank_season_id uuid, add column profile_visibility text not null default 'public', add column hide_collection_value boolean not null default false;`);
  }
  return db;
}

function roleRunner(db) {
  return async function as(role, sub, sql) {
    await db.exec(`set role ${role}; select set_config('request.jwt.claims', '${sub ? JSON.stringify({ sub, role }) : ''}', false)`);
    try { return await db.query(sql); } finally { await db.exec("reset role; select set_config('request.jwt.claims', '', false)"); }
  };
}
async function denied(fn) { try { await fn(); return false; } catch (e) { return e.code === '42501'; } }
async function works(fn) { try { await fn(); return true; } catch (e) { console.log(`      ${e.message}`); return false; } }

// ---------------------------------------------------------------------------------------------------------------------
let db = await fresh();
let as = roleRunner(db);
check('before: the leak is real (anon reads latitude of every profile)', (await as('anon', null, 'select latitude from public.profiles')).rows.length === 2);
await db.exec(read(MIGRATION));

// reads of other people's rows (file:line in the app → statement PostgREST sends)
check('anon / authenticated: table-level SELECT is gone', !(await db.query("select has_table_privilege('anon', 'public.profiles', 'select') a")).rows[0].a);
for (const role of ['anon', 'authenticated']) {
  const sub = role === 'anon' ? null : A;
  check(`${role}: every allow-listed column of every profile is readable`, (await as(role, sub, `select ${PUBLIC.join(', ')} from public.profiles`)).rows.length === 2);
  for (const col of PRIVATE) {
    check(`${role}: cannot read ${col} of another profile`, await denied(() => as(role, sub, `select ${col} from public.profiles where id = '${B}'`)));
  }
  check(`${role}: select * is refused`, await denied(() => as(role, sub, 'select * from public.profiles')));
  check(`${role}: cannot filter on a private column either (no guessing by where latitude > x)`, await denied(() => as(role, sub, 'select id from public.profiles where latitude > 50')));
}
check('own private columns are refused by a plain select too', await denied(() => as('authenticated', A, `select coins from public.profiles where id = '${A}'`)));
const shapes = {
  'publicProfileData.ts PROFILE_COLUMNS by id': `select id, username, display_name, avatar_url, level, xp, total_spots, created_at from public.profiles where id = '${B}'`,
  'publicProfileData.ts by username (ilike)': `select id, username, display_name, avatar_url, level, xp, total_spots, created_at from public.profiles where username ilike 'BOB'`,
  'PublicProfileModal.tsx (+ rarest_find)': `select id, username, display_name, avatar_url, level, xp, total_spots, rarest_find, created_at from public.profiles where username ilike 'bob'`,
  'userService.findUserByUsername': `select id, username, display_name, avatar_url, level, xp, streak_days, total_spots, rarest_find, city, country from public.profiles where username ilike 'bob'`,
  'userService.isUsernameTaken': `select id, username from public.profiles where username ilike 'bob'`,
  'friendsData.ts list by ids': `select id, username, avatar_url, level, city from public.profiles where id in ('${A}', '${B}')`,
  'friendsData.ts spotter search': `select id, username, avatar_url, level, city from public.profiles where username ilike '%o%' and id <> '${A}' order by username limit 20`,
  'composerData.ts mention search': `select username from public.profiles where username ilike 'b%' and id <> '${A}' order by username limit 5`,
  'rankData.ts board (city scope)': `select id, username, avatar_url, level, xp, total_spots from public.profiles where (level > 1 or xp > 0 or total_spots > 0) and city ilike 'london' order by xp desc, total_spots desc limit 100`,
  'rankData.ts board (country scope)': `select id, username, avatar_url, level, xp, total_spots from public.profiles where (level > 1 or xp > 0 or total_spots > 0) and country ilike 'hk' order by xp desc limit 100`,
  'rankData.ts my rank (count, gt xp)': `select count(*) from public.profiles where xp > 600 and (level > 1 or xp > 0 or total_spots > 0)`,
  'CommentsModal.tsx author enrich': `select username, avatar_url, level from public.profiles where id = '${B}'`,
  'feed / comments embed profiles ( id, username, avatar_url, level )': `select p.id, (select row_to_json(x) from (select pr.id, pr.username, pr.avatar_url, pr.level from public.profiles pr where pr.id = p.user_id) x) from public.posts p`,
};
for (const [name, sql] of Object.entries(shapes)) {
  check(`authenticated: ${name}`, await works(() => as('authenticated', A, sql)));
}
check('anon: api/p/[id].js posts embed profiles(username)', await works(() => as('anon', null, `select p.id, (select row_to_json(x) from (select pr.username from public.profiles pr where pr.id = p.user_id) x) from public.posts p`)));

// own row
let r = await as('authenticated', A, 'select id, username, display_name, avatar_url, level, xp, coins, streak_days, last_scan_at, total_spots, rarest_find, created_at, daily_scans_count, daily_scans_reset_at, last_login_at, city, country from public.get_my_profile()');
check('get_my_profile(): your own full row (useApexStore initializeSession column list)', r.rows.length === 1 && r.rows[0].id === A && r.rows[0].coins === 120 && r.rows[0].last_login_at !== null);
r = await as('authenticated', A, 'select location_sharing from public.get_my_profile()');
check('get_my_profile(): location_sharing (locationSharing.ts)', r.rows[0]?.location_sharing === 'hidden');
r = await as('authenticated', B, 'select id, coins from public.get_my_profile()');
check('get_my_profile() returns only the caller\'s row', r.rows.length === 1 && r.rows[0].id === B && r.rows[0].coins === 75);
check('anon cannot call get_my_profile()', await denied(() => as('anon', null, 'select * from public.get_my_profile()')));
check('get_my_profile() search_path is empty', (await db.query("select proconfig from pg_proc where proname = 'get_my_profile'")).rows[0].proconfig.includes('search_path=""'));

// writes (the app's shapes) still work and the guards still apply
check('updateUserProfile: update display_name, username, avatar_url, city, country', await works(() => as('authenticated', A, `update public.profiles set display_name = 'Alice A', username = 'alice', avatar_url = '', city = 'Leeds', country = 'UK' where id = '${A}'`)));
r = await db.query(`select display_name, city from public.profiles where id = '${A}'`);
check('… and the values landed', r.rows[0].display_name === 'Alice A' && r.rows[0].city === 'Leeds');
await as('authenticated', A, `update public.profiles set coins = 99999, xp = 999999, latitude = 1, longitude = 1 where id = '${A}'`);
r = await db.query(`select coins, xp, latitude from public.profiles where id = '${A}'`);
check('profile guard still keeps stats / coins / coordinates server-only', r.rows[0].coins === 120 && r.rows[0].xp === 600 && r.rows[0].latitude === 51.5);
await db.exec(`insert into public.profiles (id) values ('${C}')`);
check('store / onboarding / userService upsert (id, username, display_name[, avatar_url]; on conflict id)', await works(() => as('authenticated', C,
  `insert into public.profiles (id, username, display_name, avatar_url) values ('${C}', 'carol', 'Carol', '')
   on conflict (id) do update set id = excluded.id, username = excluded.username, display_name = excluded.display_name, avatar_url = excluded.avatar_url`)));
check('… and the upsert landed', (await db.query(`select username from public.profiles where id = '${C}'`)).rows[0].username === 'carol');
const D = '00000000-0000-4000-8000-00000000000d';
check('first-time insert of your own row still works (guard resets the stats)', await works(() => as('authenticated', D, `insert into public.profiles (id, username, display_name) values ('${D}', 'dan', 'Dan')`)));
r = await db.query(`select coins, xp, level from public.profiles where id = '${D}'`);
check('… with the start stats', r.rows[0].coins === 50 && r.rows[0].xp === 0 && r.rows[0].level === 1);
check('another user still cannot update your row (RLS)', (await as('authenticated', B, `update public.profiles set display_name = 'x' where id = '${A}' returning id`)).rows.length === 0);
check('returning a private column after a write is refused', await denied(() => as('authenticated', A, `update public.profiles set display_name = 'y' where id = '${A}' returning coins`)));
check('set_location_sharing RPC (security definer) still works', await works(() => as('authenticated', A, `select public.set_location_sharing('approx')`)));
check('… and it saved', (await db.query(`select location_sharing from public.profiles where id = '${A}'`)).rows[0].location_sharing === 'approx');
await db.exec(`select set_config('apex.internal_authorized_call', 'true', false); update public.profiles set xp = 1300 where id = '${B}'; select set_config('apex.internal_authorized_call', 'false', false);`);
check('level trigger (total_xp) still follows xp on server writes', (await db.query(`select level from public.profiles where id = '${B}'`)).rows[0].level === 3);

// idempotent; Update 1 after; rollback
check('migration runs twice', await works(() => db.exec(read(MIGRATION))));
await db.exec(`alter table public.profiles add column rank text; grant select (rank) on public.profiles to anon, authenticated;`);
check('Update 1 applied AFTER: its explicit column grant keeps rank readable', await works(() => as('anon', null, 'select rank from public.profiles')));
await db.exec(read(ROLLBACK));
r = await as('authenticated', A, `select coins, latitude from public.profiles where id = '${B}'`);
check('rollback: every column readable again (as before); get_my_profile() stays', r.rows[0].coins === 75 && (await db.query("select count(*)::int n from pg_proc where proname = 'get_my_profile'")).rows[0].n === 1);
await db.close();

// Update 1 applied BEFORE this file: its public columns stay readable, its private ones are not added
db = await fresh({ update1: true });
as = roleRunner(db);
await db.exec(read(MIGRATION));
check('Update 1 applied BEFORE: rank / rank_tier / rank_points / profile_visibility / hide_collection_value stay readable',
  await works(() => as('anon', null, 'select rank, rank_tier, rank_points, rank_season_id, profile_visibility, hide_collection_value from public.profiles')));
check('… and latitude is still closed', await denied(() => as('anon', null, 'select latitude from public.profiles')));
await db.close();

// a typo in the allow-list (missing column) aborts without changing anything
db = await fresh();
as = roleRunner(db);
await db.exec('alter table public.profiles drop column streak_days');
let aborted = false;
try { await db.exec(read(MIGRATION)); } catch (e) { aborted = /streak_days/.test(e.message); await db.exec('rollback'); }
check('missing allow-listed column: aborts, nothing changed', aborted && (await as('anon', null, 'select coins from public.profiles')).rows.length === 2);
await db.close();

// the separate coordinate clean-up (owner runs it in the SQL editor as postgres)
for (const notNull of [false, true]) {
  db = await fresh();
  await db.exec(read(MIGRATION));
  if (notNull) await db.exec('alter table public.profiles alter column latitude set not null, alter column longitude set not null');
  await db.exec(read('2026-12-08_profiles_clear_coordinates.sql'));
  r = await db.query('select count(*)::int n from public.profiles where coalesce(latitude, 0) <> 0 or coalesce(longitude, 0) <> 0');
  const other = await db.query(`select coins, xp, username from public.profiles where id = '${A}'`);
  check(`clear_coordinates (${notNull ? 'NOT NULL' : 'nullable'} columns): no coordinates left, nothing else touched`,
    r.rows[0].n === 0 && other.rows[0].coins === 120 && other.rows[0].xp === 600 && other.rows[0].username === 'alice');
  await db.close();
}

console.log(`\nprofiles public columns SQL: ${passed}/${passed + failed} passed`);
process.exitCode = failed ? 1 : 0;
