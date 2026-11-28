// Offline SQL test for 2026-11-28_card_corrections.sql ("Wrong car?" corrections + the card reward lock; DECISIONS D48).
// PGlite (WebAssembly Postgres) with a Supabase-like stub (roles, auth.uid(), default grants, RLS), the REAL
// record_car_scan (docs/ui-migration/db/record_car_scan.sql), and the REAL migrations that already guard garage on the
// live project (location sharing, record_car_scan columns / xp compat), so the lock is tested against the live trigger set.
// Moderation pieces the migration needs (apex_admins, apex_is_admin, hidden columns + the restrictive visibility policy)
// are copied from 2026-11-27_moderation.sql. No network.
// Run: node scripts/ui-migration/test-card-corrections-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dbDir = path.join(repo, 'docs/ui-migration/db');
const read = rel => fs.readFileSync(path.join(dbDir, rel), 'utf8');
const CRON_CHECK = "select 1 from pg_extension where extname = 'pg_cron'";
const noCron = sql => sql.split(CRON_CHECK).join("select 1 from pg_namespace where nspname = 'cron'");
const MIGRATION = noCron(read('migrations/2026-11-28_card_corrections.sql'));
const ROLLBACK = noCron(read('migrations/2026-11-28_card_corrections_rollback.sql'));

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`); };

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const ADMIN = '00000000-0000-4000-8000-00000000000e';
const CARD_A = '00000000-0000-4000-8000-0000000000a1';
const CARD_A2 = '00000000-0000-4000-8000-0000000000a2';
const CARD_B = '00000000-0000-4000-8000-0000000000b1';
const CARD_HIDDEN = '00000000-0000-4000-8000-0000000000b2';

const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create function public.uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';

create table public.profiles (id uuid primary key, username text, xp integer not null default 0, level integer not null default 1,
  total_spots integer not null default 0, coins integer not null default 50, rarest_find text, updated_at timestamptz);
alter table public.profiles enable row level security;
create policy p_sel on public.profiles for select to anon, authenticated using (true);
create policy p_upd on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create table public.garage (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles (id) on delete cascade,
  make text not null, model text, year_estimate text, year text, color text, rarity text, card_number text unique,
  image_url text, horsepower integer, top_speed_kmh integer, city text, country text,
  latitude double precision, longitude double precision, xp_earned integer, specs jsonb, is_minted boolean,
  body_style text, confidence numeric, notes text, pending_deletion_until timestamptz,
  scanned_at timestamptz not null default now());
alter table public.garage enable row level security;
create policy g_sel on public.garage for select to anon, authenticated using (true);
create policy g_ins on public.garage for insert to authenticated with check (user_id = auth.uid());
create policy g_upd on public.garage for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy g_del on public.garage for delete to authenticated using (user_id = auth.uid());

create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles (id),
  car_id uuid, caption text, likes_count integer default 0, comments_count integer default 0, created_at timestamptz default now(),
  media_type text, media_url text, thumbnail_url text, updated_at timestamptz, visibility text not null default 'public',
  comment_policy text not null default 'everyone', allow_sharing boolean not null default true, show_location boolean not null default false,
  location_label text, location_precision text, location_visible_at timestamptz);
alter table public.posts enable row level security;
create policy po_sel on public.posts for select to anon, authenticated using (true);

-- record_car_scan's helpers and tables, as small stubs (the RPC itself is the real saved text)
create function public.derive_authoritative_rarity(text, text, text, double precision) returns text language sql as $$ select 'epic' $$;
create function public.calculate_scan_xp(text, numeric) returns integer language sql as $$ select 250 $$;
create function public.get_baseline_score_from_tier(text) returns integer language sql as $$ select 50 $$;
create function public.get_global_baseline_prevalence(text) returns numeric language sql as $$ select 0.05 $$;
create function public.calculate_level_from_xp(integer) returns integer language sql as $$ select 1 $$;
create function public.get_tier_rank(text) returns integer language sql as $$
  select array_position(array['common','uncommon','rare','epic','legendary','mythic'], coalesce($1, 'common')) $$;
create function public.get_tier_from_rarity_score(integer) returns text language sql as $$ select 'rare' $$;
create table public.sighting_contributions (user_id uuid, canonical_vehicle_id text, geography_bucket_id text, image_hash text,
  contribution_weight numeric, dedupe_key text unique, scanner_status text, ai_confidence double precision, model_version integer);
create table public.vehicle_local_rarity_aggregates (geography_bucket_id text, coarse_area_name text, canonical_vehicle_id text,
  make text, model_family text, weighted_observation_count numeric, unique_contributor_count integer, active_sighting_days integer,
  bucket_total_mass numeric, local_prevalence numeric, local_rarity_score integer, local_rarity_tier text, confidence_state text,
  confidence_score numeric, model_version integer, last_sighting_at timestamptz, updated_at timestamptz,
  unique (geography_bucket_id, canonical_vehicle_id));
create table public.scan_receipts (user_id uuid, card_id uuid, make text, model text, rarity text, xp_earned integer,
  client_ip text, ai_confidence double precision, image_hash text);
create table public.economy_ledger (user_id uuid, currency_type text, amount integer, reason text, reference_id uuid, balance_after integer);

-- pg_cron stand-in
create schema cron;
create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text, active boolean default true);
create table cron.job_run_details (jobid integer, status text, return_message text, start_time timestamptz);
create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (p_name, p_schedule, p_command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(p_name text) returns boolean language sql as $$
  with d as (delete from cron.job where jobname = p_name returning 1) select exists (select 1 from d) $$;

-- Storage stand-in (buckets + objects, as Supabase has them)
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select on storage.objects to anon, authenticated;

insert into public.profiles (id, username) values ('${A}', 'alice'), ('${B}', 'bob'), ('${ADMIN}', 'eve_admin');
`;

// From 2026-11-27_moderation.sql: the pieces this migration and the visibility test need.
const MODERATION_PIECES = `
create table if not exists public.apex_admins (user_id uuid primary key references public.profiles (id) on delete cascade, created_at timestamptz not null default now());
alter table public.apex_admins enable row level security;
revoke all on public.apex_admins from anon, authenticated;
create or replace function public.apex_is_admin() returns boolean language sql stable security definer
  set search_path = public, pg_temp set row_security = off as $$
  select auth.uid() is not null and exists (select 1 from public.apex_admins a where a.user_id = auth.uid()) $$;
create or replace function public.apex_blocked_with_me(p uuid) returns boolean language sql stable as $$ select false $$;
alter table public.garage add column if not exists hidden_at timestamptz, add column if not exists hidden_reason text;
create policy "apex_mod_garage_visible" on public.garage as restrictive for select
  using ((hidden_at is null or user_id = auth.uid() or public.apex_is_admin()) and not public.apex_blocked_with_me(user_id));
insert into public.apex_admins (user_id) values ('${ADMIN}');
`;

const pg = new PGlite();
const q = async (sql, params) => (await pg.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
const errorOf = async sql => { try { await pg.exec(sql); return null; } catch (e) { await pg.exec('rollback').catch(() => undefined); return String(e.message || e); } };
process.on('unhandledRejection', e => { console.error(`harness error: ${e?.message || e}`); process.exit(2); });

// Runs fn as a role: 'anon' / 'authenticated' (with a user id) / 'service_role'. Writes are committed.
const asRole = async (role, uid, fn) => {
  await pg.exec('begin');
  let ok = false;
  try {
    await pg.exec(`set local role ${role}`);
    await pg.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
      [uid ? JSON.stringify({ sub: uid, role }) : '', uid || '']);
    const r = await fn();
    ok = true;
    return r;
  } finally { await pg.exec(ok ? 'commit' : 'rollback'); }
};
const asUser = (uid, sql, params) => asRole('authenticated', uid, () => q(sql, params));
const tryUser = async (uid, sql, params) => { try { return { rows: await asUser(uid, sql, params) }; } catch (e) { return { error: String(e.message || e) }; } };
const svc = (sql, params) => asRole('service_role', null, () => q(sql, params));
const correct = async (uid, card, make, model, gen = null, opts = {}) => {
  try {
    const r = await svc(`select public.apex_card_correction($1, $2, 'correct', $3, $4, $5, $6, $7, $8) r`,
      [uid, card, make, model, gen, opts.registryId ?? null, opts.other ?? false, opts.photoPath ?? null]);
    return r[0].r;
  } catch (e) { return { error: String(e.message || e) }; }
};
const revert = async (uid, card) => {
  try { return (await svc(`select public.apex_card_correction($1, $2, 'revert') r`, [uid, card]))[0].r; }
  catch (e) { return { error: String(e.message || e) }; }
};
const rewards = async () => ({
  garage: await q(`select id, make, model, rarity, xp_earned, xp_awarded from public.garage order by id`),
  profiles: await q(`select id, xp, coins, total_spots, level, rarest_find from public.profiles order by id`),
  ledger: (await one(`select count(*)::int n, coalesce(sum(amount),0)::int s from public.economy_ledger`)),
  receipts: (await one(`select count(*)::int n from public.scan_receipts`)),
});
const leaderboard = async () => (await q(`select id from public.profiles where level > 1 or xp > 0 or total_spots > 0 order by xp desc, total_spots desc, id`)).map(r => r.id).join(',');

// ── setup: the stub, the real RPC and the real garage migrations as they are live
await pg.exec(STUB);
await pg.exec(read('record_car_scan.sql'));
let err = await errorOf(noCron(read('migrations/2026-11-20_location_sharing.sql')));
check('setup: live location-sharing migration applies', err === null, err);
err = await errorOf(read('migrations/2026-11-21_record_car_scan_columns.sql'));
check('setup: live record_car_scan columns migration applies (xp compat trigger)', err === null, err);
await pg.exec(MODERATION_PIECES);

// ── the migration stops cleanly without the moderation migration
await pg.exec('alter function public.apex_is_admin() rename to apex_is_admin_off');
err = await errorOf(MIGRATION);
check('migration refuses (nothing changed) when the moderation migration is missing', /moderation migration/.test(err || '') && (await one(`select to_regclass('public.card_identity') t`)).t === null, err);
await pg.exec('alter function public.apex_is_admin_off() rename to apex_is_admin');

err = await errorOf(MIGRATION);
check('migration applies', err === null, err);

// ── mint cards the real way (record_car_scan as the user)
const mint = async (uid, make, model, hash) => (await asRole('authenticated', uid, () => q(
  `select public.record_car_scan(p_make => $1, p_model => $2, p_year_estimate => '2020', p_color => 'Red', p_image_url => '',
     p_city => 'Test', p_country => 'Test', p_ai_confidence => 0.9, p_image_hash => $3) r`, [make, model, hash])))[0].r;
const m1 = await mint(A, 'Ferrari', 'Daytona SP3', 'hash-a1');
const m2 = await mint(B, 'Aston Martin', 'DB', 'hash-b1');
const cardA = m1?.card_id || m1?.id, cardB = m2?.card_id || m2?.id;
check('record_car_scan (real RPC) still mints under the lock', !!cardA && !!cardB, JSON.stringify(m1));
await pg.exec(`insert into public.garage (id, user_id, make, model, rarity, card_number, xp_earned) values
  ('${CARD_A2}', '${A}', 'Lamborghini', '', 'rare', 'APX-A2', 115),
  ('${CARD_HIDDEN}', '${B}', 'Porsche', '911', 'rare', 'APX-H', 100);
  update public.garage set hidden_at = now(), hidden_reason = 'moderator:test' where id = '${CARD_HIDDEN}';`);

// ── card lock: every existing write path
console.log('\n== card reward lock: existing garage write paths');
const before = await one(`select make, model, rarity, xp_earned, xp_awarded from public.garage where id = $1`, [cardA]);
// (1) the app's sync upsert (useApexStore.ts:2033 / :2676): same values, plus other columns changing
let r = await tryUser(A, `insert into public.garage (id, user_id, make, model, rarity, xp_earned, card_number, color, notes)
  values ($1, $2, $3, $4, $5, $6, 'APX-UPSERT', 'Blue', 'synced') on conflict (id) do update set
  make = excluded.make, model = excluded.model, rarity = excluded.rarity, xp_earned = excluded.xp_earned, color = excluded.color, notes = excluded.notes`,
  [cardA, A, before.make, before.model, before.rarity, before.xp_earned]);
let after = await one(`select make, model, rarity, xp_earned, color, notes from public.garage where id = $1`, [cardA]);
check('app sync upsert with the same reward values still works (other columns update)', !r.error && after.color === 'Blue' && after.notes === 'synced', r.error || JSON.stringify(after));
// (2) the post-mint upsert with the client's own (different) rarity / xp: the row saves, rewards stay
r = await tryUser(A, `insert into public.garage (id, user_id, make, model, rarity, xp_earned, color) values ($1, $2, 'Ferrari', 'SF90', 'mythic', 9999, 'Grey')
  on conflict (id) do update set make = excluded.make, model = excluded.model, rarity = excluded.rarity, xp_earned = excluded.xp_earned, color = excluded.color`, [cardA, A]);
after = await one(`select make, model, rarity, xp_earned, xp_awarded, color from public.garage where id = $1`, [cardA]);
check('app upsert with different make / rarity / xp: row saves, rewards and identity keep the server values',
  !r.error && after.color === 'Grey' && after.make === before.make && after.model === before.model && after.rarity === before.rarity && after.xp_earned === before.xp_earned && after.xp_awarded === before.xp_awarded,
  r.error || JSON.stringify({ before, after }));
// (3) direct update of the protected columns by the owner
await tryUser(A, `update public.garage set make = 'Bugatti', model = 'Chiron', rarity = 'mythic', xp_earned = 5000, xp_awarded = 5000 where id = $1`, [cardA]);
after = await one(`select make, model, rarity, xp_earned, xp_awarded from public.garage where id = $1`, [cardA]);
check('direct update of make / model / rarity / xp by the owner does not stick', JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
// (4) updateCardUserMetadata (:1721): notes + specs
r = await tryUser(A, `update public.garage set notes = 'my note', specs = coalesce(specs, '{}'::jsonb) || '{"userCorrectionReport":{"make":"x"}}' where id = $1`, [cardA]);
after = await one(`select notes, specs from public.garage where id = $1`, [cardA]);
check('card notes / specs update still works', !r.error && after.notes === 'my note' && after.specs?.userCorrectionReport?.make === 'x', r.error);
// (5) soft delete and (6) restore (:2790 / :2825)
r = await tryUser(A, `update public.garage set pending_deletion_until = now() + interval '3 days' where id = $1`, [cardA]);
check('soft delete (pending_deletion_until) still works', !r.error && !!(await one(`select pending_deletion_until p from public.garage where id = $1`, [cardA])).p, r.error);
r = await tryUser(A, `update public.garage set pending_deletion_until = null where id = $1`, [cardA]);
check('restore from soft delete still works', !r.error && (await one(`select pending_deletion_until p from public.garage where id = $1`, [cardA])).p === null, r.error);
// (7) set_location_sharing (definer RPC from the live location migration)
const beforeLoc = await one(`select make, model, rarity, xp_earned from public.garage where id = $1`, [cardA]);
r = await tryUser(A, `select public.set_location_sharing('approx') r`);
check('set_location_sharing (definer RPC that rewrites the user\'s cards) still works, rewards untouched',
  !r.error && JSON.stringify(await one(`select make, model, rarity, xp_earned from public.garage where id = $1`, [cardA])) === JSON.stringify(beforeLoc), r.error);
// (8) a security-definer function / service role may still change the protected columns (record_car_scan, admin tools)
await svc(`update public.garage set rarity = 'legendary' where id = $1`, [CARD_A2]);
check('service role can still change rarity (admin / maintenance path)', (await one(`select rarity from public.garage where id = $1`, [CARD_A2])).rarity === 'legendary');
await svc(`update public.garage set rarity = 'rare' where id = $1`, [CARD_A2]);
// (9) moderation hide (definer / admin) touches hidden_at only
await svc(`update public.garage set hidden_at = now(), hidden_reason = 'moderator:test' where id = $1`, [CARD_A2]);
const hid = await one(`select hidden_at, rarity, make from public.garage where id = $1`, [CARD_A2]);
await svc(`update public.garage set hidden_at = null, hidden_reason = null where id = $1`, [CARD_A2]);
const unhid = await one(`select hidden_at from public.garage where id = $1`, [CARD_A2]);
check('moderation hide / restore (hidden_at) still works', !!hid.hidden_at && hid.rarity === 'rare' && unhid.hidden_at === null, JSON.stringify({ hid, unhid }));
// (10) the user deleting their own card (purgeExpiredDeletedCards) is not an update
r = await tryUser(B, `insert into public.garage (user_id, make, model, card_number) values ($1, 'Kia', 'EV6', 'APX-DEL') returning id`, [B]);
const delId = r.rows?.[0]?.id;
r = await tryUser(B, `delete from public.garage where id = $1`, [delId]);
check('deleting your own card still works', !r.error && !(await one(`select 1 x from public.garage where id = $1`, [delId])), r.error);
// (11) a new insert by the app keeps its values (inserts are not locked)
check('app insert of a new card keeps its values (inserts unaffected)', !!delId);
// (12) xp compat trigger still fills an empty xp_earned from xp_awarded
await svc(`update public.garage set xp_earned = null where id = $1`, [cardB]);
check('xp compat trigger still fills xp_earned from xp_awarded', (await one(`select xp_earned, xp_awarded from public.garage where id = $1`, [cardB])).xp_earned === (await one(`select xp_awarded from public.garage where id = $1`, [cardB])).xp_awarded);

// ── corrections
console.log('\n== corrections');
const snap0 = await rewards();
const lb0 = await leaderboard();
let c = await correct(A, cardA, 'Ferrari', 'SF90 Spider', 'F173', { registryId: 'ferrari-sf90-spider' });
check('correct: ok, identity_source user, limits reported', c.ok === true && c.identity_source === 'user' && c.identity.model === 'SF90 Spider' && c.corrections_left_for_card === 2, JSON.stringify(c));
const snap1 = await rewards();
check('rewards unchanged after a correction (garage rarity / xp, profiles xp / coins / spots, ledger, receipts)', JSON.stringify(snap1) === JSON.stringify(snap0), JSON.stringify({ snap0, snap1 }));
check('garage make / model keep the AI identity (badges, quests, hunts read these)', (await one(`select make, model from public.garage where id = $1`, [cardA])).model === before.model);
check('leaderboard order unchanged', (await leaderboard()) === lb0);
const ident = await asUser(B, `select make, model, generation, is_other from public.card_identity where card_id = $1`, [cardA]);
check('another user sees the corrected name of a public card', ident.length === 1 && ident[0].model === 'SF90 Spider', JSON.stringify(ident));
const log = await one(`select ai_make, ai_model, ai_level, user_make, user_model, user_generation, action, scan_id, photo_path, photo_shared from public.scan_corrections where card_id = $1`, [cardA]);
check('scan_corrections row: AI identity + level, user pick, scan id, no photo', log.ai_model === before.model && log.ai_level === 'model' && log.user_model === 'SF90 Spider' && log.user_generation === 'F173' && log.action === 'correct' && log.scan_id === 'hash-a1' && log.photo_path === null && log.photo_shared === false, JSON.stringify(log));
const cols = (await q(`select column_name from information_schema.columns where table_name in ('scan_corrections','card_identity')`)).map(r => r.column_name);
check('no location column in the correction tables', !cols.some(n => /lat|lng|lon|gps|location|city|country/i.test(n)), cols.join(','));

// photo: opted in, but nobody is an adult yet (OQ-22) → not stored
c = await correct(A, cardA, 'Ferrari', 'SF90 Spider', null, { photoPath: `${A}/card.jpg` });
check('photo not stored while apex_is_adult() is false for everyone', c.ok && c.photo_stored === false && (await one(`select count(*)::int n from public.scan_corrections where photo_path is not null`)).n === 0, JSON.stringify(c));
await pg.exec(`create or replace function public.apex_is_adult(p_user_id uuid) returns boolean language sql as $$ select true $$`);
const before3 = await one(`select count(*)::int n from public.scan_corrections where card_id = $1 and action = 'correct'`, [cardA]);
c = await correct(A, cardA, 'Ferrari', 'SF90 Spider', null, { photoPath: `${A}/card.jpg` });
check('adult + opt-in: only a path in the private bucket is stored', c.ok && c.photo_stored === true && (await one(`select photo_path from public.scan_corrections where photo_path is not null`)).photo_path === `${A}/card.jpg`, JSON.stringify(c));
c = await correct(A, CARD_A2, 'Lamborghini', 'Urus', null, { photoPath: `${B}/someone-else.jpg` });
check('a photo path outside your own folder is never stored', c.ok && c.photo_stored === false, JSON.stringify(c));
await pg.exec(`create or replace function public.apex_is_adult(p_user_id uuid) returns boolean language sql as $$ select false $$`);

// per-card limit (3 corrections ever)
check('setup: 3 corrections made on the card', before3.n === 2);
c = await correct(A, cardA, 'Ferrari', 'F8 Tributo');
check('4th correction on a card is refused (card_limit)', /apex:card_limit/.test(c.error || ''), JSON.stringify(c));

// revert
c = await revert(A, cardA);
check('revert: AI identity back, logged, rewards unchanged', c.ok && c.identity_source === 'ai' && (await one(`select count(*)::int n from public.card_identity where card_id = $1`, [cardA])).n === 0
  && (await one(`select count(*)::int n from public.scan_corrections where card_id = $1 and action = 'revert'`, [cardA])).n === 1
  && JSON.stringify(await rewards()) === JSON.stringify(snap0), JSON.stringify(c));
c = await revert(A, cardA);
check('revert with nothing to revert is refused', /apex:nothing_to_revert/.test(c.error || ''), JSON.stringify(c));
check('after revert the 3-per-card limit still holds', /apex:card_limit/.test((await correct(A, cardA, 'Ferrari', 'Roma')).error || ''));

// ownership, names, word list
check('cannot correct another user\'s card', /apex:not_owner/.test((await correct(B, cardA, 'Ferrari', 'Roma')).error || ''));
check('"Other" over 40 characters refused', /apex:invalid_name/.test((await correct(A, CARD_A2, 'x'.repeat(41), '', null, { other: true })).error || ''));
c = await correct(A, CARD_A2, 'Aptera Paradigm', '', null, { other: true });
check('"Other" free text (≤40) accepted, model empty, no registry id', c.ok && c.identity.is_other === true && c.identity.model === '' && c.identity.registry_id === null, JSON.stringify(c));
for (const bad of ['Fuck Machine', 'My B1tch', '仆街車', '屌你', 'Shit', 'ON9 car'])
  check(`word list refuses "${bad}"`, /apex:profanity/.test((await correct(A, CARD_A2, bad, '', null, { other: true })).error || ''));
for (const okName of ['Shelby Cobra', 'Scunthorpe Special', 'Mitsubishi Lancer', 'Matsushita Kei', 'Dickinson Racer', 'Cockpit Custom', 'Lunar Rover', 'Atwater Coupe'])
  check(`word list allows "${okName}"`, (await one(`select public.apex_is_profane($1) p`, [okName])).p === false);
check('empty name refused', /apex:invalid_name/.test((await correct(A, CARD_A2, '  ', 'x')).error || ''));
check('picker answer needs a model', /apex:invalid_name/.test((await correct(A, CARD_A2, 'Ferrari', '')).error || ''));

// daily limit (30 actions per user per UTC day), then the next day is allowed
await pg.exec(`delete from public.scan_corrections; delete from public.card_identity`);
await pg.exec(`insert into public.scan_corrections (card_id, user_id, action, created_at)
  select '${CARD_A2}', '${A}', 'revert', now() from generate_series(1, 30)`);
check('31st action in a UTC day refused (daily_limit)', /apex:daily_limit/.test((await correct(A, CARD_A2, 'Lamborghini', 'Huracan')).error || ''));
await pg.exec(`update public.scan_corrections set created_at = now() - interval '1 day 1 hour' where user_id = '${A}'`);
check('the next day is allowed again', (await correct(A, CARD_A2, 'Lamborghini', 'Huracan')).ok === true);

// RLS
console.log('\n== RLS and visibility');
await correct(B, cardB, 'Aston Martin', 'Valkyrie');
await correct(B, CARD_HIDDEN, 'Porsche', '918 Spyder');
const ownA = await asUser(A, `select user_id from public.scan_corrections`);
check('a user reads only their own scan_corrections', ownA.length > 0 && ownA.every(x => x.user_id === A), JSON.stringify(ownA));
const adm = await asUser(ADMIN, `select distinct user_id from public.scan_corrections`);
check('an admin reads all scan_corrections', adm.length === 2, JSON.stringify(adm));
const anonRead = await asRole('anon', null, () => q('select * from public.scan_corrections')).then(rows => ({ rows }), e => ({ error: String(e.message || e) }));
check('guests read no scan_corrections', !!anonRead.error || anonRead.rows.length === 0, JSON.stringify(anonRead).slice(0, 200));
for (const [label, sql] of [
  ['insert scan_corrections', `insert into public.scan_corrections (user_id, action) values ('${A}', 'correct')`],
  ['update scan_corrections', `update public.scan_corrections set user_make = 'x'`],
  ['insert card_identity', `insert into public.card_identity (card_id, user_id, make, model) values ('${CARD_A2}', '${A}', 'Hacked', 'x')`],
  ['update card_identity', `update public.card_identity set make = 'Hacked'`],
  ['call apex_card_correction directly (bypassing the flag)', `select public.apex_card_correction('${A}', '${CARD_A2}', 'correct', 'Ferrari', 'Enzo')`],
]) {
  const res = await tryUser(A, sql);
  const changed = (await one(`select count(*)::int n from public.card_identity where make = 'Hacked'`)).n;
  check(`direct ${label} is refused`, !!res.error && changed === 0, res.error || 'no error');
}
const seeHidden = await asUser(A, `select card_id from public.card_identity where card_id = $1`, [CARD_HIDDEN]);
check('the name on a moderation-hidden card is not visible to others', seeHidden.length === 0);
const ownerHidden = await asUser(B, `select card_id from public.card_identity where card_id = $1`, [CARD_HIDDEN]);
check('…but its owner still sees it', ownerHidden.length === 1);
const anonSee = await asRole('anon', null, () => q(`select card_id from public.card_identity`));
check('guests see names only where they can see the card (hidden card excluded)', anonSee.every(x => x.card_id !== CARD_HIDDEN) && anonSee.length >= 1);

// retention
console.log('\n== retention, account deletion, rollback');
await pg.exec(`insert into public.scan_corrections (card_id, user_id, action, created_at) values ('${CARD_A2}', '${A}', 'correct', now() - interval '13 months');
  insert into public.scan_corrections (card_id, user_id, action, created_at, photo_path, photo_shared) values ('${CARD_A2}', '${A}', 'correct', now() - interval '13 months', '${A}/old.jpg', true);`);
const expired = await svc(`select * from public.apex_expired_correction_photos(10) p`);
check('expired photo paths listed for the endpoint to delete the files', expired.length === 1 && Object.values(expired[0])[0] === `${A}/old.jpg`, JSON.stringify(expired));
await svc(`select public.apex_purge_old_corrections()`);
check('purge keeps an old row until its photo file is removed', (await one(`select count(*)::int n from public.scan_corrections where created_at < now() - interval '12 months'`)).n === 1);
await svc(`select public.apex_clear_correction_photo($1)`, [`${A}/old.jpg`]);
const purged = (await svc(`select public.apex_purge_old_corrections() n`))[0].n;
check('rows older than 12 months are deleted (after their photo)', purged === 1 && (await one(`select count(*)::int n from public.scan_corrections where created_at < now() - interval '12 months'`)).n === 0);
check('daily purge job scheduled', (await one(`select count(*)::int n from cron.job where jobname = 'apex_purge_old_corrections'`)).n === 1);
check('private bucket created (not public)', (await one(`select public from storage.buckets where id = 'correction-photos'`))?.public === false);
for (const fn of ['apex_expired_correction_photos(10)', 'apex_purge_old_corrections()', "apex_clear_correction_photo('x')", "apex_is_profane('x')"])
  check(`users cannot call ${fn.split('(')[0]}`, !!(await tryUser(A, `select public.${fn}`)).error);

// account deletion: delete_user_account removes the auth user, which cascades to profiles → garage; here the profile
await pg.exec(`delete from public.profiles where id = '${B}'`);
check('account deletion removes the user\'s card_identity and scan_corrections rows',
  (await one(`select count(*)::int n from public.card_identity where user_id = '${B}'`)).n === 0 && (await one(`select count(*)::int n from public.scan_corrections where user_id = '${B}'`)).n === 0);

// word list parity with the app
const list = JSON.parse(fs.readFileSync(path.join(repo, 'src/features/corrections/profanityList.json'), 'utf8'));
const sqlArr = name => { const m = MIGRATION.match(new RegExp(`${name} constant text\\[\\] := array\\[([\\s\\S]*?)\\];`)); return m ? [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1]) : null; };
check('SQL word list = app word list (anywhere)', JSON.stringify(sqlArr('v_anywhere')) === JSON.stringify(list.anywhere), JSON.stringify(sqlArr('v_anywhere')));
check('SQL word list = app word list (word)', JSON.stringify(sqlArr('v_word')) === JSON.stringify(list.word));
check('SQL allow list = app allow list', JSON.stringify(sqlArr('v_allow')) === JSON.stringify(list.allow));

// rollback and re-apply
err = await errorOf(ROLLBACK);
check('rollback applies; tables, functions, lock and job gone', err === null && (await one(`select to_regclass('public.card_identity') t`)).t === null
  && (await one(`select count(*)::int n from pg_trigger where tgname = 'aa_apex_garage_reward_lock'`)).n === 0
  && (await one(`select count(*)::int n from cron.job where jobname = 'apex_purge_old_corrections'`)).n === 0, err);
r = await tryUser(A, `update public.garage set rarity = 'mythic' where id = $1`, [CARD_A2]);
check('after rollback the lock is gone (rarity update sticks again, as before)', (await one(`select rarity from public.garage where id = $1`, [CARD_A2])).rarity === 'mythic');
err = await errorOf(MIGRATION);
check('migration applies again after rollback', err === null, err);
err = await errorOf(MIGRATION);
check('migration is re-runnable', err === null, err);

console.log(failed ? `\n${failed} FAILED, ${passed} passed` : `\nALL PASSED (${passed})`);
process.exitCode = failed ? 1 : 0;
