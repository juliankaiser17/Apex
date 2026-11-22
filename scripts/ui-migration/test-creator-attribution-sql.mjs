// Offline SQL test for 2026-11-22_creator_attribution.sql (attach_referral; DECISIONS D29). PGlite + a Supabase-like
// stub, the cost-guards rate helper (copied), the real 2026-11-22_apex_pro.sql and the webhook function for the
// "locked after a purchase" and "eligible at the first purchase" rules. No network.
// Run: node scripts/ui-migration/test-creator-attribution-sql.mjs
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
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [U1, U2, U3, U4, U5, U6, U7, CREATOR_ACC] = [1, 2, 3, 4, 5, 6, 7, 99].map(id);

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
create table public.profiles (id uuid primary key);
create table public.apex_settings (key text primary key, value text not null, updated_at timestamptz not null default now());
create table public.apex_entitlements (user_id uuid primary key references public.profiles (id) on delete cascade,
  is_pro boolean not null default false, pro_expires_at timestamptz, product_id text, store text, environment text,
  updated_at timestamptz not null default now());
-- from 2026-11-21_cost_guards.sql
create table public.apex_rate_counters (bucket text not null, window_start timestamptz not null, hits integer not null default 0,
  primary key (bucket, window_start));
alter table public.apex_rate_counters enable row level security;
revoke all on public.apex_rate_counters from anon, authenticated;
create or replace function public.apex_rate_hit(p_bucket text, p_max integer, p_window_seconds integer) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); v_hits integer;
begin
  insert into public.apex_rate_counters as c (bucket, window_start, hits) values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = c.hits + 1 returning c.hits into v_hits;
  return v_hits;
end; $$;
revoke all on function public.apex_rate_hit(text, integer, integer) from public, anon, authenticated;
insert into public.profiles values ('${U1}'),('${U2}'),('${U3}'),('${U4}'),('${U5}'),('${U6}'),('${U7}'),('${CREATOR_ACC}');
grant service_role to postgres;`);
await db.exec(read('2026-11-22_apex_pro.sql'));
await db.exec(read('2026-11-22_creator_attribution.sql'));
await db.exec(`insert into public.creators (code, handle, platform, user_id, active) values
  ('speedhk', '@SpeedHK', 'tiktok', '${CREATOR_ACC}', true),
  ('ukspots', '@uk.spots', 'youtube', null, true),
  ('oldcode', '@gone', 'tiktok', null, false)`);

async function asUser(u, sql, params = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: u, role: 'authenticated' })}', false)`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role; select set_config('request.jwt.claims', '', false)"); }
}
const attach = async (u, raw, code) => (await asUser(u, 'select public.attach_referral($1, $2) r', [raw, code])).rows[0].r;
const ref = async u => (await db.query('select r.*, c.code from public.referrals r left join public.creators c on c.id = r.creator_id where r.user_id = $1', [u])).rows[0];

// install referrer
let r = await attach(U1, 'utm_source=tiktok&utm_campaign=speedhk', null);
check('referrer with a creator code as campaign -> attached, public handle only', r.status === 'attached' && r.handle === '@SpeedHK' && Object.keys(r).length === 2, JSON.stringify(r));
let row = await ref(U1);
check('  stored: source install_referrer, raw, utm_source, utm_campaign, not locked', row.source === 'install_referrer' && row.raw_referrer === 'utm_source=tiktok&utm_campaign=speedhk' && row.utm_source === 'tiktok' && row.utm_campaign === 'speedhk' && row.locked_at === null);
r = await attach(U1, null, 'ukspots');
check('a second attribution never overwrites -> exists', r.status === 'exists' && (await ref(U1)).code === 'speedhk');
r = await attach(U2, 'utm_source%3Dyoutube%26utm_campaign%3Duk.spots', null);
check('still URL-encoded referrer, campaign = handle without "@" -> attached', r.status === 'attached' && (await ref(U2)).code === 'ukspots', JSON.stringify(r));
r = await attach(U3, 'utm_source=google-play&utm_medium=organic', null);
check('organic install -> no_creator, nothing stored', r.status === 'no_creator' && !(await ref(U3)));
r = await attach(U3, 'utm_source=tiktok&utm_campaign=oldcode', null);
check('inactive creator via referrer -> no_creator', r.status === 'no_creator' && !(await ref(U3)));
r = await attach(U3, "utm_source=x&utm_campaign=speedhk' or 1=1--", null);
check('campaign with odd characters is ignored -> no_creator', r.status === 'no_creator');
// creator code
r = await attach(U3, null, '  SpeedHK ');
check('creator code: case-insensitive and trimmed -> attached', r.status === 'attached' && (await ref(U3)).source === 'creator_code');
check('  a code stores no referrer fields', (await ref(U3)).raw_referrer === null && (await ref(U3)).utm_campaign === null);
r = await attach(U4, null, 'nosuchcode');
check('unknown code -> not_found', r.status === 'not_found' && !(await ref(U4)));
r = await attach(U4, null, 'oldcode');
check('inactive code -> not_found', r.status === 'not_found');
r = await attach(U4, null, 'x');
check('malformed code -> not_found', r.status === 'not_found');
r = await attach(U4, 'utm_source=google-play&utm_medium=organic', 'ukspots');
check('organic referrer + a code in the same call -> the code wins', r.status === 'attached' && (await ref(U4)).source === 'creator_code');
// self-referral
r = await attach(CREATOR_ACC, null, 'speedhk');
check('a creator\'s own account cannot use their code -> self', r.status === 'self' && !(await ref(CREATOR_ACC)));
r = await attach(CREATOR_ACC, 'utm_source=tiktok&utm_campaign=speedhk', null);
check('  nor their own link', r.status === 'self');
// locked after a purchase (sandbox included), and the webhook's eligibility
await db.exec('set role service_role');
await db.query(`select public.apex_apply_revenuecat_event($1::jsonb)`, [JSON.stringify({ id: 'e5', type: 'INITIAL_PURCHASE', app_user_id: U5, environment: 'SANDBOX', entitlement_ids: ['pro'], purchased_at_ms: Date.now(), event_timestamp_ms: Date.now(), expiration_at_ms: Date.now() + 86400000 })]);
await db.exec('reset role');
r = await attach(U5, null, 'speedhk');
check('any purchase event (even sandbox) locks out a later code -> locked', r.status === 'locked' && !(await ref(U5)));
r = await attach(U6, null, 'speedhk');
await db.exec('set role service_role');
await db.query(`select public.apex_apply_revenuecat_event($1::jsonb)`, [JSON.stringify({ id: 'e6', type: 'INITIAL_PURCHASE', app_user_id: U6, environment: 'PRODUCTION', entitlement_ids: ['pro'], purchased_at_ms: Date.now() + 1000, event_timestamp_ms: Date.now() + 1000, expiration_at_ms: Date.now() + 86400000, price: 3.99 })]);
await db.exec('reset role');
row = await ref(U6);
check('code before the first purchase: the webhook locks it as eligible, creator on the event', row.locked_at !== null && row.eligible === true && (await db.query("select creator_id from public.subscription_events where event_id='e6'")).rows[0].creator_id === row.creator_id);
// access
let denied = false;
await db.exec('set role anon');
try { await db.query("select public.attach_referral('utm_source=a&utm_campaign=speedhk', null)"); } catch { denied = true; }
await db.exec('reset role');
check('anon cannot call attach_referral', denied);
denied = false;
try { await asUser(id(12345), "select public.attach_referral(null, 'speedhk')"); } catch (e) { denied = e.code === '42501'; }
check('a signed-in id without a profile is refused (42501)', denied);
denied = false;
try { await asUser(U7, 'select * from public.creators'); } catch { denied = true; }
check('creators stay unreadable to users (codes validated only through the function)', denied);
// rate limit
for (let i = 0; i < 19; i++) await attach(U7, null, 'nosuchcode');
r = await attach(U7, null, 'nosuchcode');
check('20 calls a day are answered', r.status === 'not_found');
r = await attach(U7, null, 'speedhk');
check('the 21st call -> too_many (code guessing capped), nothing stored', r.status === 'too_many' && !(await ref(U7)));
// rollback
await db.exec(read('2026-11-22_creator_attribution_rollback.sql'));
check('rollback drops only the function; referrals stay', (await db.query("select count(*)::int n from pg_proc where proname='attach_referral'")).rows[0].n === 0 && (await db.query('select count(*)::int n from public.referrals')).rows[0].n >= 4);
await db.exec(read('2026-11-22_creator_attribution.sql'));
check('applies again after the rollback', true);

console.log(`\ncreator attribution SQL: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
