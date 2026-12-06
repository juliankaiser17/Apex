// Offline SQL test for the A2 location-sharing migration (DECISIONS D20). No network, no Supabase: PGlite (a
// WebAssembly Postgres, devDependency approved by the owner 2026-11-20) with a small Supabase-like stub:
// roles anon / authenticated, auth.uid() from request.jwt.claims, Supabase's default grants, RLS, the real
// record_car_scan from docs/ui-migration/db/record_car_scan.sql (its helper functions stubbed), and a stub `cron`
// schema (PGlite has no pg_cron; the migration's "is pg_cron installed" test is pointed at that stub schema).
// Run: node scripts/ui-migration/test-location-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const db = path.join(repo, 'docs/ui-migration/db');
const read = rel => fs.readFileSync(path.join(db, rel), 'utf8');
const CRON_CHECK = "select 1 from pg_extension where extname = 'pg_cron'";
const noCron = sql => {
  if (sql.includes('pg_extension where extname')) {
    const out = sql.split(CRON_CHECK).join("select 1 from pg_namespace where nspname = 'cron'");
    if (out.includes("extname = 'pg_cron'")) throw new Error('pg_cron check not rewritten');
    return out;
  }
  return sql;
};

let passed = 0;
let failed = 0;
const results = [];
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else failed++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const LEGACY = '00000000-0000-4000-8000-0000000001e1';
const LEGACY_HIDDEN = '00000000-0000-4000-8000-0000000001e2';
const LEGACY_POST = '00000000-0000-4000-8000-0000000001e3';

const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
-- what Supabase does for every new table / function in public
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create function public.uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';

create table public.profiles (
  id uuid primary key, username text, xp integer not null default 0, level integer not null default 1,
  total_spots integer not null default 0, rarest_find text, updated_at timestamptz);
alter table public.profiles enable row level security;
create policy p_sel on public.profiles for select to anon, authenticated using (true);
create policy p_upd on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create table public.garage (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles (id) on delete cascade,
  make text not null, model text, year_estimate text, year text, color text, rarity text, card_number text unique,
  image_url text, horsepower integer, top_speed_kmh integer, city text, country text,
  latitude double precision, longitude double precision, xp_awarded integer, xp_earned integer, caption text,
  image_hash text, specs jsonb, is_minted boolean, body_style text, confidence numeric, notes text,
  scanned_at timestamptz not null default now());
alter table public.garage enable row level security;
create policy g_sel on public.garage for select to anon, authenticated using (true);
create policy g_ins on public.garage for insert to authenticated with check (user_id = auth.uid());
create policy g_upd on public.garage for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.posts (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles (id), car_id uuid,
  caption text, likes_count integer default 0, comments_count integer default 0, created_at timestamptz default now(),
  media_type text, media_url text, thumbnail_url text, updated_at timestamptz,
  visibility text not null default 'public', comment_policy text not null default 'everyone',
  allow_sharing boolean not null default true, show_location boolean not null default false,
  location_label text, location_precision text, location_visible_at timestamptz);
alter table public.posts enable row level security;
create policy po_sel on public.posts for select to anon, authenticated using (true);
create policy po_ins on public.posts for insert to authenticated with check (user_id = auth.uid());
create policy po_upd on public.posts for update to authenticated using (user_id = auth.uid());

-- record_car_scan's helpers and tables, as small stubs (the RPC itself is the real saved text)
create function public.derive_authoritative_rarity(text, text, text, double precision) returns text language sql as $$ select 'rare' $$;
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

insert into public.profiles (id, username) values ('${A}', 'fixture_a'), ('${B}', 'fixture_b');
`;

// Rows from before the migration: a spot with a (phone-blurred) point, a Hidden spot that still has one (B-14),
// and a post whose label already shows.
const LEGACY_ROWS = `
insert into public.garage (id, user_id, make, model, card_number, latitude, longitude, specs) values
  ('${LEGACY}', '${A}', 'Legacy', 'Shown', 'APX-L-1', 51.5, -0.12, '{"privacyLevel":"public_blurred"}'),
  ('${LEGACY_HIDDEN}', '${A}', 'Legacy', 'Hidden', 'APX-L-2', 51.51, -0.13, '{"privacyLevel":"no_hunt_private"}');
insert into public.posts (id, user_id, caption, show_location, location_label, location_precision, location_visible_at)
  values ('${LEGACY_POST}', '${A}', 'legacy', true, 'London', 'approx', now() - interval '1 day');
`;

const pg = new PGlite();
const q = async (sql, params) => (await pg.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
const errorOf = async sql => {
  try {
    await pg.exec(sql);
    return null;
  } catch (e) {
    // a file that stops inside its own begin; … commit; leaves the transaction open (as in the SQL editor,
    // which rolls back on error): close it
    await pg.exec('rollback').catch(() => undefined);
    return String(e.message || e);
  }
};
process.on('unhandledRejection', e => {
  console.error(`harness error: ${e?.message || e}${e?.query ? `\n  query: ${String(e.query).slice(0, 300)}` : ''}`);
  process.exit(2);
});
// Runs fn as that user (null = anon) in its own transaction: rolled back (reads) or committed (writes).
const asUser = async (id, fn, commit = false) => {
  await pg.exec('begin');
  let ok = false;
  try {
    await pg.exec(`set local role ${id ? 'authenticated' : 'anon'}`);
    await pg.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
      id ? JSON.stringify({ sub: id, role: 'authenticated' }) : '',
      id || '',
    ]);
    const r = await fn();
    ok = true;
    return r;
  } finally {
    await pg.exec(commit && ok ? 'commit' : 'rollback');
  }
};
const writeAs = (id, sql) => asUser(id, () => pg.exec(sql), true);
const dist = async (a, b, c, d) => Number((await one('select public.apex_distance_m($1,$2,$3,$4) as m', [a, b, c, d])).m);

await pg.exec(STUB);
await pg.exec(read('record_car_scan.sql'));
await pg.exec(LEGACY_ROWS);

// 1. The migration stops cleanly when something it needs is missing (here: the cron stand-in).
await pg.exec('alter schema cron rename to cron_off');
let err = await errorOf(noCron(read('migrations/2026-11-20_location_sharing.sql')));
check('migration stops with "nothing changed" when pg_cron is missing', /location_sharing migration stopped, nothing changed\. Missing:.*pg_cron/.test(err || ''), err);
check('…and really changed nothing', !(await one("select to_regclass('public.spot_locations') as t")).t);
await pg.exec('alter schema cron_off rename to cron');

// 2. Apply, twice (a second run must be harmless).
err = await errorOf(noCron(read('migrations/2026-11-20_location_sharing.sql')));
check('migration applies', err === null, err);
err = await errorOf(noCron(read('migrations/2026-11-20_location_sharing.sql')));
check('migration applies a second time without error', err === null, err);
check('one cron job, every minute', (await q("select schedule from cron.job where jobname = 'apex-publish-locations'")).map(r => r.schedule).join() === '* * * * *');
check('existing profiles default to approx', (await one(`select string_agg(distinct location_sharing, ',') as s from public.profiles`)).s === 'approx');
check('legacy spot kept its point (D19 C, before the optional file)', (await one(`select latitude from public.garage where id = '${LEGACY}'`)).latitude === 51.5);

// 3. The self-test, exactly as the owner will paste it.
const before = (await one('select count(*)::int as n from public.garage')).n;
err = await errorOf(read('checks/2026-11-20_location_sharing_selftest.sql'));
check('self-test: APEX SELF-TEST PASSED', /APEX SELF-TEST PASSED: 11 checks/.test(err || ''), err);
results.push(`      self-test said: ${err}`);
check('self-test reports the scan RPC (works in this stub)', /scan RPC works, its card has no coordinates/.test(err || ''), err);
check('self-test saved nothing', (await one('select count(*)::int as n from public.garage')).n === before && (await one('select count(*)::int as n from public.spot_locations')).n === 0);

// 3b. The self-test must be able to fail: a trigger that lets raw coordinates through is caught.
await pg.exec(`create or replace function public.apex_garage_location_guard() returns trigger language plpgsql as $$ begin return NEW; end $$`);
err = await errorOf(read('checks/2026-11-20_location_sharing_selftest.sql'));
check('self-test catches a leaking trigger (FAILED [T1])', /APEX SELF-TEST FAILED \[T1\]/.test(err || ''), err);
await pg.exec(`create or replace function public.apex_post_location_guard() returns trigger language plpgsql as $$ begin return NEW; end $$`);
err = await errorOf(noCron(read('migrations/2026-11-20_location_sharing.sql')));
check('re-applying the migration restores the triggers', err === null, err);
err = await errorOf(read('checks/2026-11-20_location_sharing_selftest.sql'));
check('self-test passes again after the restore', /APEX SELF-TEST PASSED/.test(err || ''), err);

// 4. Direct checks as other users (outside the self-test, through RLS and grants).
await pg.query(`select set_config('request.jwt.claims', $1, false), set_config('request.jwt.claim.sub', $2, false)`, [JSON.stringify({ sub: A }), A]);
const scan = await one(`select public.record_car_scan(p_make => 'Ferrari', p_model => 'F40', p_year_estimate => '1990', p_color => 'Red',
  p_image_url => '', p_latitude => 22.3027, p_longitude => 114.1772, p_image_hash => 'h_' || gen_random_uuid(), p_local_rarity_enabled => false) as r`);
await pg.query(`select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false)`);
const card = scan.r.card_id;
check('scan RPC still works and returns a card', !!card && scan.r.success === true, JSON.stringify(scan.r));
const seenByB = () => asUser(B, () => one(`select latitude, longitude from public.garage where id = '${card}'`));
check('B: no coordinates before the delay', (await seenByB()).latitude === null);
check('anon: no coordinates before the delay', (await asUser(null, () => one(`select latitude from public.garage where id = '${card}'`))).latitude === null);
check('B: cannot read spot_locations', (await asUser(B, () => one('select count(*)::int as n from public.spot_locations'))).n === 0);
check('anon: no access to spot_locations at all', /permission denied/.test((await asUser(null, () => errorOf('select * from public.spot_locations'))) || ''));
check('A: reads own true position', (await asUser(A, () => one(`select lat, lng from public.spot_locations where card_id = '${card}'`)))?.lat === 22.3027);
check('A: cannot write spot_locations', /permission denied/.test((await asUser(A, () => errorOf(`update public.spot_locations set publish_at = now() where card_id = '${card}'`))) || ''));
check('A: cannot call the publisher', /permission denied/.test((await asUser(A, () => errorOf('select public.apex_publish_due_locations()'))) || ''));
// the client's own garage upsert with the true point, as the store does it (B-14 path), through RLS
await writeAs(A, `insert into public.garage (id, user_id, make, card_number, latitude, longitude) values ('${card}', '${A}', 'Ferrari', 'x', 22.3027, 114.1772)
           on conflict (id) do update set latitude = excluded.latitude, longitude = excluded.longitude`);
check('client upsert as A: still no coordinates', (await seenByB()).latitude === null);
check('client upsert as A: the true position and public point unchanged', (await one(`select lat from public.spot_locations where card_id = '${card}'`)).lat === 22.3027);
// one minute later the job runs (simulated: the publish time is moved into the past)
await pg.exec(`update public.spot_locations set publish_at = now() - interval '1 second' where card_id = '${card}'`);
await pg.exec('select public.apex_publish_due_locations()');
const p1 = await seenByB();
const d1 = await dist(22.3027, 114.1772, p1.latitude, p1.longitude);
check('B after the delay: a point 800–2500 m away', d1 >= 799 && d1 <= 2501, `${d1} m`);
for (let i = 0; i < 3; i++) {
  await pg.exec('select public.apex_publish_due_locations()');
  await writeAs(A, `update public.garage set latitude = 22.3027, longitude = 114.1772, caption = 'again ${i}' where id = '${card}'`);
}
const p2 = await seenByB();
check('B: the same point every time (3 more publishes and writes)', p2.latitude === p1.latitude && p2.longitude === p1.longitude);

// Hidden on the spot itself, the way the store's upsert carries it
const hid = '00000000-0000-4000-8000-0000000000h1'.replace('h', 'a');
await writeAs(A, `insert into public.garage (id, user_id, make, card_number, latitude, longitude, specs)
           values ('${hid}', '${A}', 'Hidden', 'APX-H-1', 22.3, 114.17, '{"privacyLevel":"no_hunt_private"}')`);
await pg.exec(`update public.spot_locations set publish_at = now() - interval '1 hour' where card_id = '${hid}'`);
await pg.exec('select public.apex_publish_due_locations()');
check('Hidden spot: never any coordinates for B', (await asUser(B, () => one(`select latitude from public.garage where id = '${hid}'`))).latitude === null);
check('set_location_sharing as anon is refused', /permission denied|Sign in/.test((await asUser(null, () => errorOf("select public.set_location_sharing('hidden')"))) || ''));
check('set_location_sharing as A saves it', (await asUser(A, async () => { await pg.exec("select public.set_location_sharing('hidden')"); return one(`select location_sharing from public.profiles where id = '${A}'`); })).location_sharing === 'hidden');

// 5. Read-only checks from the apply guide all run.
const guide = fs.readFileSync(path.join(db, 'APPLY_location_sharing.md'), 'utf8');
const checksSql = guide.split('```sql')[1].split('```')[0];
err = await errorOf(checksSql);
check('apply guide: the read-only checks run', err === null, err);
const health = await one(checksSql.split('-- 7.')[1].split('-- 8.')[0].replace(/^[^\n]*\n/, '').replace(/--[^\n]*\n/g, ''));
check('health check: overdue / true point public / hidden with point / early point all 0',
  Number(health.overdue_spots) === 0 && Number(health.true_point_public) === 0 && Number(health.hidden_with_point) === 0 && Number(health.early_point) === 0, JSON.stringify(health));

const oneRowSql = guide.split('```sql')[2].split('```')[0];
const row = await one(oneRowSql);
check('apply guide: the one-row check runs and reads as expected',
  row.c2_rls === 'post_locations=true, spot_locations=true' && row.c4_grants === 'post_locations:authenticated:SELECT, spot_locations:authenticated:SELECT' &&
  row.c5_triggers === 'garage=O, posts=O' && row.c6_job === 'apex-publish-locations * * * * * active=true' &&
  Number(row.c7_true_point_public) === 0 && Number(row.c7_hidden_with_point) === 0 && Number(row.c7_early_point) === 0 &&
  Number(row.c8_legacy_hidden) === 1 && Number(row.c9_legacy_reversible) === 2, JSON.stringify(row));

// 6. The legacy files.
const legacyHiddenCount = async () => Number((await one(`select count(*) as n from public.garage g where to_jsonb(g) #>> '{specs,privacyLevel}' = 'no_hunt_private' and g.latitude is not null`)).n);
const reversibleCount = async () => Number((await one(`select count(*) as n from public.garage g where g.latitude is not null and not exists (select 1 from public.spot_locations s where s.card_id = g.id)`)).n);
check('before: 1 legacy Hidden spot with a point, 2 reversible legacy points', (await legacyHiddenCount()) === 1 && (await reversibleCount()) === 2);
err = await errorOf(read('migrations/2026-11-20_location_sharing_legacy_hidden.sql'));
check('legacy_hidden applies', err === null, err);
check('legacy_hidden: the old Hidden spot has no public point', (await legacyHiddenCount()) === 0 && (await one(`select mode from public.spot_locations where card_id = '${LEGACY_HIDDEN}'`))?.mode === 'hidden');
err = await errorOf(read('migrations/2026-11-20_location_sharing_legacy_reblur.sql'));
check('legacy_reblur applies', err === null, err);
const lg = await one(`select latitude, longitude from public.garage where id = '${LEGACY}'`);
const dl = await dist(51.5, -0.12, lg.latitude, lg.longitude);
check('legacy_reblur: the old point moved 800–2500 m, shown at once', dl >= 799 && dl <= 2501, `${dl} m`);
check('legacy_reblur: check 9 is 0 afterwards', (await reversibleCount()) === 0);
await pg.exec(`update public.garage set caption = 'touch' where id = '${LEGACY}'`);
const lg2 = await one(`select latitude, longitude from public.garage where id = '${LEGACY}'`);
check('legacy_reblur: the new point stays', lg2.latitude === lg.latitude && lg2.longitude === lg.longitude);
check('legacy post label kept', (await one(`select location_label from public.posts where id = '${LEGACY_POST}'`)).location_label === 'London');

// 7. Rollbacks, in the guide's order, then apply again.
for (const f of ['legacy_reblur_rollback', 'legacy_hidden_rollback', 'rollback']) {
  err = await errorOf(noCron(read(`migrations/2026-11-20_location_sharing_${f}.sql`)));
  check(`${f} runs`, err === null, err);
}
check('after the rollbacks: legacy points back as they were', (await one(`select latitude from public.garage where id = '${LEGACY}'`)).latitude === 51.5 && (await one(`select latitude from public.garage where id = '${LEGACY_HIDDEN}'`)).latitude === 51.51);
check('after the rollback: the scanned card shows its PUBLIC point, never the true one', (await one(`select latitude from public.garage where id = '${card}'`)).latitude === p1.latitude);
check('after the rollback: tables, job and column gone', !(await one("select to_regclass('public.spot_locations') as t")).t && (await q("select 1 from cron.job")).length === 0 && !(await q("select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'location_sharing'")).length);
err = await errorOf(noCron(read('migrations/2026-11-20_location_sharing.sql')));
check('the migration applies again after a rollback', err === null, err);

// 8. The live garage shape (owner's 22 columns, OPEN_QUESTIONS B-5): no image_hash / xp_awarded / caption, so the
//    real record_car_scan fails. The migration and the self-test must still work (the owner's first self-test run
//    on 2026-11-20 failed here: it used the RPC).
{
  const live = new PGlite();
  await live.exec(STUB);
  await live.exec('alter table public.garage drop column image_hash, drop column xp_awarded, drop column caption, drop column notes');
  const cols = (await live.query("select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = 'garage'")).rows[0].n;
  check('live shape: garage has the 22 live columns', cols === 22, `${cols}`);
  await live.exec(read('record_car_scan.sql'));
  await live.exec(LEGACY_ROWS);
  let e2 = null;
  try {
    await live.exec(noCron(read('migrations/2026-11-20_location_sharing.sql')));
  } catch (e) {
    e2 = String(e.message || e);
  }
  check('live shape: migration applies', e2 === null, e2);
  let msg = null;
  try {
    await live.exec(read('checks/2026-11-20_location_sharing_selftest.sql'));
  } catch (e) {
    msg = String(e.message || e);
  }
  check('live shape: self-test PASSED, 11 checks', /APEX SELF-TEST PASSED: 11 checks/.test(msg || ''), msg);
  check('live shape: self-test reports the broken scan RPC (B-5)', /scan RPC fails on its own.*image_hash/.test(msg || ''), msg);
  results.push(`      live-shape self-test said: ${msg}`);
  check('live shape: self-test saved nothing', (await live.query('select count(*)::int as n from public.spot_locations')).rows[0].n === 0);
  await live.close();
}

// 9. B-5: the record_car_scan columns migration (2026-11-21), on the live garage shape. Proposed in
//    proposals/PROTECTED_WINDOW_1.md; the owner applies it.
{
  const live = new PGlite();
  await live.exec(STUB);
  await live.exec('alter table public.garage drop column image_hash, drop column xp_awarded, drop column caption, drop column notes');
  await live.exec(read('record_car_scan.sql'));
  await live.exec(LEGACY_ROWS);
  const ex = async sql => {
    try {
      await live.exec(sql);
      return null;
    } catch (e) {
      await live.exec('rollback').catch(() => undefined);
      return String(e.message || e);
    }
  };
  const lone = async (sql, params) => (await live.query(sql, params)).rows[0];
  const B5 = read('migrations/2026-11-21_record_car_scan_columns.sql');
  const B5_ROLLBACK = read('migrations/2026-11-21_record_car_scan_columns_rollback.sql');
  const hasCol = async c => (await live.query(`select 1 from information_schema.columns where table_schema = 'public' and table_name = 'garage' and column_name = $1`, [c])).rows.length === 1;
  const scan = async (hash, lat = null, lng = null) => {
    await live.query(`select set_config('request.jwt.claims', $1, false), set_config('request.jwt.claim.sub', $2, false)`, [JSON.stringify({ sub: A }), A]);
    try {
      return (await lone(`select public.record_car_scan(p_make => 'Ferrari', p_model => 'F40', p_year_estimate => '1990', p_color => 'Red',
        p_image_url => '', p_latitude => $1, p_longitude => $2, p_image_hash => $3, p_local_rarity_enabled => false) as r`, [lat, lng, hash])).r;
    } finally {
      await live.query(`select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false)`);
    }
  };
  const asA = async sql => {
    await live.exec('begin');
    try {
      await live.exec('set local role authenticated');
      await live.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ sub: A }), A]);
      await live.exec(sql);
      await live.exec('commit');
    } catch (e) {
      await live.exec('rollback');
      throw e;
    }
  };

  let e = await ex(B5);
  check('B-5: stops with "nothing changed" before the location migration', /record_car_scan_columns migration stopped, nothing changed.*location_sharing/.test(e || '') && !(await hasCol('xp_awarded')), e);
  await live.exec(noCron(read('migrations/2026-11-20_location_sharing.sql')));
  await live.exec('alter table public.scan_receipts rename column image_hash to image_hash_renamed');
  e = await ex(B5);
  check('B-5: stops when something else the RPC needs is missing (scan_receipts.image_hash)', /scan_receipts\.image_hash/.test(e || '') && !(await hasCol('xp_awarded')), e);
  await live.exec('alter table public.scan_receipts rename column image_hash_renamed to image_hash');
  await live.exec(`alter table public.garage add column blocker text not null default 'x'; alter table public.garage alter column blocker drop default`);
  e = await ex(B5);
  check('B-5: stops when a NOT NULL garage column would block the RPC insert', /garage\.blocker \(NOT NULL/.test(e || ''), e);
  await live.exec('alter table public.garage drop column blocker');

  e = await scan('before_fix_hash_1').then(() => null, err => String(err.message || err));
  check('B-5: before the fix the RPC fails like the live database (image_hash)', /image_hash/.test(e || ''), e);

  e = await ex(B5);
  check('B-5: migration applies', e === null, e);
  e = await ex(B5);
  check('B-5: migration applies a second time without error', e === null, e);

  const xp0 = (await lone(`select xp from public.profiles where id = $1`, [A])).xp;
  const r1 = await scan('b5_hash_000000001'); // the scan-time call after window step 2: no position
  const c1 = r1?.card_id;
  check('B-5: the scan RPC works and returns a card', r1?.success === true && !!c1, JSON.stringify(r1));
  const row1 = await lone(`select latitude, xp_earned, xp_awarded, image_hash from public.garage where id = $1`, [c1]);
  check('B-5: the RPC row has no position and xp_earned = xp_awarded', row1.latitude === null && row1.xp_earned === row1.xp_awarded && row1.xp_awarded > 0 && row1.image_hash === 'b5_hash_000000001', JSON.stringify(row1));
  check('B-5: no owner-only row either (no position was sent)', (await lone(`select count(*)::int n from public.spot_locations where card_id = $1`, [c1])).n === 0);
  check('B-5: profile XP up once, receipt and ledger written', (await lone(`select xp from public.profiles where id = $1`, [A])).xp === xp0 + row1.xp_awarded
    && (await lone(`select count(*)::int n from public.scan_receipts where card_id = $1`, [c1])).n === 1
    && (await lone(`select count(*)::int n from public.economy_ledger where reference_id = $1`, [c1])).n === 1);

  // the save after the scan (window step 2): Approx. with the measured position, through RLS as user A
  await asA(`insert into public.garage (id, user_id, make, card_number, latitude, longitude, specs) values ('${c1}', '${A}', 'Ferrari', 'x', 22.3027, 114.1772, '{"locationSharing":"approx"}')
             on conflict (id) do update set latitude = excluded.latitude, longitude = excluded.longitude, specs = excluded.specs`);
  const s1 = await lone(`select lat, mode, published_at from public.spot_locations where card_id = $1`, [c1]);
  check('B-5 + save (Approx.): the position is kept owner-only, not shown yet', s1?.lat === 22.3027 && s1.mode === 'approx' && s1.published_at === null && (await lone(`select latitude from public.garage where id = $1`, [c1])).latitude === null, JSON.stringify(s1));

  // a Hidden save: no position sent, nothing stored, nothing shown
  const r2 = await scan('b5_hash_000000002');
  await asA(`insert into public.garage (id, user_id, make, card_number, latitude, longitude, specs) values ('${r2.card_id}', '${A}', 'Ferrari', 'y', null, null, '{"locationSharing":"hidden","privacyLevel":"no_hunt_private"}')
             on conflict (id) do update set latitude = excluded.latitude, longitude = excluded.longitude, specs = excluded.specs`);
  check('B-5 + save (Hidden): no position anywhere', (await lone(`select count(*)::int n from public.spot_locations where card_id = $1`, [r2.card_id])).n === 0 && (await lone(`select latitude from public.garage where id = $1`, [r2.card_id])).latitude === null);

  // the same photo again within 24 hours
  const cards = (await lone(`select count(*)::int n from public.garage`)).n;
  const r3 = await scan('b5_hash_000000001');
  check('B-5: the same image hash within 24 hours is a duplicate and writes nothing', r3?.success === false && r3?.duplicate === true && (await lone(`select count(*)::int n from public.garage`)).n === cards, JSON.stringify(r3));

  // an old app version still sends the position at scan time: kept owner-only, published only as the ring point
  const r4 = await scan('b5_hash_000000004', 22.3027, 114.1772);
  const s4 = await lone(`select lat, public_lat, public_lng from public.spot_locations where card_id = $1`, [r4.card_id]);
  check('B-5, old app version (position at scan time): owner-only, nothing public yet', s4?.lat === 22.3027 && (await lone(`select latitude from public.garage where id = $1`, [r4.card_id])).latitude === null, JSON.stringify(s4));

  let msg = await ex(read('checks/2026-11-20_location_sharing_selftest.sql'));
  check('B-5: location self-test passes and reports the RPC working', /APEX SELF-TEST PASSED: 11 checks.*scan RPC works, its card has no coordinates/.test(msg || ''), msg);

  e = await ex(B5_ROLLBACK);
  check('B-5: rollback runs', e === null, e);
  check('B-5: rollback removed the columns and the trigger', !(await hasCol('xp_awarded')) && !(await hasCol('image_hash')) && !(await live.query(`select 1 from pg_trigger where tgname = 'apex_garage_xp_compat'`)).rows.length);
  msg = await ex(read('checks/2026-11-20_location_sharing_selftest.sql'));
  check('B-5: after the rollback the location rules still hold and the RPC fails as before', /APEX SELF-TEST PASSED: 11 checks.*fails on its own.*image_hash/.test(msg || ''), msg);
  await live.close();
}

// 10. record_car_scan uuid fix (2026-12-06, protected window for record_car_scan: one call only). Supabase keeps
//     uuid_generate_v4() in the `extensions` schema; the RPC's search_path is public, pg_temp, so after B-5 the live
//     RPC failed with "function uuid_generate_v4() does not exist" (owner's self-test, 2026-12-06).
{
  const SUPABASE_UUID = `create schema extensions;
create function extensions.uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';
set search_path = public, extensions;`;
  const STUB_LINE = "create function public.uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';";
  if (!STUB.includes(STUB_LINE)) throw new Error('uuid stub line not found');
  const live = new PGlite();
  await live.exec(STUB.replace(STUB_LINE, SUPABASE_UUID));
  await live.exec('alter table public.garage drop column image_hash, drop column xp_awarded, drop column caption, drop column notes');
  await live.exec(read('record_car_scan.sql'));
  await live.exec(LEGACY_ROWS);
  await live.exec(noCron(read('migrations/2026-11-20_location_sharing.sql')));
  await live.exec(read('migrations/2026-11-21_record_car_scan_columns.sql'));
  const ex = async sql => {
    try {
      await live.exec(sql);
      return null;
    } catch (e) {
      await live.exec('rollback').catch(() => undefined);
      return String(e.message || e);
    }
  };
  const lone = async (sql, params) => (await live.query(sql, params)).rows[0];
  const scan = async hash => {
    await live.query(`select set_config('request.jwt.claims', $1, false), set_config('request.jwt.claim.sub', $2, false)`, [JSON.stringify({ sub: A }), A]);
    try {
      return (await lone(`select public.record_car_scan(p_make => 'Ferrari', p_model => 'F40', p_year_estimate => '1990', p_color => 'Red',
        p_image_url => '', p_image_hash => $1, p_local_rarity_enabled => false) as r`, [hash])).r;
    } finally {
      await live.query(`select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false)`);
    }
  };
  const SIG = 'public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)';
  const meta = async () => lone(`select p.proacl::text acl, array_to_string(p.proconfig, ',') cfg, p.prosecdef sd, pg_get_userbyid(p.proowner) own,
      md5(replace(replace(p.prosrc, E'\\r', ''), 'gen_random_uuid()', 'uuid_generate_v4()')) src_md5,
      (length(p.prosrc) - length(replace(p.prosrc, 'gen_random_uuid()', ''))) / length('gen_random_uuid()') gen_calls,
      (length(p.prosrc) - length(replace(p.prosrc, 'uuid_generate_v4()', ''))) / length('uuid_generate_v4()') v4_calls
    from pg_proc p where p.oid = to_regprocedure('${SIG}')`);
  const FIX = read('migrations/2026-12-06_record_car_scan_uuid_fix.sql');
  const FIX_ROLLBACK = read('migrations/2026-12-06_record_car_scan_uuid_fix_rollback.sql');
  const SELFTEST = read('checks/2026-11-20_location_sharing_selftest.sql');

  let e = await scan('uuid_hash_000000001').then(() => null, err => String(err.message || err));
  check('uuid fix: with Supabase\'s extensions schema the RPC fails like live (uuid_generate_v4 does not exist)', /function uuid_generate_v4\(\) does not exist/.test(e || ''), e);
  let msg = await ex(SELFTEST);
  check('uuid fix: self-test before the fix says exactly what the owner saw', /APEX SELF-TEST PASSED: 11 checks.*scan RPC fails on its own, before the location step \(B-5\): function uuid_generate_v4\(\) does not exist/.test(msg || ''), msg);
  results.push(`      before the uuid fix the self-test said: ${msg}`);
  const m0 = await meta();
  check('uuid fix: the saved copy has one uuid_generate_v4() call, body md5 = live (d298d6eb...)', m0.v4_calls === 1 && m0.gen_calls === 0 && m0.src_md5 === 'd298d6ebc5d57618bab7226875c6f1d8', JSON.stringify(m0));

  // a live body that is not the saved copy: stop, nothing changed
  await live.exec(read('record_car_scan.sql').replace('Zero XP awarded.', 'Zero XP awarded!'));
  e = await ex(FIX);
  check('uuid fix: stops with "nothing changed" when the live body differs from the saved copy', /stopped, nothing changed: the live record_car_scan differs/.test(e || '') && (await meta()).v4_calls === 1, e);
  await live.exec(read('record_car_scan.sql'));

  e = await ex(FIX);
  check('uuid fix: migration applies', e === null, e);
  e = await ex(FIX);
  check('uuid fix: migration applies a second time without error', e === null, e);
  const m1 = await meta();
  check('uuid fix: only the one call changed (body = live copy with gen_random_uuid), one gen_random_uuid, no uuid_generate_v4', m1.src_md5 === m0.src_md5 && m1.gen_calls === 1 && m1.v4_calls === 0, JSON.stringify(m1));
  check('uuid fix: same grants, search_path, SECURITY DEFINER and owner', m1.acl === m0.acl && m1.cfg === m0.cfg && m1.sd === true && m1.own === m0.own, `${JSON.stringify(m0)} -> ${JSON.stringify(m1)}`);

  const xp0 = (await lone(`select xp from public.profiles where id = $1`, [A])).xp;
  const r1 = await scan('uuid_hash_000000002');
  check('uuid fix: the RPC works and returns a card', r1?.success === true && !!r1.card_id, JSON.stringify(r1));
  const row1 = await lone(`select latitude, xp_awarded from public.garage where id = $1`, [r1.card_id]);
  check('uuid fix: card has no position, profile XP up once, receipt and ledger written', row1.latitude === null && row1.xp_awarded > 0
    && (await lone(`select xp from public.profiles where id = $1`, [A])).xp === xp0 + row1.xp_awarded
    && (await lone(`select count(*)::int n from public.scan_receipts where card_id = $1`, [r1.card_id])).n === 1
    && (await lone(`select count(*)::int n from public.economy_ledger where reference_id = $1 and reason = 'car_scan'`, [r1.card_id])).n === 1, JSON.stringify(row1));
  const r2 = await scan('uuid_hash_000000002');
  check('uuid fix: the same photo within 24 hours is still a duplicate (0 XP)', r2?.success === false && r2?.duplicate === true, JSON.stringify(r2));
  msg = await ex(SELFTEST);
  check('uuid fix: self-test passes and reports the RPC working', /APEX SELF-TEST PASSED: 11 checks.*scan RPC works, its card has no coordinates/.test(msg || ''), msg);
  results.push(`      after the uuid fix the self-test said: ${msg}`);

  e = await ex(FIX_ROLLBACK);
  check('uuid fix: rollback runs', e === null, e);
  const m2 = await meta();
  check('uuid fix: rollback restores the saved copy exactly (one uuid_generate_v4, same grants)', m2.v4_calls === 1 && m2.gen_calls === 0 && m2.src_md5 === m0.src_md5 && m2.acl === m0.acl, JSON.stringify(m2));
  e = await scan('uuid_hash_000000003').then(() => null, err => String(err.message || err));
  check('uuid fix: after the rollback the RPC fails as before; the card written meanwhile stays', /uuid_generate_v4\(\) does not exist/.test(e || '') && (await lone(`select count(*)::int n from public.garage where id = $1`, [r1.card_id])).n === 1, e);
  e = await ex(FIX);
  check('uuid fix: applies again after the rollback', e === null && (await scan('uuid_hash_000000004'))?.success === true, e);
  await live.close();
}

console.log(results.join('\n'));
console.log(`\n${passed}/${passed + failed} location SQL tests passed (PGlite ${(await one('select version() as v')).v.split(' ').slice(0, 2).join(' ')})`);
process.exit(failed ? 1 : 0);
