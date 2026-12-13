// Offline SQL test for the three pre-release security migrations of 2026-12-13 (location grid, garage insert guard,
// function grants). No network, no Supabase: PGlite (WebAssembly Postgres, devDependency approved 2026-11-20) with a
// small Supabase-like stub (roles anon / authenticated / service_role, auth.uid() from request.jwt.claims, RLS).
// The objects each migration replaces are loaded from the real earlier migration files, and their source is checked
// against the md5 of the live definitions (read-only catalog query, 2026-12-13), so "file == live" is tested too.
// Run: node scripts/ui-migration/test-prerelease-security-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mig = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8').replace(/\r/g, '');
const lines = (text, from, to, mustStart) => {
  const out = text.split('\n').slice(from - 1, to).join('\n');
  if (!out.trimStart().startsWith(mustStart)) throw new Error(`slice ${from}-${to} does not start with "${mustStart}"`);
  return out;
};
const md5 = s => crypto.createHash('md5').update(s.replace(/\r/g, '')).digest('hex');
// live definitions, CR removed (production catalog, 2026-12-13)
const LIVE = {
  apex_ring_point: '7a7ef7719efdd82094c351f0649728a2',
  apex_garage_reward_lock: '1fe54c1310e5f3bf9be4f1cc72404c42',
  apex_garage_location_guard: 'c6b052379bd4386b26d162b44da6fb24',
};

let passed = 0;
let failed = 0;
const results = [];
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table public.profiles (id uuid primary key, location_sharing text not null default 'approx');
create table public.garage (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, make text not null, model text not null,
  rarity text not null, xp_earned integer default 0, xp_awarded integer, color text,
  scanned_at timestamptz not null default timezone('utc'::text, now()),
  latitude double precision, longitude double precision, specs jsonb);
alter table public.garage enable row level security;
create policy g_sel on public.garage for select using (true);
create policy g_ins on public.garage for insert with check (auth.uid() = user_id);
create policy g_upd on public.garage for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create table public.posts (id uuid primary key, user_id uuid, comments_count integer not null default 0,
  location_label text, location_precision text, location_visible_at timestamptz, show_location boolean);
insert into public.profiles (id) values ('${A}'), ('${B}');
`;

const asUser = uid => `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`;
const asOwner = `reset role; select set_config('request.jwt.claims', '', false);`;

const loc = mig('2026-11-20_location_sharing.sql');
const LOCATION_BASE = [
  lines(loc, 114, 158, 'create table if not exists public.spot_locations'),
  lines(loc, 160, 198, '-- A point'),
  lines(loc, 201, 319, 'create or replace function public.apex_garage_location_guard'),
  lines(loc, 371, 411, 'create or replace function public.apex_publish_due_locations'),
].join('\n');
const corr = mig('2026-11-28_card_corrections.sql');
const REWARD_LOCK = lines(corr, 230, 255, 'create or replace function public.apex_garage_reward_lock');

const grid = mig('2026-12-13_location_grid.sql');
const gridBack = mig('2026-12-13_location_grid_rollback.sql');
const guard = mig('2026-12-13_garage_insert_guard.sql');
const guardBack = mig('2026-12-13_garage_insert_guard_rollback.sql');
const grants = mig('2026-12-13_function_grants.sql');
const grantsBack = mig('2026-12-13_function_grants_rollback.sql');

async function fresh() {
  const db = new PGlite();
  await db.exec(STUB);
  await db.exec(LOCATION_BASE);
  await db.exec(REWARD_LOCK);
  return db;
}
const one = async (db, sql, params) => (await db.query(sql, params)).rows[0];
const all = async (db, sql, params) => (await db.query(sql, params)).rows;
const fails = async (db, sql) => { try { await db.exec(sql); return null; } catch (e) { return e.message; } };
const src = async (db, name) => (await one(db, `select prosrc from pg_proc where proname = $1`, [name])).prosrc;

// ─── 0. the files the migrations replace are the live versions ──────────────────────────────────────────────────────
{
  const db = await fresh();
  for (const name of Object.keys(LIVE)) {
    check(`file == live: ${name}`, md5(await src(db, name)) === LIVE[name], md5(await src(db, name)));
  }
  await db.close();
}

// ─── 1. location grid ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const db = await fresh();
  // before: three published ring points, one waiting, one hidden
  const HOME = [48.137154, 11.576124];   // a place, not a person
  await db.exec(`
    insert into public.garage (id, user_id, make, model, rarity) values
      ('${uuid(1)}', '${A}', 'BMW', 'M3', 'rare'), ('${uuid(2)}', '${A}', 'Audi', 'RS6', 'epic'),
      ('${uuid(3)}', '${A}', 'VW', 'Golf', 'common'), ('${uuid(4)}', '${A}', 'Opel', 'Corsa', 'common'),
      ('${uuid(5)}', '${A}', 'Kia', 'EV6', 'common');
    insert into public.spot_locations (card_id, user_id, lat, lng, mode, captured_at, public_lat, public_lng, publish_at, published_at)
    select c, '${A}', ${HOME[0]} + d, ${HOME[1]} + d, m, now(), r.lat, r.lng, now() - interval '1 minute', p
      from (values ('${uuid(1)}'::uuid, 0.0001, 'approx', now()), ('${uuid(2)}'::uuid, 0.0002, 'approx', now()),
                   ('${uuid(3)}'::uuid, 0.0003, 'approx', now()), ('${uuid(4)}'::uuid, 0.0004, 'approx', null::timestamptz),
                   ('${uuid(5)}'::uuid, 0.0005, 'hidden', null::timestamptz)) v(c, d, m, p)
     cross join lateral public.apex_ring_point(${HOME[0]} + d, ${HOME[1]} + d) r;
    update public.garage g set latitude = s.public_lat, longitude = s.public_lng
      from public.spot_locations s where s.card_id = g.id and s.published_at is not null;`);
  const before = await all(db, `select latitude, longitude from public.garage where latitude is not null order by id`);
  check('before: three published ring points, all different', new Set(before.map(r => `${r.latitude},${r.longitude}`)).size === 3);

  const err = await fails(db, grid);
  check('grid migration applies', err === null, err);
  const g = async (lat, lng) => one(db, `select lat, lng from public.apex_grid_point($1, $2)`, [lat, lng]);
  const dist = async (a, b, c, d) => (await one(db, `select public.apex_distance_m($1,$2,$3,$4) m`, [a, b, c, d])).m;

  // every point lies within half a cell's diagonal of its centre, anywhere between 80 S and 80 N
  let worst = 0;
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 400; i++) {
    const lat = -80 + 160 * rnd();
    const lng = -180 + 360 * rnd();
    const c = await g(lat, lng);
    worst = Math.max(worst, await dist(lat, lng, c.lat, c.lng));
  }
  check('centre within ~1.07 km of the spot (400 points, 80S-80N)', worst <= 1075, `worst ${worst.toFixed(0)} m`);
  const c1 = await g(...HOME);
  const c2 = await g(...HOME);
  check('same spot -> same point (no randomness)', c1.lat === c2.lat && c1.lng === c2.lng);
  // averaging: 30 spots within ~60 m of one place give at most 4 points, all cell centres (nothing to average)
  const pts = new Set();
  for (let i = 0; i < 30; i++) {
    const c = await g(HOME[0] + (rnd() - 0.5) * 0.001, HOME[1] + (rnd() - 0.5) * 0.0015);
    pts.add(`${c.lat},${c.lng}`);
  }
  check('30 spots around one place -> at most 4 public points', pts.size <= 4, `${pts.size} points`);
  // neighbouring cells are ~1.5 km apart
  const step = 1500 / 6371008.8 * 180 / Math.PI;
  const north = await g(c1.lat + step, c1.lng);
  // each row has its own columns, so the cell to the north is one row (1.5 km) up and up to half a cell east or west
  const dN = await dist(c1.lat, c1.lng, north.lat, c1.lng);
  const dNdiag = await dist(c1.lat, c1.lng, north.lat, north.lng);
  check('next row north is 1.5 km away', Math.abs(dN - 1500) < 5, `${dN.toFixed(0)} m`);
  check('next cell north is within 1.5-1.7 km', dNdiag >= 1495 && dNdiag <= 1680, `${dNdiag.toFixed(0)} m`);
  const east = await g(c1.lat, c1.lng + step / Math.cos(c1.lat * Math.PI / 180));
  const dE = await dist(c1.lat, c1.lng, east.lat, east.lng);
  check('next cell east is ~1.5 km away', Math.abs(dE - 1500) < 60, `${dE.toFixed(0)} m`);
  const edge = await g(10, 179.9999);
  const wrap = await g(10, -180);
  check('antimeridian: longitudes stay in [-180, 180]', edge.lng <= 180 && wrap.lng >= -180, JSON.stringify([edge, wrap]));
  const pole = await g(89.9999, 12);
  check('near the pole: a valid point', pole.lat <= 90 && pole.lat > 89, JSON.stringify(pole));
  check('null in -> null out', (await g(null, 1)).lat === null);

  // stored rows
  const rows = await all(db, `select s.card_id, s.mode, s.published_at is not null pub, s.lat, s.lng, s.public_lat, s.public_lng,
                                     g.latitude, g.longitude
                                from public.spot_locations s join public.garage g on g.id = s.card_id order by s.card_id`);
  let ok = true;
  for (const r of rows) {
    const c = await g(r.lat, r.lng);
    if (r.public_lat !== c.lat || r.public_lng !== c.lng) ok = false;
    if (r.pub && r.mode === 'approx' && (r.latitude !== c.lat || r.longitude !== c.lng)) ok = false;
    if (!r.pub && r.latitude !== null) ok = false;
  }
  check('stored public points = grid centre; shown cards moved; waiting / hidden cards still show nothing', ok,
        JSON.stringify(rows));
  check('shown cards now share one point (one cell)', new Set(rows.filter(r => r.pub).map(r => `${r.latitude},${r.longitude}`)).size === 1);

  // a new spot through the real garage trigger, then the real publish job
  await db.exec(`${asUser(A)}
    insert into public.garage (id, user_id, make, model, rarity, latitude, longitude)
    values ('${uuid(6)}', '${A}', 'Fiat', 'Panda', 'common', ${HOME[0]}, ${HOME[1]}); ${asOwner}`);
  const n1 = await one(db, `select g.latitude, s.public_lat, s.public_lng from public.garage g join public.spot_locations s on s.card_id = g.id where g.id = '${uuid(6)}'`);
  check('new spot: hidden for 5 minutes, public point = grid centre', n1.latitude === null && n1.public_lat === c1.lat && n1.public_lng === c1.lng, JSON.stringify(n1));
  await db.exec(`update public.spot_locations set publish_at = now() - interval '1 second' where card_id = '${uuid(6)}';
                 select public.apex_publish_due_locations();`);
  const n2 = await one(db, `select latitude, longitude from public.garage where id = '${uuid(6)}'`);
  check('after the publish job: the grid centre is shown', n2.latitude === c1.lat && n2.longitude === c1.lng, JSON.stringify(n2));
  check('anon / authenticated cannot call apex_grid_point',
        !(await one(db, `select has_function_privilege('authenticated', 'public.apex_grid_point(double precision,double precision)', 'EXECUTE') x`)).x
        && !(await one(db, `select has_function_privilege('anon', 'public.apex_grid_point(double precision,double precision)', 'EXECUTE') x`)).x);
  check('grid migration can be applied twice', (await fails(db, grid)) === null);

  const errB = await fails(db, gridBack);
  check('grid rollback applies', errB === null, errB);
  check('rollback: apex_ring_point is the 2026-11-20 version again', md5(await src(db, 'apex_ring_point')) === LIVE.apex_ring_point);
  check('rollback: apex_grid_point dropped', (await one(db, `select to_regprocedure('public.apex_grid_point(double precision,double precision)') x`)).x === null);
  const r1 = await one(db, `select lat, lng from public.apex_ring_point(${HOME[0]}, ${HOME[1]})`);
  const dr = await dist(HOME[0], HOME[1], r1.lat, r1.lng);
  check('rollback: new points are ring points again (0.8-2.5 km)', dr >= 795 && dr <= 2505, `${dr.toFixed(0)} m`);
  check('rollback: grid points already shown stay', (await one(db, `select latitude from public.garage where id = '${uuid(6)}'`)).latitude === c1.lat);
  check('grid migration applies again after the rollback', (await fails(db, grid)) === null);
  await db.close();
}

// ─── 2. garage insert guard ──────────────────────────────────────────────────────────────────────────────────────────
{
  const db = await fresh();
  const err = await fails(db, guard);
  check('guard migration applies', err === null, err);
  const card = async id => one(db, `select rarity, xp_earned, xp_awarded, scanned_at, make, color,
                                           extract(epoch from now() - scanned_at) age from public.garage where id = '${id}'`);

  // a modified app inserts a "mythic" card dated 2025
  await db.exec(`${asUser(A)}
    insert into public.garage (id, user_id, make, model, rarity, xp_earned, xp_awarded, scanned_at)
    values ('${uuid(11)}', '${A}', 'Bugatti', 'Chiron', 'mythic', 1000, 1000, '2025-01-01'); ${asOwner}`);
  const c11 = await card(uuid(11));
  check('app INSERT: rarity common, XP 0, a 2025 date clamped to one day ago', c11.rarity === 'common' && c11.xp_earned === 0 && c11.xp_awarded === 0 && c11.age >= 86400 - 60 && c11.age <= 86400 + 60, JSON.stringify(c11));
  check('app INSERT: make kept (not checkable here)', c11.make === 'Bugatti');
  // a date in the future is clamped too
  await db.exec(`${asUser(A)} insert into public.garage (id, user_id, make, model, rarity, scanned_at)
                 values ('${uuid(12)}', '${A}', 'VW', 'Golf', 'common', now() + interval '30 days'); ${asOwner}`);
  check('app INSERT: a future date becomes now', (await card(uuid(12))).age >= 0);
  // an offline card from earlier today keeps its time
  await db.exec(`${asUser(A)} insert into public.garage (id, user_id, make, model, rarity, scanned_at)
                 values ('${uuid(13)}', '${A}', 'VW', 'Polo', 'common', now() - interval '3 hours'); ${asOwner}`);
  const c13 = await card(uuid(13));
  check('app INSERT: a time within the last day is kept', c13.age > 3 * 3600 - 60 && c13.age < 3 * 3600 + 60, JSON.stringify(c13));

  // record_car_scan (security definer = its owner) is not touched
  await db.exec(`insert into public.garage (id, user_id, make, model, rarity, xp_earned, scanned_at)
                 values ('${uuid(14)}', '${A}', 'Ferrari', 'F40', 'mythic', 950, now() - interval '2 hours')`);
  const c14 = await card(uuid(14));
  check('owner INSERT (record_car_scan): mythic and XP kept', c14.rarity === 'mythic' && c14.xp_earned === 950, JSON.stringify(c14));
  // the app's upsert right after record_car_scan: existing card, so the UPDATE path decides
  await db.exec(`${asUser(A)}
    insert into public.garage (id, user_id, make, model, rarity, xp_earned, scanned_at, color)
    values ('${uuid(14)}', '${A}', 'Ferrari', 'F40', 'mythic', 950, now() - interval '2 hours', 'Rosso')
    on conflict (id) do update set rarity = excluded.rarity, xp_earned = excluded.xp_earned,
                                   scanned_at = excluded.scanned_at, color = excluded.color; ${asOwner}`);
  const c14b = await card(uuid(14));
  check('app upsert on a server card: rarity / XP kept, other columns update', c14b.rarity === 'mythic' && c14b.xp_earned === 950 && c14b.color === 'Rosso', JSON.stringify(c14b));
  // back-dating afterwards is refused silently (reward lock now keeps scanned_at)
  await db.exec(`${asUser(A)} update public.garage set scanned_at = '2020-01-01', rarity = 'mythic' where id = '${uuid(11)}'; ${asOwner}`);
  const c11b = await card(uuid(11));
  check('app UPDATE: cannot back-date or upgrade a fallback card', c11b.rarity === 'common' && +new Date(c11b.scanned_at) === +new Date(c11.scanned_at), JSON.stringify(c11b));
  // service role is not limited
  await db.exec(`set role service_role; insert into public.garage (id, user_id, make, model, rarity, xp_earned)
                 values ('${uuid(15)}', '${A}', 'Porsche', '918', 'mythic', 900); ${asOwner}`);
  check('service role INSERT: not limited', (await card(uuid(15))).rarity === 'mythic');
  // RLS still applies: B cannot write A's card
  const e = await fails(db, `${asUser(B)} insert into public.garage (id, user_id, make, model, rarity) values ('${uuid(16)}', '${A}', 'x', 'y', 'common');`);
  await db.exec(asOwner);
  check('RLS unchanged: B cannot insert a card for A', e !== null);
  check('guard migration can be applied twice', (await fails(db, guard)) === null);

  const errB = await fails(db, guardBack);
  check('guard rollback applies', errB === null, errB);
  check('rollback: reward lock is the 2026-11-28 version again', md5(await src(db, 'apex_garage_reward_lock')) === LIVE.apex_garage_reward_lock);
  await db.exec(`${asUser(A)} insert into public.garage (id, user_id, make, model, rarity) values ('${uuid(17)}', '${A}', 'x', 'y', 'mythic'); ${asOwner}`);
  check('rollback: the INSERT guard is gone (old behaviour)', (await card(uuid(17))).rarity === 'mythic');
  check('guard migration applies again after the rollback', (await fails(db, guard)) === null);
  await db.close();
}

// ─── 3. function grants ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const db = new PGlite();
  await db.exec(STUB);
  // stand-ins with the live signatures and the live grants (PUBLIC + anon + authenticated + service_role, except the
  // two that have no PUBLIC); bodies are irrelevant here
  await db.exec(`
    create function public.delete_user_account() returns jsonb language sql security definer as $$ select '{}'::jsonb $$;
    create function public.claim_mission_reward(p_mission_id text) returns jsonb language sql security definer as $$ select '{}'::jsonb $$;
    create function public.get_or_create_direct_conversation(p_recipient_id uuid) returns uuid language sql security definer as $$ select p_recipient_id $$;
    create function public.apex_is_friend_of_me(p_other uuid) returns boolean language sql security definer as $$ select false $$;
    create function public.apex_ip_selftest() returns jsonb language sql security definer as $$ select '{}'::jsonb $$;
    create function public.rls_auto_enable() returns event_trigger language plpgsql security definer as $$ begin end $$;
    create function public.apex_avatar_allowed(p_url text, p_user_id uuid) returns boolean language sql as $$ select p_url is null or starts_with(p_url, 'https://') $$;
    create function public.apex_distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
      returns double precision language sql immutable as $$ select 2 * 6371008.8 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
        + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))) $$;
    create function public.apex_upload_limits() returns jsonb language sql as $$ select jsonb_build_object('files_hour', 60) $$;
    create function public.apex_write_limits(p_table text) returns integer[] language sql as $$ select case p_table when 'posts' then array[[3600, 10, 0]] else null end $$;
    create function public.get_app_config() returns jsonb language sql security definer as $$ select '{}'::jsonb $$;
    create function public.get_public_profile(p_user uuid) returns jsonb language sql security definer as $$ select '{}'::jsonb $$;
    create function public.apex_blocked_with_me(p_other uuid) returns boolean language sql security definer as $$ select false $$;
    create function public.apex_is_admin() returns boolean language sql security definer as $$ select false $$;
    revoke execute on function public.apex_is_friend_of_me(uuid) from public;
    revoke execute on function public.apex_ip_selftest() from public;
    -- the two trigger functions, wired like the live ones
    create table public.post_comments (id serial primary key, post_id uuid);
    create function public.update_post_comments_count() returns trigger language plpgsql security definer as $$
      begin update public.posts set comments_count = comments_count + 1 where id = new.post_id; return new; end $$;
    create trigger trg_post_comments_count after insert on public.post_comments
      for each row execute function public.update_post_comments_count();
    create table auth.users (id uuid primary key);
    grant usage on schema auth to supabase_auth_admin;
    grant insert on auth.users to supabase_auth_admin;
    create function public.handle_new_user() returns trigger language plpgsql security definer as $$
      begin insert into public.profiles (id) values (new.id) on conflict do nothing; return new; end $$;
    create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
    insert into public.posts (id) values ('${uuid(30)}');
  `);
  const can = async (role, fn) => (await one(db, `select has_function_privilege($1, to_regprocedure($2), 'EXECUTE') x`, [role, fn])).x;
  const err = await fails(db, grants);
  check('grants migration applies', err === null, err);
  for (const fn of ['public.delete_user_account()', 'public.claim_mission_reward(text)',
                    'public.get_or_create_direct_conversation(uuid)', 'public.apex_is_friend_of_me(uuid)']) {
    check(`signed-in only: ${fn}`, !(await can('anon', fn)) && (await can('authenticated', fn)) && (await can('service_role', fn)));
  }
  for (const fn of ['public.apex_ip_selftest()', 'public.handle_new_user()', 'public.update_post_comments_count()', 'public.rls_auto_enable()']) {
    check(`not through the API: ${fn}`, !(await can('anon', fn)) && !(await can('authenticated', fn)) && (await can('service_role', fn)));
  }
  for (const fn of ['public.get_app_config()', 'public.get_public_profile(uuid)', 'public.apex_blocked_with_me(uuid)', 'public.apex_is_admin()']) {
    check(`still callable signed out: ${fn}`, await can('anon', fn));
  }
  // triggers still fire for roles without EXECUTE on the trigger function
  await db.exec(`grant insert on public.post_comments to authenticated; grant usage on sequence public.post_comments_id_seq to authenticated;
                 ${asUser(A)} insert into public.post_comments (post_id) values ('${uuid(30)}'); ${asOwner}`);
  check('comment-count trigger still fires for a signed-in user', (await one(db, `select comments_count c from public.posts where id = '${uuid(30)}'`)).c === 1);
  await db.exec(`set role supabase_auth_admin; insert into auth.users (id) values ('${uuid(21)}'); reset role;`);
  check('sign-up trigger still creates the profile', (await one(db, `select count(*)::int n from public.profiles where id = '${uuid(21)}'`)).n === 1);
  const sp = await all(db, `select proname, proconfig from pg_proc where proname in ('apex_avatar_allowed','apex_distance_m','apex_upload_limits','apex_write_limits')`);
  check('search_path fixed on the four pure functions', sp.length === 4 && sp.every(r => (r.proconfig || []).some(c => c.startsWith('search_path='))), JSON.stringify(sp));
  const res = await one(db, `select public.apex_avatar_allowed('https://x', null) a, public.apex_distance_m(0,0,0,1)::int d,
                                    public.apex_upload_limits() ->> 'files_hour' u, (public.apex_write_limits('posts'))[1][2] w`);
  check('the four pure functions still work with search_path = \'\'', res.a === true && res.d === 111195 && res.u === '60' && res.w === 10, JSON.stringify(res));
  check('grants migration can be applied twice', (await fails(db, grants)) === null);

  const errB = await fails(db, grantsBack);
  check('grants rollback applies', errB === null, errB);
  for (const fn of ['public.delete_user_account()', 'public.handle_new_user()', 'public.apex_ip_selftest()', 'public.apex_is_friend_of_me(uuid)']) {
    check(`rollback: anon can call ${fn} again`, await can('anon', fn));
  }
  const sp2 = await all(db, `select proconfig from pg_proc where proname in ('apex_avatar_allowed','apex_distance_m','apex_upload_limits','apex_write_limits')`);
  check('rollback: search_path reset', sp2.every(r => r.proconfig === null));
  await db.close();
}

console.log(results.join('\n'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
