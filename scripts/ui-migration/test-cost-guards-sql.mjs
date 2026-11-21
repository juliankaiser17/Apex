// Offline SQL test for the A3 cost-guards migration (DECISIONS D24). No network, no Supabase: PGlite (WebAssembly
// Postgres, devDependency approved 2026-11-20) with a small Supabase-like stub: roles anon / authenticated /
// service_role, auth.uid() from request.jwt.claims, Supabase's default grants, RLS, a storage.objects stand-in with
// the live bucket policies, and a cron stand-in.
// Run: node scripts/ui-migration/test-cost-guards-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db', rel), 'utf8');
const MIGRATION = 'migrations/2026-11-21_cost_guards.sql';
const ROLLBACK = 'migrations/2026-11-21_cost_guards_rollback.sql';
// PGlite has no pg_cron: the stand-in lives in a schema called cron, so point the extension check at the schema.
const noCron = sql =>
  sql.split("select 1 from pg_extension where extname = 'pg_cron'").join("select 1 from pg_namespace where nspname = 'cron'");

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
const C = '00000000-0000-4000-8000-00000000000c';
const POST = '00000000-0000-4000-8000-0000000000f1';

const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
create function auth.role() returns text language sql stable as $$
  select coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), 'anon') $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- the live profiles columns (2026-11-21)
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
create policy p_del on public.profiles for delete using (auth.uid() = id); -- live: "Users can delete own profile."

create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid not null, caption text,
  media_url text, thumbnail_url text, created_at timestamptz default now());
alter table public.posts enable row level security;
create policy po_sel on public.posts for select using (true);
create policy po_ins on public.posts for insert with check (auth.uid() = user_id);
create table public.post_media (id uuid primary key default gen_random_uuid(), post_id uuid, media_url text, thumbnail_url text);
alter table public.post_media enable row level security;
create table public.post_comments (id uuid primary key default gen_random_uuid(), post_id uuid, user_id uuid, content text);
alter table public.post_comments enable row level security;
create policy pc_ins on public.post_comments for insert with check (auth.uid() = user_id);
create table public.messages (id uuid primary key default gen_random_uuid(), conversation_id uuid, sender_id uuid, content text);
alter table public.messages enable row level security;
create policy m_ins on public.messages for insert with check (auth.uid() = sender_id);
create table public.follows (follower_id uuid, following_id uuid, primary key (follower_id, following_id));
alter table public.follows enable row level security;
create policy f_ins on public.follows for insert with check (auth.uid() = follower_id);
create table public.friend_requests (id uuid primary key default gen_random_uuid(), sender_id uuid, receiver_id uuid, status text);
alter table public.friend_requests enable row level security;
create policy fr_ins on public.friend_requests for insert with check (auth.uid() = sender_id);
create table public.reports (id uuid primary key default gen_random_uuid(), reporter_id uuid, target_id text, reason text);
alter table public.reports enable row level security;
create policy r_ins on public.reports for insert with check (auth.uid() = reporter_id);
create table public.garage (id uuid primary key default gen_random_uuid(), user_id uuid, make text, image_url text);
alter table public.garage enable row level security;
create policy g_ins on public.garage for insert with check (auth.uid() = user_id);
create policy g_upd on public.garage for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy g_sel on public.garage for select using (true);

-- storage stand-in: the live columns used and the live social-media policies
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid,
  owner_id text, created_at timestamptz default now(), metadata jsonb, version text, unique (bucket_id, name));
alter table storage.objects enable row level security;
grant all on storage.objects to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create policy "Authenticated users can upload to own directory." on storage.objects for insert
  with check ((bucket_id = 'social-media') and (auth.role() = 'authenticated') and ((storage.foldername(name))[1] = (auth.uid())::text));
create policy "Users can update own uploaded media." on storage.objects for update
  using ((bucket_id = 'social-media') and ((auth.uid())::text = (storage.foldername(name))[1]));
create policy "Public media is readable by everyone." on storage.objects for select using (bucket_id = 'social-media');

-- pg_cron stand-in
create schema cron;
create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (p_name, p_schedule, p_command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(p_name text) returns boolean language sql as $$
  with d as (delete from cron.job where jobname = p_name returning 1) select exists (select 1 from d) $$;

insert into public.profiles (id, username, xp, level, coins) values ('${A}', 'fixture_a', 120, 3, 80), ('${B}', 'fixture_b', 0, 1, 50);
`;

const pg = new PGlite();
const q = async (sql, params) => (await pg.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
const errorOf = async sql => {
  try {
    await pg.exec(sql);
    return null;
  } catch (e) {
    await pg.exec('rollback').catch(() => undefined);
    return String(e.message || e);
  }
};
process.on('unhandledRejection', e => {
  console.error(`harness error: ${e?.message || e}`);
  process.exit(2);
});

/** Runs fn as a role ('anon' | 'authenticated' | 'service_role') in its own transaction; commits when asked. */
const as = async (role, sub, fn, { commit = false, ip = null } = {}) => {
  await pg.exec('begin');
  let ok = false;
  try {
    await pg.exec(`set local role ${role}`);
    await pg.query(`select set_config('request.jwt.claims', $1, true), set_config('request.headers', $2, true)`, [
      JSON.stringify(sub ? { sub, role } : { role }),
      ip ? JSON.stringify({ 'x-forwarded-for': ip }) : '', // raw header: "client-supplied, …, added by the proxy"
    ]);
    const r = await fn();
    ok = true;
    return r;
  } finally {
    await pg.exec(commit && ok ? 'commit' : 'rollback');
  }
};
/** One statement as that caller, committed; returns null or the error (message + SQLSTATE). */
const tryAs = async (role, sub, sql, opts = {}) => {
  try {
    await as(role, sub, () => pg.exec(sql), { commit: true, ...opts });
    return null;
  } catch (e) {
    return { message: String(e.message || e), code: e.code || '', detail: e.detail || '' };
  }
};
// consume_scan_quota(user, client_ip, free, pro, global, guest_ip, guest_pool, ip_cap); defaults = window 2's env defaults.
const CAPS = { free: 10, pro: 30, global: 500, guestIp: 3, guestPool: 100, ip: 100 };
const quota = (uid, caps = {}, ip = '198.51.100.20') => {
  const c = { ...CAPS, ...caps };
  return as('service_role', null, () => one('select public.consume_scan_quota($1, $2, $3, $4, $5, $6, $7, $8) as r',
    [uid, ip, c.free, c.pro, c.global, c.guestIp, c.guestPool, c.ip]), { commit: true }).then(r => r.r);
};
const hitsOf = async bucket => (await one('select coalesce(sum(hits), 0)::int as n from public.apex_rate_counters where bucket = $1', [bucket])).n;

await pg.exec(STUB);

// 1. Apply, twice.
let err = await errorOf(noCron(read(MIGRATION)));
check('migration applies', err === null, err);
err = await errorOf(noCron(read(MIGRATION)));
check('migration applies a second time without error', err === null, err);
check('one prune job, daily', (await q("select schedule from cron.job where jobname = 'apex_rate_counters_prune'")).map(r => r.schedule).join() === '17 3 * * *');

// 2. Nothing new is callable or readable by the app.
for (const [fn, args] of [
  ['check_and_consume_rate_limit', "'x', 1, 60"],
  ['consume_scan_quota', `'${A}', '198.51.100.1', 10, 30, 500, 3, 100, 100`],
  ['apex_rate_hit', "'x', 1, 60"],
  ['apex_orphan_media_report', ''],
]) {
  for (const role of ['anon', 'authenticated']) {
    const e = await tryAs(role, role === 'anon' ? null : A, `select public.${fn}(${args})`);
    check(`${role} cannot call ${fn}`, e && /permission denied/.test(e.message), e?.message);
  }
}
for (const role of ['anon', 'authenticated']) {
  const e = await tryAs(role, role === 'anon' ? null : A, 'select * from public.apex_rate_counters');
  check(`${role} cannot read the counters`, e && /permission denied/.test(e.message), e?.message);
}

// 3. check_and_consume_rate_limit (the function /api/analyze already calls).
const rl = (id, max, win) =>
  as('service_role', null, () => one('select public.check_and_consume_rate_limit($1, $2, $3) as r', [id, max, win]), { commit: true }).then(r => r.r);
const tiers = [];
for (let i = 0; i < 4; i++) tiers.push(await rl('user:abc:minute', 3, 60));
check('rate limit: 3 allowed, the 4th refused', tiers.map(t => t.allowed).join() === 'true,true,true,false', JSON.stringify(tiers));
check('rate limit: remaining counts down to 0', tiers.map(t => t.remaining).join() === '2,1,0,0', JSON.stringify(tiers));
check('rate limit: reset within the window', tiers.every(t => t.reset_seconds >= 1 && t.reset_seconds <= 60));
check('rate limit: another key is independent', (await rl('user:other:minute', 3, 60)).allowed === true);
const idem = [await rl('idem:v2:key-1', 1, 3600), await rl('idem:v2:key-1', 1, 3600)];
check('idempotency key: second use refused', idem[0].allowed === true && idem[1].allowed === false);
check('rate limit: empty identifier refused', (await rl('', 3, 60)).allowed === false);
await pg.exec("update public.apex_rate_counters set window_start = window_start - interval '2 minutes' where bucket = 'rl:user:abc:minute'");
check('rate limit: a new window starts again', (await rl('user:abc:minute', 3, 60)).allowed === true);

// 4. consume_scan_quota: per-user daily cap, Pro cap, global budget. Today's count lives in apex_scan_usage and Pro in
// apex_entitlements (review fix 8), never in the world-readable profiles row.
const setUsage = (uid, used, daysAgo = 0) => pg.exec(`insert into public.apex_scan_usage (user_id, day, used)
  values ('${uid}', (now() at time zone 'utc')::date - ${daysAgo}, ${used})
  on conflict (user_id) do update set day = excluded.day, used = excluded.used`);
const usedOf = async uid => (await one(`select coalesce((select used from public.apex_scan_usage where user_id = '${uid}'), 0)::int as n`)).n;
const setPro = (uid, isPro, expires) => pg.exec(`insert into public.apex_entitlements (user_id, is_pro, pro_expires_at)
  values ('${uid}', ${isPro}, ${expires}) on conflict (user_id) do update set is_pro = excluded.is_pro, pro_expires_at = excluded.pro_expires_at`);
const resetUsage = () => pg.exec(`delete from public.apex_scan_usage where user_id in ('${A}', '${B}'); delete from public.apex_entitlements`);
const free = [];
for (let i = 0; i < 11; i++) free.push(await quota(A));
check('free cap: 10 scans allowed', free.slice(0, 10).every(r => r.allowed === true), JSON.stringify(free[9]));
check('free cap: the 11th refused with USER_DAILY_LIMIT_EXCEEDED', free[10].allowed === false && free[10].code === 'USER_DAILY_LIMIT_EXCEEDED' && free[10].cap === 10, JSON.stringify(free[10]));
check('free cap: remaining counts down', free[0].remaining === 9 && free[9].remaining === 0);
const ua = await one(`select used, day = (now() at time zone 'utc')::date as today from public.apex_scan_usage where user_id = '${A}'`);
check('fix 8: the counter is kept in apex_scan_usage (10, today)', ua.used === 10 && ua.today === true, JSON.stringify(ua));
check('fix 8: …and nothing is written to the world-readable profiles row', (await one(`select daily_scans_count from public.profiles where id = '${A}'`)).daily_scans_count === 0);
for (const role of ['anon', 'authenticated']) {
  const e1 = await tryAs(role, role === 'anon' ? null : A, 'select * from public.apex_scan_usage');
  check(`fix 8: ${role} cannot read anyone's scan count (even their own)`, e1 && /permission denied/.test(e1.message), e1?.message);
}
await setUsage(A, 10, 1);
const fresh = await quota(A);
check("yesterday's count does not carry over (a new UTC day starts at 1)", fresh.allowed === true && fresh.used === 1, JSON.stringify(fresh));
check('without an entitlement row nobody is Pro', fresh.is_pro === false);

// Apex Pro from apex_entitlements (written by the webhook in Part C): a Pro user gets 30.
await setPro(A, true, "now() + interval '20 days'");
await setUsage(A, 10);
const pro = await quota(A);
check('Pro: the 11th scan is allowed (cap 30)', pro.allowed === true && pro.cap === 30 && pro.is_pro === true, JSON.stringify(pro));
await setUsage(A, 30);
check('Pro: the 31st refused', (await quota(A)).code === 'USER_DAILY_LIMIT_EXCEEDED');
await setPro(A, true, "now() - interval '1 minute'");
await setUsage(A, 10);
const expired = await quota(A);
check('expired Pro falls back to the free cap', expired.allowed === false && expired.cap === 10 && expired.is_pro === false, JSON.stringify(expired));
await setPro(A, true, 'null');
check('is_pro without an expiry date is not Pro', (await quota(A)).is_pro === false);
await setPro(B, true, "now() + interval '5 days'");
err = await tryAs('authenticated', A, `insert into public.apex_entitlements (user_id, is_pro, pro_expires_at) values ('${C}', true, now() + interval '1 year')`);
check('fix 8: the app cannot write an entitlement (no fake Pro)', !!err && /permission denied/.test(err.message), err?.message);
err = await tryAs('authenticated', A, `update public.apex_entitlements set is_pro = true, pro_expires_at = now() + interval '1 year' where user_id = '${A}'`);
check('fix 8: …nor change its own', !!err && /permission denied/.test(err.message), err?.message);
const ownEnt = await as('authenticated', A, () => q('select user_id from public.apex_entitlements'));
check("fix 8: a user reads only their own entitlement (not who else pays, or until when)", ownEnt.length === 1 && ownEnt[0].user_id === A, JSON.stringify(ownEnt));
check('fix 8: anon reads no entitlement', !!(await tryAs('anon', null, 'select * from public.apex_entitlements')) || (await as('anon', null, () => q('select * from public.apex_entitlements'))).length === 0);
const badges = await as('anon', null, () => q(`select * from public.apex_pro_active(array['${A}', '${B}', '${C}']::uuid[]) as id`));
check('fix 8: apex_pro_active says only who is Pro now (B), callable by anyone', badges.length === 1 && badges[0].id === B && Object.keys(badges[0]).length === 1, JSON.stringify(badges));

// Global budget (a fresh day counter: reset the scan buckets for this check).
await pg.exec("delete from public.apex_rate_counters where bucket like 'scan_%'");
await resetUsage();
const g = [await quota(A, { global: 3 }), await quota(B, { global: 3 }), await quota(null, { global: 3 }, '203.0.113.50'), await quota(B, { global: 3 })];
check('global budget: 3 scans across users and guests, the 4th refused', g.map(r => r.allowed).join() === 'true,true,true,false' && g[3].code === 'GLOBAL_BUDGET_EXHAUSTED', JSON.stringify(g[3]));
check('a refused-by-budget scan is not counted for the user', (await usedOf(B)) === 1);
check('a guest scan has no user cap', g[2].cap === null && g[2].allowed === true);
check('unknown user: PROFILE_NOT_FOUND', (await quota(C)).code === 'PROFILE_NOT_FOUND');
err = await errorOf(`set role service_role; select public.consume_scan_quota('${A}', '1.2.3.4', null, 30, 500, 3, 100, 100); reset role;`);
await pg.exec('reset role').catch(() => undefined);
check('missing caps raise an error (caller fails closed)', /caps must be given/.test(err || ''), err);

// 4b. Guests and budget starvation (review fix 2, DECISIONS D26).
await pg.exec("delete from public.apex_rate_counters where bucket like 'scan_%'");
await resetUsage();
check('guest without an IP is refused (fails closed)', (await quota(null, {}, null)).code === 'CLIENT_IP_UNKNOWN');
const guests = [];
for (let i = 0; i < 4; i++) guests.push(await quota(null, {}, '203.0.113.7'));
check('guest: 3 scans a day per IP, the 4th refused', guests.map(r => r.allowed).join() === 'true,true,true,false' && guests[3].code === 'GUEST_DAILY_LIMIT_EXCEEDED', JSON.stringify(guests[3]));
check('guest: another IP has its own 3', (await quota(null, {}, '203.0.113.8')).allowed === true);
await setUsage(A, 10);
check('capped user, signed in: refused', (await quota(A, {}, '203.0.113.9')).code === 'USER_DAILY_LIMIT_EXCEEDED');
const dropped = [];
for (let i = 0; i < 4; i++) dropped.push(await quota(null, {}, '203.0.113.9'));
check('capped user without the sign-in token: only the guest allowance (3), then refused',
  dropped.filter(r => r.allowed).length === 3 && dropped[3].code === 'GUEST_DAILY_LIMIT_EXCEEDED', JSON.stringify(dropped.map(r => r.code || 'ok')));
await pg.exec("delete from public.apex_rate_counters where bucket like 'scan_%'");
await resetUsage();
const pool = [];
for (let i = 0; i < 6; i++) pool.push(await quota(null, { global: 10, guestPool: 4 }, `192.0.2.${i + 1}`));
check('guest pool: 4 guest scans a day in total (6 different IPs), then GUEST_BUDGET_EXHAUSTED',
  pool.filter(r => r.allowed).length === 4 && pool[5].code === 'GUEST_BUDGET_EXHAUSTED', JSON.stringify(pool.map(r => r.code || 'ok')));
const signedIn = [];
for (let i = 0; i < 6; i++) signedIn.push(await quota(i % 2 ? A : B, { global: 10, guestPool: 4 }, `192.0.2.${101 + i}`));
check('guests cannot drain the budget: signed-in users still get the other 6 of 10', signedIn.every(r => r.allowed === true), JSON.stringify(signedIn.map(r => r.code || 'ok')));
check('then the global budget is spent', (await quota(B, { global: 10, guestPool: 4 }, '192.0.2.200')).code === 'GLOBAL_BUDGET_EXHAUSTED');
check('refused scans count nowhere (global 10, guest pool 4)', (await hitsOf('scan_global')) === 10 && (await hitsOf('scan_guest_pool')) === 4,
  `${await hitsOf('scan_global')} / ${await hitsOf('scan_guest_pool')}`);
await pg.exec("delete from public.apex_rate_counters where bucket like 'scan_%'");
await resetUsage();
const oneIp = [];
for (let i = 0; i < 6; i++) oneIp.push(await quota(i % 2 ? A : B, { ip: 5 }, '198.51.100.99'));
check('per IP: 5 scans a day across accounts, the 6th refused', oneIp.filter(r => r.allowed).length === 5 && oneIp[5].code === 'IP_DAILY_LIMIT_EXCEEDED', JSON.stringify(oneIp.map(r => r.code || 'ok')));
check('per IP: the refused scan is not counted for its user', (await usedOf(A)) + (await usedOf(B)) === 5);
await pg.exec("delete from public.apex_rate_counters where bucket like 'scan_%'");
await resetUsage();

// 5. Profile guard.
await pg.exec(`update public.profiles set xp = 120, level = 3, coins = 80, daily_scans_count = 7 where id = '${A}'`);
err = await tryAs('authenticated', A, `update public.profiles set xp = 999999, level = 99, coins = 1e6, total_spots = 500, rarest_find = 'mythic',
  daily_scans_count = 0, daily_scans_reset_at = now(),
  latitude = 51.5, longitude = -0.1, location_sharing = 'hidden', display_name = 'New Name', city = 'Leeds' where id = '${A}'`);
const ga = await one(`select * from public.profiles where id = '${A}'`);
check('guard: the app write itself succeeds (no error)', err === null, err?.message);
check('guard: xp, level, coins, spots, rarest find unchanged', ga.xp === 120 && ga.level === 3 && ga.coins === 80 && ga.total_spots === 0 && ga.rarest_find === null, JSON.stringify(ga));
check('guard: the old scan counter column cannot be changed by the app', ga.daily_scans_count === 7);
check('guard: coordinates and location_sharing unchanged', ga.latitude === 0 && ga.longitude === 0 && ga.location_sharing === 'approx');
check('guard: the editable fields do change', ga.display_name === 'New Name' && ga.city === 'Leeds');
err = await tryAs('authenticated', C, `insert into public.profiles (id, username, xp, level, coins, daily_scans_count) values ('${C}', 'new_c', 5000, 40, 99999, -50)`);
const gc = await one(`select * from public.profiles where id = '${C}'`);
check('guard: an app insert gets safe start values', err === null && gc && gc.xp === 0 && gc.level === 1 && gc.coins === 50 && gc.daily_scans_count === 0 && gc.username === 'new_c', err?.message || JSON.stringify(gc));
err = await tryAs('authenticated', C, `insert into public.profiles (id, username, xp) values ('${C}', 'renamed_c', 777) on conflict (id) do update set username = excluded.username, xp = excluded.xp`);
const gc2 = await one(`select username, xp from public.profiles where id = '${C}'`);
check('guard: an app upsert changes the name, not the xp', err === null && gc2.username === 'renamed_c' && gc2.xp === 0, err?.message || JSON.stringify(gc2));
err = await tryAs('service_role', null, `update public.profiles set xp = 4321 where id = '${A}'`);
check('guard: the service role (missions, webhook) can write stats', err === null && (await one(`select xp from public.profiles where id = '${A}'`)).xp === 4321, err?.message);
await pg.exec(`create function public.test_definer_xp(p integer) returns void language sql security definer as $$ update public.profiles set xp = p where id = auth.uid() $$`);
err = await tryAs('authenticated', A, 'select public.test_definer_xp(555)');
check('guard: a security-definer function (like record_car_scan) can write stats', err === null && (await one(`select xp from public.profiles where id = '${A}'`)).xp === 555, err?.message);
err = await tryAs('authenticated', B, `update public.profiles set display_name = 'hijack' where id = '${A}'`);
check("guard: RLS still stops writing someone else's row", (await one(`select display_name from public.profiles where id = '${A}'`)).display_name === 'New Name');

// Review fix 8: profile photo only from our bucket, the user's own folder (app, sign-up trigger, SQL editor).
const OWN = uid => `https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/${uid}/avatar_1.webp`;
const avatarOf = async uid => (await one(`select avatar_url from public.profiles where id = '${uid}'`)).avatar_url;
await tryAs('authenticated', A, `update public.profiles set avatar_url = '${OWN(A)}' where id = '${A}'`);
check('fix 8: a photo in your own folder of our bucket is saved', (await avatarOf(A)) === OWN(A));
for (const [name, url] of [
  ['a link to another server', 'https://tracker.example/pixel.gif?u=1'],
  ["a file in someone else's folder", OWN(B)],
  ['a lookalike host', `https://nxrtnexhyieiszgglhbn.supabase.co.evil.example/storage/v1/object/public/social-media/${A}/x.webp`],
  ['a path with ..', `https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/${A}/../${B}/x.webp`],
  ['a data URL', 'data:image/jpeg;base64,/9j/2Q=='],
  ['a DiceBear preset', 'https://api.dicebear.com/7.x/bottts/svg?seed=ApexGhost'],
]) {
  await tryAs('authenticated', A, `update public.profiles set avatar_url = $$${url}$$ where id = '${A}'`);
  check(`fix 8: ${name} is refused (the photo stays as it was)`, (await avatarOf(A)) === OWN(A));
}
await tryAs('authenticated', A, `update public.profiles set avatar_url = '' where id = '${A}'`);
check('fix 8: removing the photo works', (await avatarOf(A)) === '');
await pg.exec(`update public.profiles set avatar_url = 'https://images.unsplash.com/old.jpg' where id = '${B}'`);
check('fix 8: the SQL editor is held to the same rule (an outside link is refused)', (await avatarOf(B)) !== 'https://images.unsplash.com/old.jpg');
await pg.exec(`alter table public.profiles disable trigger aa_apex_profile_guard; update public.profiles set avatar_url = 'https://images.unsplash.com/old.jpg' where id = '${B}'; alter table public.profiles enable trigger aa_apex_profile_guard`);
err = await tryAs('authenticated', B, `update public.profiles set display_name = 'B again', avatar_url = 'https://images.unsplash.com/old.jpg' where id = '${B}'`);
check('fix 8: an old outside photo sent back unchanged still saves the rest (old rows keep working)', err === null && (await one(`select display_name from public.profiles where id = '${B}'`)).display_name === 'B again' && (await avatarOf(B)) === 'https://images.unsplash.com/old.jpg', err?.message);
const E = '00000000-0000-4000-8000-0000000000ee';
await pg.exec(`create function public.test_signup(p uuid) returns void language sql security definer as $$
  insert into public.profiles (id, username, avatar_url) values (p, 'from_signup', 'https://lh3.googleusercontent.com/a/photo=s96') $$`);
await pg.exec(`select public.test_signup('${E}')`);
check('fix 8: the sign-up trigger path (security definer, as handle_new_user) cannot store an outside photo', (await avatarOf(E)) === null);
err = await tryAs('service_role', null, `update public.profiles set avatar_url = 'https://lh3.googleusercontent.com/a/x' where id = '${E}'`);
check('fix 8: the service role is not limited', err === null && (await avatarOf(E)) === 'https://lh3.googleusercontent.com/a/x', err?.message);
await pg.exec(`delete from public.profiles where id = '${E}'`);

// Review fix 7: the insert is an allowlist too (column defaults, also for columns added later); no self-delete.
const D = '00000000-0000-4000-8000-00000000000d';
await pg.exec("alter table public.profiles add column teen boolean default false, add column referral_locked_at timestamptz");
err = await tryAs('authenticated', D, `insert into public.profiles (id, username, created_at, last_login_at, teen, referral_locked_at, location_sharing, latitude)
  values ('${D}', 'new_d', '2019-01-01', '2019-01-01', true, '2019-01-01', 'hidden', 51.5)`);
const gd = await one(`select username, created_at > now() - interval '1 minute' as fresh, teen, referral_locked_at, location_sharing, latitude, coins, xp from public.profiles where id = '${D}'`);
check('fix 7: an app insert cannot choose created_at (column default)', err === null && gd.fresh === true, err?.message || JSON.stringify(gd));
check('fix 7: a column added later is safe on insert (default / null)', gd.teen === false && gd.referral_locked_at === null, JSON.stringify(gd));
check('fix 7: coordinates and location sharing take their defaults; start stats as at sign-up', gd.location_sharing === 'approx' && gd.latitude === 0 && gd.coins === 50 && gd.xp === 0 && gd.username === 'new_d', JSON.stringify(gd));
await setUsage(D, 10);
err = await tryAs('authenticated', D, `delete from public.profiles where id = '${D}'`);
check('fix 7: the app cannot delete its own profile (the delete + re-insert reset is gone)',
  (await one(`select count(*)::int as n from public.profiles where id = '${D}'`)).n === 1 && (await quota(D, {}, '203.0.113.77')).code === 'USER_DAILY_LIMIT_EXCEEDED', err?.message);
await pg.exec(`create function public.test_definer_delete(p uuid) returns void language sql security definer as $$ delete from public.profiles where id = p $$`);
err = await tryAs('authenticated', D, `select public.test_definer_delete('${D}')`);
check('fix 7: account deletion through a security-definer function (delete_user_account) still works',
  err === null && (await one(`select count(*)::int as n from public.profiles where id = '${D}'`)).n === 0, err?.message);
await pg.exec('alter table public.profiles drop column teen, drop column referral_locked_at');

// 6. Write limits.
const insertPosts = async (uid, n, ip = null) => {
  let firstError = null;
  let ok = 0;
  for (let i = 0; i < n; i++) {
    const e = await tryAs('authenticated', uid, `insert into public.posts (user_id, caption) values ('${uid}', 'p${i}')`, { ip });
    if (e) {
      firstError = firstError || e;
    } else ok++;
  }
  return { ok, firstError };
};
const p1 = await insertPosts(A, 11);
check('posts: 10 an hour, the 11th refused', p1.ok === 10 && p1.firstError, JSON.stringify(p1));
check('posts: refused with SQLSTATE PT429 (HTTP 429) and "rate_limited"', p1.firstError?.code === 'PT429' && /rate_limited/.test(p1.firstError.message), JSON.stringify(p1.firstError));
check('posts: a refused write does not count', (await one("select hits from public.apex_rate_counters where bucket like 'w:posts:u:%:3600'")).hits === 10);
check('posts: another user is not affected', (await insertPosts(B, 1)).ok === 1);
check('posts: the service role is not limited', (await tryAs('service_role', null, `insert into public.posts (user_id, caption) values ('${A}', 'server')`)) === null);
let m = 0;
for (let i = 0; i < 31; i++) if (!(await tryAs('authenticated', B, `insert into public.messages (sender_id, content) values ('${B}', 'm${i}')`))) m++;
check('messages: 30 a minute', m === 30, String(m));
let f = 0;
for (let i = 0; i < 61; i++) if (!(await tryAs('authenticated', B, `insert into public.follows (follower_id, following_id) values ('${B}', gen_random_uuid())`))) f++;
check('follows: 60 an hour', f === 60, String(f));
// Garage (review fix 3): card inserts and photo changes are limited per user; RPC inserts count too.
let gIns = 0;
for (let i = 0; i < 61; i++) if (!(await tryAs('authenticated', C, `insert into public.garage (user_id, make) values ('${C}', 'car ${i}')`))) gIns++;
check('garage: 60 cards an hour, the 61st refused', gIns === 60, String(gIns));
check('garage: refused with PT429', (await tryAs('authenticated', C, `insert into public.garage (user_id, make) values ('${C}', 'x')`))?.code === 'PT429');
await pg.exec(`create function public.test_definer_card() returns void language sql security definer as $$ insert into public.garage (user_id, make) values (auth.uid(), 'rpc') $$`);
check('garage: an RPC insert (like record_car_scan) counts for the caller', (await tryAs('authenticated', C, 'select public.test_definer_card()'))?.code === 'PT429');
check('garage: the service role is not limited', (await tryAs('service_role', null, `insert into public.garage (user_id, make) values ('${C}', 'srv')`)) === null);
const card = (await one(`select id from public.garage where user_id = '${C}' limit 1`)).id;
let gPh = 0;
for (let i = 0; i < 61; i++) if (!(await tryAs('authenticated', C, `update public.garage set image_url = 'data:image/jpeg;base64,v${i}' where id = '${card}'`))) gPh++;
check('garage: 60 photo changes a day, the 61st refused', gPh === 60, String(gPh));
check('garage: an update that keeps the photo is not counted', (await tryAs('authenticated', C, `update public.garage set make = 'renamed', image_url = image_url where id = '${card}'`)) === null);
// Per IP: lower the comment limits for this check only (the function is the one place for the numbers).
await pg.exec(`create or replace function public.apex_write_limits(p_table text) returns integer[] language sql immutable as $$
  select case p_table when 'post_comments' then array[[86400, 5, 3]] else null end $$`);
const comment = (uid, xff) => tryAs('authenticated', uid, `insert into public.post_comments (post_id, user_id, content) values ('${POST}', '${uid}', 'c')`, { ip: xff });
// Review fix 11: no header is trusted until the owner's self-test; then only the configured one.
const c0 = [];
for (const uid of [A, A, B, C]) c0.push(await comment(uid, '203.0.113.9'));
check('fix 11: by default no header is trusted, so per-IP limits are skipped (per-user limits still apply)', c0.every(e => e === null), JSON.stringify(c0));
await pg.exec("delete from public.apex_rate_counters where bucket like 'w:post_comments:%'");
await pg.exec("update public.apex_settings set value = 'xff-last' where key = 'client_ip_source'");
const c1 = [];
let n = 0;
for (const uid of [A, A, B, C]) c1.push(await comment(uid, `198.51.100.${++n}, 203.0.113.9`)); // a new fake first entry each time
check('per IP: 3 comments from one network, the 4th refused (different accounts, a rotating fake first X-Forwarded-For entry does not help)',
  c1.slice(0, 3).every(e => e === null) && c1[3]?.code === 'PT429' && /from this network/.test(c1[3].message + (c1[3].detail || '')), JSON.stringify(c1));
check('per IP: another network is not affected', (await comment(C, '203.0.113.9, 198.51.100.7')) === null);
check('per IP: no header = per-user limits only', (await comment(C, null)) === null);
const ipFrom = async (source, headers) => {
  await pg.exec(`update public.apex_settings set value = '${source}' where key = 'client_ip_source'`);
  // apex_client_ip is called only by the server's own (security-definer) functions, so read it as the owner
  await pg.exec('begin');
  try {
    await pg.query(`select set_config('request.headers', $1, true)`, [JSON.stringify(headers)]);
    return (await one('select public.apex_client_ip() as ip')).ip;
  } finally {
    await pg.exec('rollback');
  }
};
check('fix 11: the app cannot call apex_client_ip directly', /permission denied/.test((await tryAs('authenticated', A, 'select public.apex_client_ip()'))?.message || ''));
const H = { 'cf-connecting-ip': '203.0.113.5', 'x-real-ip': '203.0.113.6', 'x-forwarded-for': '6.6.6.6, 203.0.113.7' };
check('fix 11: each source reads only its own header', (await ipFrom('cf-connecting-ip', H)) === '203.0.113.5' && (await ipFrom('x-real-ip', H)) === '203.0.113.6'
  && (await ipFrom('xff-last', H)) === '203.0.113.7' && (await ipFrom('xff-first', H)) === '6.6.6.6' && (await ipFrom('none', H)) === null);
check('fix 11: something that is not an IP address is ignored', (await ipFrom('cf-connecting-ip', { 'cf-connecting-ip': '<script>x</script>' })) === null);
await pg.exec("update public.apex_settings set value = 'none' where key = 'client_ip_source'");
const st = await as('anon', null, async () => {
  await pg.query(`select set_config('request.headers', $1, true)`, [JSON.stringify(H)]);
  return (await one('select public.apex_ip_selftest() as r')).r;
});
check('fix 11: the self-test (callable signed out) shows every candidate header for the caller and what is used now',
  st['cf-connecting-ip'] === '203.0.113.5' && st['xff-first'] === '6.6.6.6' && st['xff-last'] === '203.0.113.7' && st.configured_source === 'none' && st.used_now === null, JSON.stringify(st));
for (const role of ['anon', 'authenticated']) {
  const e1 = await tryAs(role, role === 'anon' ? null : A, "update public.apex_settings set value = 'xff-first' where key = 'client_ip_source'");
  check(`fix 11: ${role} cannot change which header is trusted`, /permission denied/.test(e1?.message || ''), e1?.message);
}
await pg.exec(noCron(read(MIGRATION))); // puts the real numbers back

// 7. Upload limits (social-media; review fix 6). Each upload replays Storage's own sequence (src/storage/uploader.ts):
// a caller-role RLS probe carrying the declared type and length, rolled back to a savepoint, then the real row written
// as superuser with the stored file's size and type, in one transaction.
const MB = 1024 * 1024;
const upload = async (uid, name, type, size, { bucket = 'social-media', probeOnly = false, version = 'v1' } = {}) => {
  try {
    await pg.exec('begin');
    await pg.exec('set local role authenticated');
    await pg.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
    await pg.exec('savepoint probe');
    await pg.query(`insert into storage.objects (bucket_id, name, owner, owner_id, version, metadata) values ($1, $2, $3::uuid, $3::text, $4, $5::jsonb)
      on conflict (bucket_id, name) do update set version = excluded.version, metadata = excluded.metadata`,
      [bucket, `${uid}/${name}`, uid, version, JSON.stringify({ mimetype: type, contentLength: size })]);
    await pg.exec('rollback to savepoint probe');
    if (probeOnly) {
      await pg.exec('rollback');
      return null;
    }
    await pg.exec('reset role');
    await pg.query(`insert into storage.objects (bucket_id, name, owner, owner_id, version, metadata) values ($1, $2, $3::uuid, $3::text, $4, $5::jsonb)
      on conflict (bucket_id, name) do update set version = excluded.version, metadata = excluded.metadata`,
      [bucket, `${uid}/${name}`, uid, version, JSON.stringify({ size, mimetype: type })]);
    await pg.exec('commit');
    return null;
  } catch (e) {
    await pg.exec('rollback').catch(() => undefined);
    return String(e.message || e) + (e.detail ? ` (${e.detail})` : '');
  }
};
const counter = async key => (await one('select coalesce(sum(hits), 0)::int as n from public.apex_rate_counters where bucket = $1', [key])).n;
const U1 = '00000000-0000-4000-8000-0000000000e1';
const U2 = '00000000-0000-4000-8000-0000000000e2';
const U3 = '00000000-0000-4000-8000-0000000000e3';
const U4 = '00000000-0000-4000-8000-0000000000e4';
check('uploads: a normal photo + thumbnail go up', (await upload(U1, 'p.webp', 'image/webp', 250_000)) === null && (await upload(U1, 'p_thumb.webp', 'image/webp', 30_000)) === null);
check('uploads: a probe alone (upload abandoned) counts nothing', (await upload(U1, 'gone.webp', 'image/webp', 1000, { probeOnly: true })) === null && (await counter(`up:fd:${U1}`)) === 2);
let e = await upload(U1, 'big.webp', 'image/webp', 3 * MB);
check('uploads: a photo over 2 MB is refused', !!e && (await counter(`up:fd:${U1}`)) === 2, e);
e = await upload(U1, 'movie.jpg', 'image/jpeg', 45 * MB);
check('uploads: a 45 MB file declared as a photo is refused (type is never taken from the name)', !!e, e);
e = await upload(U1, 'doc.pdf', 'application/pdf', 1000);
check('uploads: a type other than photo / video is refused', !!e, e);
let u = 0;
for (let i = 0; i < 61; i++) if (!(await upload(U2, `a_${i}.webp`, 'image/webp', 100_000))) u++;
check('uploads: 60 files an hour, the 61st refused', u === 60, String(u));
check('uploads: once over, the probe itself refuses (before any bytes are sent)', /row-level security|upload_limit/.test((await upload(U2, 'x.webp', 'image/webp', 1000, { probeOnly: true })) || ''));
check('uploads: refused uploads count nowhere', (await counter(`up:fh:${U2}`)) === 60 && (await counter(`up:fd:${U2}`)) === 60);
await pg.exec(`update public.apex_rate_counters set window_start = window_start - interval '2 hours' where bucket = 'up:fh:${U2}'`);
u = 0;
for (let i = 0; i < 61; i++) if (!(await upload(U2, `b_${i}.webp`, 'image/webp', 100_000))) u++;
check('uploads: 120 files a day', u === 60, String(u));
let v = 0;
for (let i = 0; i < 11; i++) if (!(await upload(U3, `clip_${i}.jpg`, 'video/mp4', MB))) v++;
check('uploads: 10 videos a day, counted by declared type (all named .jpg)', v === 10, String(v));
check('uploads: photos still allowed after the video limit', (await upload(U3, 'after.webp', 'image/webp', 200_000)) === null);
let big = 0;
for (let i = 0; i < 4; i++) if (!(await upload(U4, `v_${i}.mp4`, 'video/mp4', 50 * MB))) big++;
e = await upload(U4, 'one-more.webp', 'image/webp', MB);
check('uploads: 200 MB a day per user (4 videos of 50 MB, then even a 1 MB photo is refused)', big === 4 && !!e, `${big} / ${e}`);
const before = await counter(`up:fd:${U1}`);
check('uploads: an overwrite with new content counts', (await upload(U1, 'p.webp', 'image/webp', 260_000, { version: 'v2' })) === null && (await counter(`up:fd:${U1}`)) > before);
check('uploads: a server file without an owner is not limited', (await errorOf(`insert into storage.objects (bucket_id, name, metadata) values ('social-media', 'system/x.mp4', '{"size": 52428800, "mimetype": "video/mp4"}')`)) === null);
check('uploads: another bucket is not limited', (await errorOf(`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('other', 'x/big.bin', '${U1}', '{"size": 99999999, "mimetype": "application/zip"}')`)) === null);
check('uploads: a guest still cannot upload', !!(await tryAs('anon', null, `insert into storage.objects (bucket_id, name) values ('social-media', 'x/y.webp')`)));
check('uploads: own folder rule still applies', !!(await tryAs('authenticated', C, `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('social-media', '${A}/z.webp', '${C}', '{"mimetype": "image/webp", "contentLength": 10}')`)));

// 8. Orphan report (report only).
await pg.exec(`delete from storage.objects;
  insert into storage.objects (bucket_id, name, owner_id, created_at, metadata) values
  ('social-media', '${A}/used.webp', '${A}', now() - interval '3 days', '{"size": 1000}'),
  ('social-media', '${A}/used_thumb.webp', '${A}', now() - interval '3 days', '{"size": 100}'),
  ('social-media', '${A}/orphan.webp', '${A}', now() - interval '3 days', '{"size": 2000}'),
  ('social-media', '${A}/new.webp', '${A}', now() - interval '1 hour', '{"size": 10}');
  insert into public.posts (user_id, media_url, thumbnail_url) values ('${A}', 'https://x.supabase.co/storage/v1/object/public/social-media/${A}/used.webp',
  'https://x.supabase.co/storage/v1/object/public/social-media/${A}/used_thumb.webp');`);
const orphans = await q('select name, size_bytes from public.apex_orphan_media_report()');
check('orphan report: only the old unreferenced file', orphans.length === 1 && orphans[0].name.endsWith('orphan.webp') && Number(orphans[0].size_bytes) === 2000, JSON.stringify(orphans));
check('orphan report: deletes nothing', (await one('select count(*)::int as n from storage.objects')).n === 4);

// Review fix 8: the optional legacy-avatars file (needs the security-fixes migration in the same database).
await pg.exec(`create table if not exists public.conversation_members (conversation_id uuid, user_id uuid);
  create or replace function public.is_conversation_member(p_conv_id uuid, p_user_id uuid) returns boolean language sql stable as $$ select false $$;`);
err = await errorOf(read('migrations/2026-11-21_security_fixes.sql'));
check('fix 8: the security-fixes migration applies on top (its photo cleaner is used below)', err === null, err);
const segB = (m, body) => Buffer.concat([Buffer.from([0xff, m, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255]), body]);
const exifJpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), segB(0xe1, Buffer.from('Exif\0\0MM\0*apex-gps-avatar', 'latin1')),
  segB(0xdb, Buffer.from([0, 1])), Buffer.from([0xff, 0xda, 0, 8, 1, 2, 3, 4, 5, 6, 0x12, 0x34, 0xff, 0xd9])]);
await pg.exec('alter table public.profiles disable trigger aa_apex_profile_guard');
await pg.exec(`update public.profiles set avatar_url = 'data:image/jpeg;base64,${exifJpeg.toString('base64')}' where id = '${A}';
  update public.profiles set avatar_url = 'https://images.unsplash.com/photo-1534528741775' where id = '${B}';
  update public.profiles set avatar_url = '${OWN(C)}' where id = '${C}'`);
await pg.exec('alter table public.profiles enable trigger aa_apex_profile_guard');
err = await errorOf(read('migrations/2026-11-21_cost_guards_legacy_avatars.sql'));
const la = await avatarOf(A);
check('fix 8 legacy avatars: a photo inside the profile keeps its picture and loses its metadata',
  err === null && la.startsWith('data:image/jpeg;base64,') && !Buffer.from(la.split(',')[1], 'base64').includes(Buffer.from('apex-gps-avatar')), err || la.slice(0, 60));
check('fix 8 legacy avatars: an outside link is removed', (await avatarOf(B)) === null);
check('fix 8 legacy avatars: a photo in the own folder stays', (await avatarOf(C)) === OWN(C));
check('fix 8 legacy avatars: the profile guard is switched back on', (await one(`select tgenabled from pg_trigger where tgname = 'aa_apex_profile_guard'`)).tgenabled === 'O');

// Review fix 10: read / egress controls (a read-only pre-request hook; PostgREST runs reads in read-only transactions).
err = await errorOf(read('migrations/2026-11-21_read_limits.sql'));
check('fix 10: the read-limits migration applies on top of the cost guards', err === null, err);
err = await errorOf(`begin read only; select public.apex_rate_hit('why', 1, 60); commit;`);
check('fix 10: (why there is no counter) a write in a read-only transaction fails, so reads cannot be counted', /read-only transaction/.test(err || ''), err);
const pre = async (role, sub, { ip = null, claims = null } = {}) => {
  try {
    await pg.exec('begin read only'); // like a GET through PostgREST
    await pg.exec(`set local role ${role}`);
    await pg.query(`select set_config('request.jwt.claims', $1, true), set_config('request.headers', $2, true)`,
      [claims ?? JSON.stringify(sub ? { sub, role } : { role }), ip ? JSON.stringify({ 'x-forwarded-for': ip }) : '']);
    await pg.query('select public.apex_pre_request()');
    await pg.exec('commit');
    return null;
  } catch (e) {
    await pg.exec('rollback').catch(() => undefined);
    return { message: String(e.message || e), code: e.code || '' };
  }
};
check('fix 10: by default every request passes (in a read-only transaction, like a GET)', (await pre('anon', null)) === null && (await pre('authenticated', A)) === null);
await pg.exec(`update public.apex_read_controls set blocked_users = array['${B}']::uuid[]`);
const blockedUser = await pre('authenticated', B);
check('fix 10: a blocked account is refused (HTTP 403)', blockedUser?.code === 'PT403', JSON.stringify(blockedUser));
check('fix 10: …other accounts are not', (await pre('authenticated', A)) === null);
await pg.exec(`update public.apex_read_controls set blocked_users = '{}', anon_reads = false`);
const paused = await pre('anon', null);
check('fix 10: signed-out reads can be paused (HTTP 503) while signed-in users keep working', paused?.code === 'PT503' && (await pre('authenticated', A)) === null, JSON.stringify(paused));
check('fix 10: the service role is never refused', (await pre('service_role', null)) === null);
await pg.exec(`update public.apex_read_controls set anon_reads = true, blocked_ips = array['203.0.113.66']`);
check('fix 10: a blocked network does nothing while no IP header is trusted (fix 11)', (await pre('anon', null, { ip: '203.0.113.66' })) === null);
await pg.exec("update public.apex_settings set value = 'xff-last' where key = 'client_ip_source'");
const blockedNet = await pre('anon', null, { ip: '1.2.3.4, 203.0.113.66' });
check('fix 10: once the header is confirmed, a blocked network is refused (HTTP 403)', blockedNet?.code === 'PT403', JSON.stringify(blockedNet));
await pg.exec("update public.apex_settings set value = 'none' where key = 'client_ip_source'");
await pg.exec(`update public.apex_read_controls set blocked_ips = '{}', anon_reads = false`);
check('fix 10: if the guard itself fails (malformed claims), the request passes', (await pre('anon', null, { claims: '{not json' })) === null);
await pg.exec('update public.apex_read_controls set anon_reads = true');
for (const role of ['anon', 'authenticated']) {
  const e1 = await tryAs(role, role === 'anon' ? null : A, 'select * from public.apex_read_controls');
  const e2 = await tryAs(role, role === 'anon' ? null : A, 'update public.apex_read_controls set anon_reads = false');
  check(`fix 10: ${role} can neither read nor change the switches`, /permission denied/.test(e1?.message || '') && /permission denied/.test(e2?.message || ''), `${e1?.message} | ${e2?.message}`);
}
err = await errorOf(read('migrations/2026-11-21_read_limits_rollback.sql'));
check('fix 10: rollback removes the hook and the switches', err === null && (await one(`select to_regproc('public.apex_pre_request') is null and to_regclass('public.apex_read_controls') is null as gone`)).gone === true, err);

// 9. Rollback, then apply again.
err = await errorOf(noCron(read(ROLLBACK)));
check('rollback runs', err === null, err);
const left = await one(`select to_regclass('public.apex_rate_counters') as t,
  (select count(*)::int from pg_proc where proname in ('consume_scan_quota','check_and_consume_rate_limit','apex_profile_guard','apex_rate_hit','apex_upload_allowed',
     'apex_storage_upload_guard','apex_rate_add','apex_rate_peek','apex_upload_limits')) as fns,
  (select count(*)::int from pg_trigger where tgname in ('aa_apex_profile_guard','aa_apex_write_rate','aa_apex_write_rate_photo','aa_apex_upload_guard')) as trg,
  (select count(*)::int from pg_policies where policyname = 'apex_upload_limits') as pol,
  (select count(*)::int from cron.job where jobname = 'apex_rate_counters_prune') as job`);
check('rollback removes everything it added', !left.t && left.fns === 0 && left.trg === 0 && left.pol === 0 && left.job === 0, JSON.stringify(left));
check('rollback keeps the data (profiles, posts)', (await one('select count(*)::int as n from public.profiles')).n === 3);
err = await errorOf(noCron(read(MIGRATION)));
check('migration applies again after the rollback', err === null, err);

console.log(results.join('\n'));
console.log(`\ncost-guards SQL: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
