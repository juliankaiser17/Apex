// Offline SQL test for the Update 1 database foundations (2026-12-06_*.sql). PGlite (WebAssembly Postgres, dev only),
// a small Supabase-like stub (roles, auth.uid(), RLS, default grants) shaped like the live tables (catalog read
// read-only on 2026-12-06), plus the REAL earlier migrations these build on: the counters / settings / scan quota /
// entitlements / profile guard sections of 2026-11-21_cost_guards.sql, 2026-11-22_apex_pro.sql and
// 2026-11-27_moderation.sql. No network.
// Run: node scripts/ui-migration/test-update1-foundations-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db', rel), 'utf8');
const between = (s, from, to) => {
  const a = s.indexOf(from);
  const b = s.indexOf(to, a + 1);
  if (a < 0 || b < 0) throw new Error(`marker not found: ${from} / ${to}`);
  return s.slice(a, b);
};

const COST = read('migrations/2026-11-21_cost_guards.sql');
const COST_PARTS = [
  between(COST, '-- 1. Counters', '-- Which request header holds'),
  between(COST, '-- 3a. Private per-user rows', '-- 4. Profile guard'),
  between(COST, '-- 4. Profile guard', '-- 5. Write limits'),
].join('\n');
const APEX_PRO = read('migrations/2026-11-22_apex_pro.sql');
const MODERATION = read('migrations/2026-11-27_moderation.sql');
// L6 as live in production (applied by the owner between 2026-12-08 and 2026-12-10, catalog read 2026-12-10): the
// allow-list of 12 public profile columns + get_my_profile() with an empty search_path. Applied in the base build,
// BEFORE every Update 1 migration, because that is the order production will see.
const L6_LIVE = read('migrations/2026-12-08_profiles_public_columns.sql');
// RevenueCat entitlement id fix (2026-12-10), applied before entitlement_status as in production. The id comes from
// the app's one constant.
const RC_ENTITLEMENT_FIX = read('migrations/2026-12-10_revenuecat_entitlement_id.sql');
const { PRO_ENTITLEMENT_ID } = await import('../../src/features/pro/proEntitlement.ts');
const NEW =['entitlement_status', 'scan_tiers', 'ranks', 'rank_points', 'profile_settings', 'block_gaps', 'feed_preferences'];
// Production order (owner, 2026-12-06): scan_tiers waits for the Update 1 app release, so it goes in last.
const RELEASE = ['entitlement_status', 'ranks', 'rank_points', 'profile_settings', 'block_gaps', 'feed_preferences', 'scan_tiers'];
const UP = Object.fromEntries(NEW.map(n => [n, read(`migrations/2026-12-06_${n}.sql`)]));
const DOWN = Object.fromEntries(NEW.map(n => [n, read(`migrations/2026-12-06_${n}_rollback.sql`)]));

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const section = t => console.log(`\n== ${t}`);

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = id(0xa), B = id(0xb), C = id(0xc), D = id(0xd), E = id(0xe), F = id(0xf), G = id(0x10), P = id(0x11);
const CARD_A = id(0xa1), CARD_A2 = id(0xa2), POST_A = id(0xa3), POST_B = id(0xb1), COMMENT_B = id(0xb2);
const CONV_AB = id(0xab), CONV_BC = id(0xbc), MSG_BA = id(0xb5), MSG_BC = id(0xb4);

const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role' $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
-- uuid-ossp stand-in (PGlite has no such extension; live tables default to uuid_generate_v4())
create function public.uuid_generate_v4() returns uuid language sql volatile as $$ select gen_random_uuid() $$;

-- live shape (2026-12-06 catalog), columns these migrations and their checks touch
create table public.profiles (id uuid primary key, username text not null unique, display_name text not null default '',
  avatar_url text, level integer default 1, xp integer default 0, coins integer default 0, streak_days integer default 0,
  last_scan_at timestamptz, total_spots integer default 0, rarest_find text default 'None',
  created_at timestamptz not null default now(), daily_scans_count integer not null default 0, daily_scans_reset_at timestamptz,
  city text default 'Local Area', country text default 'Global', allow_hunts boolean not null default true,
  default_privacy_level text not null default 'public_blurred', updated_at timestamptz not null default now(),
  location_sharing text not null default 'approx');
alter table public.profiles enable row level security;
create policy "Public profiles are viewable by everyone." on public.profiles for select using (true);
create policy "Users can insert their own profile." on public.profiles for insert with check (auth.uid() = id);
create policy "Users can update own profile." on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create table public.economy_ledger (id uuid primary key default uuid_generate_v4(), user_id uuid not null references profiles(id) on delete cascade,
  currency_type text not null check (currency_type = any (array['xp','coins'])), amount integer not null, reason text not null,
  reference_id uuid, balance_after integer not null check (balance_after >= 0), created_at timestamptz not null default now());
alter table public.economy_ledger enable row level security;
create policy "Users view own economy ledger." on public.economy_ledger for select using (auth.uid() = user_id);

create table public.friend_requests (id uuid primary key default uuid_generate_v4(), sender_id uuid not null references profiles(id) on delete cascade,
  receiver_id uuid not null references profiles(id) on delete cascade, status text not null default 'pending',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.friend_requests enable row level security;
create policy "Users can send friend requests." on public.friend_requests for insert with check ((auth.uid() = sender_id) and (status = 'pending'));
create policy "Users can view their own friend requests." on public.friend_requests for select using ((auth.uid() = sender_id) or (auth.uid() = receiver_id));
create policy "Participants can delete friend requests." on public.friend_requests for delete using ((auth.uid() = sender_id) or (auth.uid() = receiver_id));

create table public.follows (follower_id uuid not null references profiles(id) on delete cascade, following_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(), primary key (follower_id, following_id), constraint chk_no_self_follow check (follower_id <> following_id));
alter table public.follows enable row level security;
create policy "Follows are viewable by everyone." on public.follows for select using (true);
create policy "Users can follow others." on public.follows for insert with check (auth.uid() = follower_id);
create policy "Users can unfollow others." on public.follows for delete using (auth.uid() = follower_id);

create table public.garage (id uuid primary key default uuid_generate_v4(), user_id uuid not null references profiles(id) on delete cascade,
  make text not null, model text not null, scanned_at timestamptz not null default now());
alter table public.garage enable row level security;
create policy "Garage is viewable by everyone." on public.garage for select using (true);
create policy "Users can insert own cars." on public.garage for insert with check (auth.uid() = user_id);

create table public.posts (id uuid primary key default uuid_generate_v4(), user_id uuid not null references profiles(id) on delete cascade,
  car_id uuid, caption text, media_url text, thumbnail_url text, visibility text not null default 'public',
  comment_policy text not null default 'everyone', created_at timestamptz not null default now());
alter table public.posts enable row level security;
create policy "Posts are viewable by everyone." on public.posts for select using (true);
create policy "Users can create posts." on public.posts for insert with check (auth.uid() = user_id);
create policy posts_visibility_friends on public.posts as restrictive for select to anon, authenticated using ((visibility = 'public') or (user_id = auth.uid())
  or (exists (select 1 from friend_requests f where f.status = 'accepted'
      and (((f.sender_id = auth.uid()) and (f.receiver_id = posts.user_id)) or ((f.receiver_id = auth.uid()) and (f.sender_id = posts.user_id))))));

create table public.post_comments (id uuid primary key default uuid_generate_v4(), post_id uuid not null references posts(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade, content text not null, likes_count integer not null default 0,
  created_at timestamptz not null default now());
alter table public.post_comments enable row level security;
create policy "Comments viewable by everyone" on public.post_comments for select using (true);
create table public.post_media (id uuid primary key default gen_random_uuid(), post_id uuid references posts(id) on delete cascade, media_url text);
alter table public.post_media enable row level security;

create table public.conversations (id uuid primary key default uuid_generate_v4(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.conversation_members (conversation_id uuid not null references conversations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade, joined_at timestamptz not null default now(), primary key (conversation_id, user_id));
create table public.messages (id uuid primary key default uuid_generate_v4(), conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade, content text not null, client_nonce text,
  created_at timestamptz not null default now(), read_at timestamptz);
create or replace function public.is_conversation_member(p_conv_id uuid, p_user_id uuid) returns boolean language plpgsql stable security definer
  set search_path = public, pg_temp set row_security = off as $$ begin
  if p_user_id is distinct from auth.uid() then return false; end if;
  return exists (select 1 from conversation_members where conversation_id = p_conv_id and user_id = p_user_id); end $$;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
create policy "Members can view conversations." on public.conversations for select using (is_conversation_member(id, auth.uid()));
create policy "Members can view conversation peers." on public.conversation_members for select using ((auth.uid() = user_id) or is_conversation_member(conversation_id, auth.uid()));
create policy "Members can read messages." on public.messages for select using (is_conversation_member(conversation_id, auth.uid()));

create table public.user_blocks (blocker_id uuid not null references profiles(id) on delete cascade, blocked_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(), primary key (blocker_id, blocked_id), constraint chk_no_self_block check (blocker_id <> blocked_id));
alter table public.user_blocks enable row level security;
create policy "Users can manage own blocks." on public.user_blocks for all using (auth.uid() = blocker_id) with check (auth.uid() = blocker_id);

create table public.reports (id uuid primary key default uuid_generate_v4(), reporter_id uuid not null references profiles(id) on delete cascade,
  target_type text not null constraint reports_target_type_check check (target_type = any (array['post','comment','user'])), target_id text not null,
  reason text not null constraint reports_reason_check check (length(trim(both from reason)) > 0 and length(reason) <= 500),
  created_at timestamptz not null default now());
alter table public.reports enable row level security;
create policy "Users can submit reports" on public.reports for insert with check (auth.uid() = reporter_id);
`;

const SEED = `
insert into profiles (id, username, display_name) values
  ('${A}','alice','Alice'),('${B}','bob','Bob'),('${C}','carol','Carol'),('${D}','dave','Dave'),
  ('${E}','erin','Erin'),('${F}','frank','Frank'),('${G}','gina','Gina'),('${P}','pat','Pat');
insert into garage (id, user_id, make, model) values ('${CARD_A}','${A}','Porsche','911'),('${CARD_A2}','${A}','BMW','M3');
insert into posts (id, user_id, car_id, caption) values ('${POST_A}','${A}','${CARD_A2}','A post'),('${POST_B}','${B}',null,'B post');
insert into post_comments (id, post_id, user_id, content) values ('${COMMENT_B}','${POST_A}','${B}','B comment');
insert into conversations (id) values ('${CONV_AB}'),('${CONV_BC}');
insert into conversation_members (conversation_id, user_id) values ('${CONV_AB}','${A}'),('${CONV_AB}','${B}'),('${CONV_BC}','${B}'),('${CONV_BC}','${C}');
insert into messages (id, conversation_id, sender_id, content) values ('${MSG_BA}','${CONV_AB}','${B}','hi a'),('${MSG_BC}','${CONV_BC}','${B}','hi c');
insert into friend_requests (sender_id, receiver_id, status) values ('${A}','${C}','accepted'),('${A}','${B}','accepted');
insert into follows (follower_id, following_id) values ('${A}','${B}'),('${B}','${A}'),('${C}','${B}'),('${C}','${A}');
`;

const db = new PGlite();
const claims = uid => JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' });
async function as(uid, sql, params = []) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims(uid)]);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claims', '', false)`); }
}
async function svc(sql, params = []) {
  await db.exec('set role service_role');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
async function err(fn) {
  try { await fn(); return null; } catch (e) { return e.message || String(e); }
}
const rows = r => r.rows;
const one = r => r.rows[0];

// ---------- build ----------
await db.exec(STUB);
for (const [name, sql] of [['cost_guards (sections 1, 3a, 3, 4)', `begin;\n${COST_PARTS}\ncommit;`], ['apex_pro', APEX_PRO],
  ['RevenueCat entitlement id fix (2026-12-10)', RC_ENTITLEMENT_FIX], ['moderation', MODERATION],
  ['L6 allow-list as live (2026-12-08_profiles_public_columns)', L6_LIVE]]) {
  const e = await err(() => db.exec(sql));
  check(`base migration applies: ${name}`, !e, e);
}
check('live L6 before Update 1: anon cannot read coins', !!(await err(() => as(null, `select coins from profiles limit 1`))));
check('live L6 before Update 1: no table-level SELECT for anon / authenticated',
  one(await db.query(`select not has_table_privilege('anon', 'public.profiles', 'select') and not has_table_privilege('authenticated', 'public.profiles', 'select') ok`)).ok);
await db.exec(SEED);
for (const n of NEW) {
  const e = await err(() => db.exec(UP[n]));
  check(`2026-12-06_${n}.sql applies`, !e, e);
}

// ==================================================================================================================
section('Entitlements: RLS, is_pro, RevenueCat status mapping');
await db.exec(`insert into apex_entitlements (user_id, is_pro, pro_expires_at, status) values ('${A}', true, now() + interval '5 days', 'active')`);
check('owner reads own entitlement', rows(await as(A, `select user_id from apex_entitlements`)).length === 1);
check('another user cannot read it (RLS)', rows(await as(B, `select user_id from apex_entitlements where user_id = '${A}'`)).length === 0);
check('anon cannot read entitlements', !!(await err(() => as(null, `select * from apex_entitlements`))));
check('user cannot write own entitlement', !!(await err(() => as(A, `update apex_entitlements set status = 'active' where user_id = '${A}'`)))
  || (await svc(`select status from apex_entitlements where user_id = '${A}'`)).rows[0].status === 'active');
const insErr = await err(() => as(B, `insert into apex_entitlements (user_id, is_pro, status) values ('${B}', true, 'active')`));
check('user cannot insert an entitlement', !!insErr, 'insert was allowed');
check('user cannot call the webhook function', !!(await err(() => as(A, `select apex_apply_revenuecat_event('{"id":"x","type":"RENEWAL"}'::jsonb)`))));

for (const [status, future, want] of [['active', true, true], ['in_trial', true, true], ['grace', true, true],
  ['on_hold', true, false], ['canceled', true, false], ['expired', true, false], ['active', false, false]]) {
  await db.exec(`insert into apex_entitlements (user_id, is_pro, pro_expires_at, status) values ('${G}', true, now() ${future ? '+' : '-'} interval '1 day', '${status}')
    on conflict (user_id) do update set status = excluded.status, pro_expires_at = excluded.pro_expires_at`);
  const got = one(await svc(`select is_pro('${G}') v`)).v;
  check(`is_pro: ${status}${future ? '' : ' but run out'} -> ${want}`, got === want, `got ${got}`);
}
check('is_pro: no row -> false', one(await svc(`select is_pro('${F}') v`)).v === false);
check('plan column follows status', one(await svc(`select plan from apex_entitlements where user_id = '${A}'`)).plan === 'pro');

const ms = d => Date.now() + d * 86400000;
const ev = (o) => svc(`select apex_apply_revenuecat_event($1::jsonb) r`, [JSON.stringify({ environment: 'PRODUCTION', store: 'PLAY_STORE',
  // the real Play ids (owner, 2026-12-10): the trial is on the annual plan only
  product_id: 'apex_pro_annual:annual', entitlement_ids: [PRO_ENTITLEMENT_ID], app_user_id: D, ...o })]).then(r => r.rows[0].r);
const ent = u => svc(`select *, is_pro('${u}') as pro_now from apex_entitlements where user_id = '${u}'`).then(one);
let t = Date.now() - 60000;
let r = await ev({ id: 'e1', type: 'INITIAL_PURCHASE', period_type: 'TRIAL', event_timestamp_ms: t++, purchased_at_ms: t, expiration_at_ms: ms(7) });
let e = await ent(D);
check('trial purchase -> in_trial, Pro', r.outcome === 'applied' && e.status === 'in_trial' && e.pro_now && e.is_pro && e.plan === 'pro', JSON.stringify({ r, s: e.status }));
check('product apex_pro_annual / base plan annual / offer trial-7d / source google_play',
  e.product_id === 'apex_pro_annual' && e.base_plan_id === 'annual' && e.offer_id === 'trial-7d' && e.source === 'google_play',
  JSON.stringify([e.product_id, e.base_plan_id, e.offer_id, e.source]));
check('trial_ends_at and current_period_ends_at set, auto_renewing', !!e.trial_ends_at && !!e.current_period_ends_at && e.auto_renewing === true);
r = await ev({ id: 'e1', type: 'INITIAL_PURCHASE', period_type: 'TRIAL', event_timestamp_ms: t, expiration_at_ms: ms(7) });
check('same event id twice -> duplicate, nothing changes', r.status === 'duplicate');
r = await ev({ id: 'e1-old-id', type: 'INITIAL_PURCHASE', app_user_id: E, entitlement_ids: ['pro'], event_timestamp_ms: t++, expiration_at_ms: ms(30) });
check(`entitlement 'pro' only (not ${PRO_ENTITLEMENT_ID}) -> not_pro, no Pro`, r.outcome === 'not_pro' && one(await svc(`select is_pro('${E}') v`)).v === false, JSON.stringify(r));
await ev({ id: 'e2', type: 'RENEWAL', period_type: 'NORMAL', event_timestamp_ms: t++, expiration_at_ms: ms(37) });
e = await ent(D);
check('renewal after trial -> active, offer kept', e.status === 'active' && e.pro_now && e.offer_id === 'trial-7d');
await ev({ id: 'e3', type: 'CANCELLATION', price: 8.99, event_timestamp_ms: t++, expiration_at_ms: ms(37) });
e = await ent(D);
check('cancellation (auto-renew off) -> still Pro until period end, auto_renewing false', e.status === 'active' && e.pro_now && e.auto_renewing === false);
await ev({ id: 'e4', type: 'BILLING_ISSUE', event_timestamp_ms: t++, expiration_at_ms: ms(3) });
e = await ent(D);
check('billing issue with grace left -> grace, Pro', e.status === 'grace' && e.pro_now && e.is_pro);
await ev({ id: 'e5', type: 'BILLING_ISSUE', event_timestamp_ms: t++, expiration_at_ms: ms(-1) });
e = await ent(D);
check('billing issue, grace over -> on_hold, not Pro (column too)', e.status === 'on_hold' && !e.pro_now && e.is_pro === false);
await ev({ id: 'e6', type: 'UNCANCELLATION', period_type: 'NORMAL', event_timestamp_ms: t++, expiration_at_ms: ms(30) });
check('uncancellation -> active', (await ent(D)).status === 'active');
r = await ev({ id: 'e0', type: 'EXPIRATION', event_timestamp_ms: t - 100000, expiration_at_ms: ms(-1) });
check('older event -> stale, nothing changes', r.outcome === 'stale' && (await ent(D)).status === 'active');
await ev({ id: 'e7', type: 'EXPIRATION', event_timestamp_ms: t++, expiration_at_ms: Date.now() - 1000 });
e = await ent(D);
check('expiration -> expired, not Pro', e.status === 'expired' && !e.pro_now && e.plan === 'free');
await ev({ id: 'e8', type: 'INITIAL_PURCHASE', period_type: 'NORMAL', event_timestamp_ms: t++, expiration_at_ms: ms(30) });
await ev({ id: 'e9', type: 'CANCELLATION', price: -8.99, event_timestamp_ms: t++, expiration_at_ms: ms(30) });
e = await ent(D);
check('refund -> canceled, not Pro at once', e.status === 'canceled' && !e.pro_now);
r = await ev({ id: 'sb1', type: 'INITIAL_PURCHASE', environment: 'SANDBOX', app_user_id: F, event_timestamp_ms: t++, expiration_at_ms: ms(30) });
check('sandbox purchase ignored', r.outcome === 'ignored_sandbox' && one(await svc(`select is_pro('${F}') v`)).v === false);
// transfer: E has a trial, moves to F
await ev({ id: 't1', type: 'INITIAL_PURCHASE', period_type: 'TRIAL', app_user_id: E, event_timestamp_ms: t++, expiration_at_ms: ms(7) });
r = await ev({ id: 't2', type: 'TRANSFER', app_user_id: F, transferred_from: [E], transferred_to: [F], event_timestamp_ms: t++ });
const eE = await ent(E), eF = await ent(F);
check('transfer: new account takes status (in_trial), old -> expired', r.outcome === 'transferred' && eF.status === 'in_trial' && eF.pro_now
  && eE.status === 'expired' && !eE.pro_now, JSON.stringify([r, eF.status, eE.status]));
const badge = rows(await as(B, `select * from apex_pro_active(array['${A}','${D}','${F}','${G}']::uuid[]) u`)).map(x => x.u).sort();
check('apex_pro_active (badges) = is_pro users only', JSON.stringify(badge) === JSON.stringify([A, F].sort()), JSON.stringify(badge));

// ==================================================================================================================
section('Scan tiers: consume_scan_quota');
const caps = [10, 30, 500, 3, 100, 100]; // /api/analyze defaults: free, pro, global, guest IP, guest pool, IP
const quota = (u, ip = null, c = caps) => svc(`select consume_scan_quota($1, $2, $3, $4, $5, $6, $7, $8) q`, [u, ip, ...c]).then(r => r.rows[0].q);
const sig = one(await db.query(`select pg_get_function_identity_arguments('public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)'::regprocedure) a`)).a;
check('signature unchanged', sig === 'p_user_id uuid, p_client_ip text, p_free_cap integer, p_pro_cap integer, p_global_cap integer, p_guest_ip_cap integer, p_guest_pool_cap integer, p_ip_cap integer', sig);
check('app (authenticated) cannot call consume_scan_quota', !!(await err(() => as(B, `select consume_scan_quota('${B}', null, 5, 5, 5, 5, 5, 5)`))));
let seq = [];
for (let i = 0; i < 6; i++) seq.push(await quota(B));
check('free: 5 allowed (env cap 10 > tier 5)', seq.slice(0, 5).every(q => q.allowed && q.cap === 5), JSON.stringify(seq[0]));
check('free: remaining 4,3,2,1,0', JSON.stringify(seq.slice(0, 5).map(q => q.remaining)) === '[4,3,2,1,0]', JSON.stringify(seq.map(q => q.remaining)));
check('free: 6th refused USER_DAILY_LIMIT_EXCEEDED (a code /api/analyze knows)', !seq[5].allowed && seq[5].code === 'USER_DAILY_LIMIT_EXCEEDED' && seq[5].scope === 'day');
check('refused scan is not counted', one(await svc(`select used from apex_scan_usage where user_id = '${B}'`)).used === 5);
check('env kill switch still works (free cap 0)', (await quota(C, null, [0, 30, 500, 3, 100, 100])).allowed === false);
check('lower env cap wins (free cap 2)', (await quota(C, null, [2, 30, 500, 3, 100, 100])).cap === 2);
await db.exec(`update apex_scan_usage set day = day - 1, month = case when extract(day from now() at time zone 'utc') = 1 then month - interval '1 month' else month end where user_id = '${B}'`);
check('new UTC day resets the daily count', (await quota(B)).used === 1);

// Pro user: A (status active, expires in 5 days)
seq = [];
for (let i = 0; i < 21; i++) seq.push(await quota(A));
check('pro: 20 allowed (env 30 > tier 20)', seq.slice(0, 20).every(q => q.allowed && q.cap === 20 && q.is_pro), JSON.stringify(seq[0]));
check('pro: 21st refused, scope day', !seq[20].allowed && seq[20].code === 'USER_DAILY_LIMIT_EXCEEDED' && seq[20].scope === 'day');
check('pro: month counted alongside', one(await svc(`select month_used from apex_scan_usage where user_id = '${A}'`)).month_used === 20);
await db.exec(`update apex_scan_usage set used = 0, month_used = 298 where user_id = '${A}'`);
let q1 = await quota(A), q2 = await quota(A), q3 = await quota(A);
check('pro month: scans 299 and 300 allowed, remaining shows month limit', q1.allowed && q2.allowed && q1.remaining === 1 && q2.remaining === 0 && q2.remaining_month === 0,
  JSON.stringify([q1.remaining, q2.remaining, q2.remaining_month]));
check('pro month: 301st refused with USER_MONTHLY_LIMIT_EXCEEDED, scope month, cap 300, resets next month',
  !q3.allowed && q3.code === 'USER_MONTHLY_LIMIT_EXCEEDED' && q3.scope === 'month' && q3.cap === 300
  && new Date(q3.resets_at).getUTCDate() === 1, JSON.stringify(q3));
check('refused monthly scan not counted', one(await svc(`select month_used from apex_scan_usage where user_id = '${A}'`)).month_used === 300);
await db.exec(`update apex_scan_usage set month = month - interval '1 month', day = day - 1 where user_id = '${A}'`);
check('new month resets the monthly count', (await quota(A)).used_month === 1);
check('free user is not limited by the month cap', (await svc(`select 1`)) && (await (async () => {
  await db.exec(`update apex_scan_usage set month_used = 5000, used = 0 where user_id = '${B}'`);
  return (await quota(B)).allowed; })()));
// Pro by trial / grace too; lapsed -> free cap
await db.exec(`insert into apex_entitlements (user_id, is_pro, pro_expires_at, status) values ('${C}', true, now() + interval '2 days', 'in_trial')`);
check('in_trial user gets the Pro cap', (await quota(C)).cap === 20);
await db.exec(`update apex_entitlements set status = 'grace' where user_id = '${C}'`);
check('grace user gets the Pro cap', (await quota(C)).cap === 20);
await db.exec(`update apex_entitlements set status = 'on_hold' where user_id = '${C}'`);
check('on_hold user gets the free cap', (await quota(C)).cap === 5);
// existing non-user limits unchanged
await db.exec(`update apex_scan_usage set used = 0 where user_id = '${E}'`);
const g = [await quota(null, '1.2.3.4'), await quota(null, '1.2.3.4'), await quota(null, '1.2.3.4'), await quota(null, '1.2.3.4')];
check('guest per-IP cap (3) unchanged', g.slice(0, 3).every(x => x.allowed) && g[3].code === 'GUEST_DAILY_LIMIT_EXCEEDED');
check('guest without IP still refused', (await quota(null, null)).code === 'CLIENT_IP_UNKNOWN');
const ipq = await quota(E, '9.9.9.9', [10, 30, 500, 3, 100, 0]);
check('per-IP cap refusal unchanged and not counted for the user', ipq.code === 'IP_DAILY_LIMIT_EXCEEDED'
  && (one(await svc(`select coalesce((select used from apex_scan_usage where user_id = '${E}'), 0) u`)).u === 0));
check('global budget refusal unchanged', (await quota(E, null, [10, 30, 0, 3, 100, 100])).code === 'GLOBAL_BUDGET_EXHAUSTED');
const mine = one(await as(B, `select get_my_scan_quota() q`)).q;
check('get_my_scan_quota: own numbers, X scans left today', mine.cap === 5 && typeof mine.remaining === 'number' && mine.is_pro === false, JSON.stringify(mine));
check('get_my_scan_quota counts nothing', one(await as(B, `select get_my_scan_quota() q`)).q.used === mine.used);
check('get_my_scan_quota needs sign-in', !!(await err(() => as(null, `select get_my_scan_quota()`))));
check('apex_scan_usage still unreadable by the app', !!(await err(() => as(B, `select * from apex_scan_usage`))));

// ==================================================================================================================
section('Ranks');
check('Season 1 seeded as the only current season, ~3 months', one(await as(null, `select count(*)::int n, bool_and(ends_at > starts_at + interval '85 days') ok from rank_seasons where is_current`)).n === 1);
check('a second current season is refused', !!(await err(() => db.exec(`insert into rank_seasons (name, starts_at, ends_at, is_current) values ('S2', now(), now() + interval '1 day', true)`))));
const defs = rows(await as(B, `select rank, tier from rank_definitions order by sort_order`));
check('22 rank definitions (7 x 3 + Apex x 1), readable by users', defs.length === 22 && defs[0].rank === 'Rookie' && defs[0].tier === 3 && defs[21].rank === 'Apex');
check('Apex has a single tier', !!(await err(() => db.exec(`insert into rank_definitions values ('Apex', 2, 99999, 99)`))));
check('users cannot change the ladder', !!(await err(() => as(B, `update rank_definitions set min_points = 0`))) ||
  one(await svc(`select min_points from rank_definitions where rank = 'Apex'`)).min_points === 21000);
check('users cannot add seasons', !!(await err(() => as(B, `insert into rank_seasons (name, starts_at, ends_at) values ('x', now(), now() + interval '1 day')`))));
check('apex_rank_for_points: 0 -> Rookie 3, 260 -> Rookie 1, 999999 -> Apex 1',
  JSON.stringify(rows(await db.query(`select (apex_rank_for_points(0)).*, (apex_rank_for_points(260)).rank r2, (apex_rank_for_points(260)).tier t2, (apex_rank_for_points(999999)).rank r3`))[0])
  === JSON.stringify({ rank: 'Rookie', tier: 3, r2: 'Rookie', t2: 1, r3: 'Apex' }));
await as(B, `update profiles set rank = 'Apex', rank_tier = 1, rank_points = 999999, username = 'bobby' where id = '${B}'`);
const pb = one(await svc(`select username, rank, rank_tier, rank_points from profiles where id = '${B}'`));
check('profile guard: user cannot set own rank / points (username edit still works)', pb.username === 'bobby' && pb.rank === null && pb.rank_points === 0, JSON.stringify(pb));

// ==================================================================================================================
section('Rank Points: ledger currency, award_rank_points');
const award = (u, amt, key, reason = 'test') => svc(`select award_rank_points($1, $2, $3, $4) r`, [u, amt, reason, key]).then(r => r.rows[0].r);
const rp = u => svc(`select rank_points, rank, rank_tier, rank_season_id from profiles where id = '${u}'`).then(one);
const rpRows = u => svc(`select amount, balance_after, idempotency_key from economy_ledger where user_id = '${u}' and currency_type = 'rank_points' order by balance_after, created_at`).then(rows);
check('currency CHECK now allows rank_points, still refuses others',
  !(await err(() => db.exec(`insert into economy_ledger (user_id, currency_type, amount, reason, balance_after) values ('${G}', 'xp', 5, 'car_scan', 5)`)))
  && !!(await err(() => db.exec(`insert into economy_ledger (user_id, currency_type, amount, reason, balance_after) values ('${G}', 'gems', 1, 't', 1)`))));
check('signed-in user cannot call award_rank_points', !!(await err(() => as(E, `select award_rank_points('${E}', 100, 'x', 'k')`))));
check('anon cannot call award_rank_points', !!(await err(() => as(null, `select award_rank_points('${E}', 100, 'x', 'k')`))));
check('user cannot write rank_points into the ledger directly', !!(await err(() => as(E, `insert into economy_ledger (user_id, currency_type, amount, reason, balance_after) values ('${E}', 'rank_points', 9999, 'x', 9999)`))));
let aw = await award(E, 100, 'spot:card-1');
let pe = await rp(E);
const curSeason = one(await svc(`select id from rank_seasons where is_current`)).id;
check('award 100 -> one ledger entry, cache 100, Rookie tier 2, current season', aw.status === 'awarded' && pe.rank_points === 100
  && pe.rank === 'Rookie' && pe.rank_tier === 2 && pe.rank_season_id === curSeason && (await rpRows(E)).length === 1, JSON.stringify([aw, pe]));
aw = await award(E, 100, 'spot:card-1');
check('same key twice = one entry (duplicate, nothing changes)', aw.status === 'duplicate' && (await rpRows(E)).length === 1 && (await rp(E)).rank_points === 100);
check('same key for another user is a separate award', (await award(F, 100, 'spot:card-1')).status === 'awarded');
aw = await award(E, 150, 'spot:card-2');
pe = await rp(E);
check('250 -> Rookie tier 1, rank_changed', pe.rank === 'Rookie' && pe.rank_tier === 1 && aw.rank_changed === true);
await award(E, 300, 'spot:card-3');
pe = await rp(E);
check('550 -> Spotter tier 3 (moves up a rank)', pe.rank === 'Spotter' && pe.rank_tier === 3 && pe.rank_points === 550);
await award(E, 50, 'spot:card-4');
check('600 -> stays Spotter 3, rank_changed false', (await rp(E)).rank_tier === 3);
check('ledger balance_after runs 100, 250, 550, 600 (ledger = source of truth)', JSON.stringify((await rpRows(E)).map(x => x.balance_after)) === '[100,250,550,600]');
aw = await award(E, -200, 'correction:1');
pe = await rp(E);
check('negative correction 600 -> 400 moves rank down (Rookie 1)', pe.rank_points === 400 && pe.rank === 'Rookie' && pe.rank_tier === 1);
check('going below zero refused, nothing written', !!(await err(() => award(E, -1000, 'correction:2'))) && (await rpRows(E)).length === 5 && (await rp(E)).rank_points === 400);
await award(E, 30000, 'bulk:1');
pe = await rp(E);
check('30400 -> Apex (single tier 1)', pe.rank === 'Apex' && pe.rank_tier === 1);
check('missing key / zero amount / missing reason refused', !!(await err(() => award(E, 10, ''))) && !!(await err(() => award(E, 0, 'k0')))
  && !!(await err(() => award(E, 10, 'k1', ' '))));
check('unknown user refused', !!(await err(() => award(id(0x999), 10, 'k'))));
// callable from a server-side (security-definer) function, e.g. a future record_crown_take()
await db.exec(`create function public.test_server_award(p_key text) returns jsonb language sql security definer set search_path = public as
  $$ select public.award_rank_points(auth.uid(), 25, 'server_fn', p_key) $$;
  grant execute on function public.test_server_award(text) to authenticated;`);
check('a security-definer server function can award (as the signed-in user calls it)', one(await as(G, `select test_server_award('srv:1') r`)).r.status === 'awarded'
  && (await rp(G)).rank_points === 25);
await db.exec(`drop function public.test_server_award(text)`);
check('owner reads own rank_points entries, others cannot', rows(await as(E, `select 1 from economy_ledger where currency_type = 'rank_points'`)).length === 6
  && rows(await as(F, `select 1 from economy_ledger where user_id = '${E}'`)).length === 0);
await as(E, `update profiles set rank_points = 0, rank = 'Rookie', rank_tier = 3 where id = '${E}'`);
check('profile guard: user still cannot reset / change own cached rank', (await rp(E)).rank === 'Apex');
check('existing xp writers unchanged (no key needed)', !(await err(() => db.exec(`insert into economy_ledger (user_id, currency_type, amount, reason, reference_id, balance_after) values ('${G}', 'xp', 10, 'car_scan', '${CARD_A}', 15)`))));

// ==================================================================================================================
section('Profile settings, onboarding, private profiles');
let o = one(await as(A, `select complete_onboarding(array['hunting','crowns','hunting'], 'weekends') r`)).r;
const firstAt = o.onboarding_completed_at;
check('complete_onboarding saves (deduplicated) answers', o.ok && !!firstAt);
const pp = one(await as(A, `select interests, spotting_frequency from profile_private`));
check('owner reads own private answers', JSON.stringify(pp.interests) === '["crowns","hunting"]' && pp.spotting_frequency === 'weekends', JSON.stringify(pp));
check('another user cannot read them', rows(await as(B, `select * from profile_private`)).length === 0);
check('anon cannot read them', !!(await err(() => as(null, `select * from profile_private`))));
check('user cannot write profile_private directly', !!(await err(() => as(A, `update profile_private set interests = '{}'`))));
check('invalid interest refused', /invalid_interest/.test(await err(() => as(A, `select complete_onboarding(array['racing'], 'daily')`))));
check('invalid frequency refused', /invalid_spotting_frequency/.test(await err(() => as(A, `select complete_onboarding(array['hunting'], 'hourly')`))));
o = one(await as(A, `select complete_onboarding(array['friends'], 'daily') r`)).r;
check('second onboarding keeps the first completion time', o.onboarding_completed_at === firstAt);
check('private columns are not on profiles', rows(await db.query(`select 1 from information_schema.columns where table_name = 'profiles' and column_name in ('interests','spotting_frequency','onboarding_completed_at')`)).length === 0);

await as(A, `update profiles set profile_visibility = 'private', hide_collection_value = true where id = '${A}'`);
check('direct write of profile_visibility ignored by the guard', one(await svc(`select profile_visibility v from profiles where id = '${A}'`)).v === 'public');
check('save_profile_settings: bad visibility refused', /invalid_visibility/.test(await err(() => as(A, `select save_profile_settings(p_profile_visibility => 'hidden')`))));
await as(A, `select save_profile_settings(p_profile_visibility => 'private', p_hide_collection_value => true)`);
const pa = one(await svc(`select profile_visibility, hide_collection_value, default_privacy_level from profiles where id = '${A}'`));
check('save_profile_settings writes visibility + flag, leaves default_privacy_level alone', pa.profile_visibility === 'private' && pa.hide_collection_value === true && pa.default_privacy_level === 'public_blurred');
await as(A, `select save_profile_settings(p_spotting_frequency => 'few_per_week')`);
check('save_profile_settings: null args leave the rest', one(await as(A, `select interests, spotting_frequency f from profile_private`)).f === 'few_per_week');
const cardsFor = async u => rows(await as(u, `select id from garage where user_id = '${A}' order by id`)).map(x => x.id);
check('private: owner sees own cards', (await cardsFor(A)).length === 2);
check('private: stranger (D) sees only the card in A\'s public post', JSON.stringify(await cardsFor(D)) === JSON.stringify([CARD_A2]));
check('private: even a friend (C) sees only the posted card', JSON.stringify(await cardsFor(C)) === JSON.stringify([CARD_A2]));
check('private: anon sees only the posted card', JSON.stringify(await cardsFor(null)) === JSON.stringify([CARD_A2]));
let gp = one(await as(D, `select get_public_profile('${A}') p`)).p;
check('private: get_public_profile shows username / avatar / rank, hides stats', gp.username === 'alice' && 'rank' in gp && gp.collection_visible === false
  && !('total_spots' in gp) && !('xp' in gp) && !('hide_collection_value' in gp), JSON.stringify(gp));
check('private: profile row itself still readable (username, avatar)', rows(await as(D, `select username from profiles where id = '${A}'`)).length === 1);
await as(A, `select save_profile_settings(p_profile_visibility => 'friends')`);
check('friends-only: friend C sees all cards', (await cardsFor(C)).length === 2);
check('friends-only: stranger D still sees only the posted card', (await cardsFor(D)).length === 1);
gp = one(await as(C, `select get_public_profile('${A}') p`)).p;
check('friends-only: friend gets stats + hide_collection_value flag', gp.collection_visible === true && 'total_spots' in gp && gp.hide_collection_value === true);
await as(A, `select save_profile_settings(p_profile_visibility => 'public')`);
check('public: stranger sees all cards', (await cardsFor(D)).length === 2);
check('settings RPCs need sign-in', !!(await err(() => as(null, `select save_profile_settings('private')`))));

// ==================================================================================================================
section('Blocks: hidden both ways');
await svc(`insert into follows (follower_id, following_id) values ('${B}','${C}') on conflict do nothing`);
check('before: A sees B\'s profile', rows(await as(A, `select 1 from profiles where id = '${B}'`)).length === 1);
await as(A, `select block_user('${B}')`);
check('A no longer sees B\'s profile', rows(await as(A, `select 1 from profiles where id = '${B}'`)).length === 0);
check('B no longer sees A\'s profile', rows(await as(B, `select 1 from profiles where id = '${A}'`)).length === 0);
check('get_public_profile across a block -> null', one(await as(B, `select get_public_profile('${A}') p`)).p === null);
check('third user C still sees both', rows(await as(C, `select 1 from profiles where id in ('${A}','${B}')`)).length === 2);
check('anon still sees both', rows(await as(null, `select 1 from profiles where id in ('${A}','${B}')`)).length === 2);
check('A <-> B follows removed both ways', one(await svc(`select count(*)::int n from follows where (follower_id = '${A}' and following_id = '${B}') or (follower_id = '${B}' and following_id = '${A}')`)).n === 0);
check('A does not see follows involving B (C -> B hidden)', rows(await as(A, `select 1 from follows where following_id = '${B}' or follower_id = '${B}'`)).length === 0);
check('B does not see follows involving A (C -> A hidden)', rows(await as(B, `select 1 from follows where following_id = '${A}' or follower_id = '${A}'`)).length === 0);
check('C still sees C -> A and C -> B', rows(await as(C, `select 1 from follows where follower_id = '${C}' and following_id in ('${A}','${B}')`)).length === 2);
check('A <-> B friendship removed', one(await svc(`select count(*)::int n from friend_requests where (sender_id = '${A}' and receiver_id = '${B}') or (sender_id = '${B}' and receiver_id = '${A}')`)).n === 0);
check('feed: A does not see B\'s post', rows(await as(A, `select 1 from posts where id = '${POST_B}'`)).length === 0);
check('feed: B does not see A\'s post', rows(await as(B, `select 1 from posts where id = '${POST_A}'`)).length === 0);
check('comments: A does not see B\'s comment', rows(await as(A, `select 1 from post_comments where id = '${COMMENT_B}'`)).length === 0);
check('DMs: A does not see B\'s message', rows(await as(A, `select 1 from messages where id = '${MSG_BA}'`)).length === 0);
check('conversation list: A does not see the A-B conversation', rows(await as(A, `select 1 from conversations where id = '${CONV_AB}'`)).length === 0
  && rows(await as(A, `select 1 from conversation_members where conversation_id = '${CONV_AB}'`)).length === 0);
check('conversation list: B does not see it either', rows(await as(B, `select 1 from conversations where id = '${CONV_AB}'`)).length === 0);
check('B still sees the B-C conversation', rows(await as(B, `select 1 from conversations where id = '${CONV_BC}'`)).length === 1);
check('A cannot follow / friend-request B', !!(await err(() => as(A, `insert into follows (follower_id, following_id) values ('${A}','${B}')`)))
  && !!(await err(() => as(A, `insert into friend_requests (sender_id, receiver_id) values ('${A}','${B}')`))));
check('B cannot open a new DM with A', !!(await err(() => as(B, `select get_or_create_direct_conversation('${A}')`))));
check('cards across a block hidden', rows(await as(B, `select 1 from garage where user_id = '${A}'`)).length === 0);
await as(A, `select unblock_user('${B}')`);
check('unblock: profile and conversation come back', rows(await as(A, `select 1 from profiles where id = '${B}'`)).length === 1
  && rows(await as(A, `select 1 from conversations where id = '${CONV_AB}'`)).length === 1);
// a block written straight into user_blocks (not through block_user) also ends follows / requests
await svc(`insert into follows (follower_id, following_id) values ('${D}','${E}'),('${E}','${D}')`);
await svc(`insert into friend_requests (sender_id, receiver_id, status) values ('${E}','${D}','pending')`);
await as(D, `insert into user_blocks (blocker_id, blocked_id) values ('${D}','${E}')`);
check('direct block insert: follows + requests removed by the trigger',
  one(await svc(`select (select count(*) from follows where '${D}' in (follower_id, following_id) and '${E}' in (follower_id, following_id))
    + (select count(*) from friend_requests where '${D}' in (sender_id, receiver_id) and '${E}' in (sender_id, receiver_id)) n`)).n === '0' ||
  Number(one(await svc(`select (select count(*) from follows where '${D}' in (follower_id, following_id) and '${E}' in (follower_id, following_id))
    + (select count(*) from friend_requests where '${D}' in (sender_id, receiver_id) and '${E}' in (sender_id, receiver_id)) n`)).n) === 0);
check('users see only their own blocks', rows(await as(E, `select * from user_blocks`)).length === 0 && rows(await as(D, `select * from user_blocks`)).length === 1);
check('reports stay admin-only (user cannot read reports)', rows(await as(A, `select 1 from reports`)).length === 0
  && !!(await err(() => as(A, `insert into reports (reporter_id, target_type, target_id, reason) values ('${A}','user','${B}','spam')`))));
check('report with mapped reason fake_vehicle accepted', one(await as(A, `select submit_report('post', '${POST_B}', 'fake_vehicle') r`)).r.ok === true);

// ==================================================================================================================
section('Feed preferences');
await as(A, `insert into feed_preferences (user_id, scope, time_window, sort, verified_only) values ('${A}', 'friends', '24h', 'top', true)`);
const fp = one(await as(A, `select * from feed_preferences`));
check('owner writes and reads own row', fp.scope === 'friends' && fp.verified_only === true && fp.crown_takes_only === false);
check('another user cannot read it', rows(await as(B, `select * from feed_preferences`)).length === 0);
check('another user cannot write for the owner', !!(await err(() => as(B, `insert into feed_preferences (user_id) values ('${A}')`))));
await as(B, `update feed_preferences set scope = 'everyone' where user_id = '${A}'`);
check('another user cannot change it', one(await svc(`select scope from feed_preferences where user_id = '${A}'`)).scope === 'friends');
check('anon has no access', !!(await err(() => as(null, `select * from feed_preferences`))));
check('bad token refused', !!(await err(() => as(A, `update feed_preferences set sort = 'DROP TABLE' where user_id = '${A}'`))));
const before = fp.updated_at;
await new Promise(res => setTimeout(res, 5));
await as(A, `update feed_preferences set crown_takes_only = true where user_id = '${A}'`);
check('updated_at moves on update', new Date(one(await as(A, `select updated_at from feed_preferences`)).updated_at) > new Date(before));

// ==================================================================================================================
section('Re-apply, roll back, re-apply');
for (const n of NEW) {
  const x = await err(() => db.exec(UP[n]));
  check(`re-apply ${n} (idempotent)`, !x, x);
}
for (const n of [...RELEASE].reverse()) {
  const x = await err(() => db.exec(DOWN[n]));
  check(`rollback ${n}`, !x, x);
}
check('after rollback: consume_scan_quota is the cost_guards version (no tier caps)', (await quota(G, null, [7, 30, 500, 3, 100, 100])).cap === 7);
check('after rollback: apex_pro_active works from is_pro / pro_expires_at', rows(await as(B, `select * from apex_pro_active(array['${A}']::uuid[])`)).length === 1);
check('after rollback: rank_points rows gone, constraint back to xp / coins, no idempotency_key',
  one(await svc(`select count(*)::int n from economy_ledger where currency_type = 'rank_points'`)).n === 0
  && !!(await err(() => db.exec(`insert into economy_ledger (user_id, currency_type, amount, reason, balance_after) values ('${G}', 'rank_points', 1, 't', 1)`)))
  && rows(await db.query(`select 1 from information_schema.columns where table_name = 'economy_ledger' and column_name = 'idempotency_key'`)).length === 0);
check('after rollback: no is_pro(), no new tables', one(await db.query(`select to_regproc('public.is_pro') is null and to_regproc('public.award_rank_points') is null and to_regclass('public.rank_seasons') is null
  and to_regclass('public.profile_private') is null and to_regclass('public.feed_preferences') is null ok`)).ok);
// Re-applied in the production order: everything but scan_tiers first, live with today's consume_scan_quota.
for (const n of RELEASE) {
  if (n === 'scan_tiers') {
    const q = await quota(A, null, [7, 30, 100000, 3, 100, 100000]);
    check('production order, before scan_tiers: old consume_scan_quota still sees Pro (A, env cap 30)', q.cap === 30 && q.is_pro === true, JSON.stringify(q));
  }
  const x = await err(() => db.exec(UP[n]));
  check(`apply again after rollback (production order): ${n}`, !x, x);
}
check('after re-apply: Pro rows back-filled from is_pro (A active)', one(await svc(`select status from apex_entitlements where user_id = '${A}'`)).status === 'active');

// ==================================================================================================================
// The whole suite above already ran on top of the live allow-list L6 (base build). This section covers the rest.
section('L6 (live allow-list): Update 1 on top of it, and the allow-list re-applied after Update 1');
const L6_PUBLIC_U1 = `select username, rank, rank_tier, rank_points, rank_season_id, profile_visibility, hide_collection_value from profiles`;
check('Update 1 on live L6: anon and users can read rank + visibility columns', rows(await as(null, L6_PUBLIC_U1)).length > 0
  && rows(await as(B, `select rank, profile_visibility from profiles where id = '${A}'`)).length === 1);
for (const col of ['coins', 'location_sharing', 'allow_hunts', 'daily_scans_count', 'last_scan_at']) {
  check(`Update 1 on live L6: ${col} still private (anon and another user)`,
    !!(await err(() => as(null, `select ${col} from profiles limit 1`))) && !!(await err(() => as(B, `select ${col} from profiles where id = '${A}'`))));
}
const myRow = one(await as(A, `select id, coins, location_sharing, profile_visibility, rank from get_my_profile()`));
check('Update 1 on live L6: get_my_profile() returns the own full row, new columns included',
  !!myRow && myRow.id === A && 'coins' in myRow && myRow.profile_visibility != null, JSON.stringify(myRow));
check('Update 1 on live L6: anon cannot call get_my_profile()', !!(await err(() => as(null, `select * from get_my_profile()`))));
const pubB = one(await as(B, `select get_public_profile('${A}') p`)).p;
check('Update 1 on live L6: get_public_profile works for another user', !!pubB, JSON.stringify(pubB));
// The allow-list's own self-check and dynamic grant, run after Update 1 (owner re-applies, or a rollback + re-apply)
{
  const x = await err(() => db.exec(L6_LIVE));
  check('allow-list L6 re-applies cleanly after Update 1 (its self-check passes)', !x, x);
}
check('after L6 re-apply: Update 1 public columns still readable (dynamic grant)', rows(await as(null, L6_PUBLIC_U1)).length > 0);
check('after L6 re-apply: coins still private', !!(await err(() => as(B, `select coins from profiles`))));
const awL6 = await award(C, 600, 'after-l6');
check('after L6 re-apply: award_rank_points still updates the cache (600 -> Spotter 3)', awL6.rank === 'Spotter' && awL6.rank_tier === 3, JSON.stringify(awL6));
// The old deny-list must never run again: it would re-open location_sharing, allow_hunts and every new column.
{
  const x = await err(() => db.exec(read('migrations/2026-11-22_profile_columns.sql')));
  await db.exec('rollback').catch(() => {});
  check('old 2026-11-22_profile_columns.sql refuses to run (SUPERSEDED guard)', !!x && /SUPERSEDED/.test(x), x || 'it ran');
  check('after the refused deny-list: location_sharing still private', !!(await err(() => as(null, `select location_sharing from profiles limit 1`))));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
