// Offline SQL test for 2026-12-18_looks.sql (Looks, DECISIONS D62). PGlite (WebAssembly Postgres, dev only), a small
// Supabase-like stub (roles, auth.uid(), RLS, the live profiles column grants) and the real helper functions the
// migration relies on, copied from their own migration files at run time: apex_profile_guard (cost_guards),
// apex_is_admin / apex_blocked_with_me (moderation), apex_is_friend_of_me / apex_can_see_collection (profile_settings).
// No network. Run: node scripts/ui-migration/test-looks-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const MIGRATION = read('2026-12-18_looks.sql');
const ROLLBACK = read('2026-12-18_looks_rollback.sql');
const fnFrom = (file, name) => {
  const src = read(file);
  const i = src.indexOf(`create or replace function public.${name}(`);
  if (i < 0) throw new Error(`${name} not found in ${file}`);
  return src.slice(i, src.indexOf('$$;', src.indexOf('$$', i) + 2) + 3);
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
const D = '00000000-0000-4000-8000-00000000000d';
const FRIENDS = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map((_, i) => `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`);

const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create table public.profiles (
  id uuid primary key, username text, display_name text, avatar_url text, city text, country text,
  allow_hunts boolean default true, default_privacy_level text, updated_at timestamptz,
  xp int default 0, level int default 1, coins int default 50, streak_days int default 0, total_spots int default 0,
  rarest_find text default 'None', created_at timestamptz default now(),
  rank text, rank_tier smallint, rank_points int default 0, profile_visibility text not null default 'public');
alter table public.profiles enable row level security;
create policy p_sel on public.profiles for select using (true);
create policy p_ins on public.profiles for insert with check (auth.uid() = id);
create policy p_upd on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
-- live since 2026-12-08: only the allow-listed columns are readable
revoke select on public.profiles from public, anon, authenticated;
grant select (id, username, display_name, avatar_url, level, xp, total_spots, rarest_find, streak_days, city, country,
              created_at, rank, rank_tier, rank_points, profile_visibility) on public.profiles to anon, authenticated;
create table public.garage (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles (id) on delete cascade,
  make text, model text, rarity text, city text, country text, image_url text, scanned_at timestamptz default now());
alter table public.garage enable row level security;
create policy g_del on public.garage for delete using (auth.uid() = user_id);
create table public.friend_requests (id uuid primary key default gen_random_uuid(), sender_id uuid, receiver_id uuid, status text);
create table public.user_blocks (blocker_id uuid, blocked_id uuid);
create table public.apex_admins (user_id uuid primary key);
create table public.apex_entitlements (user_id uuid primary key references public.profiles (id) on delete cascade,
  is_pro boolean not null default false, pro_expires_at timestamptz);
create or replace function public.apex_pro_active(p_user_ids uuid[]) returns setof uuid language sql stable security definer
  set search_path = public, pg_temp as $$
  select e.user_id from public.apex_entitlements e where e.user_id = any (p_user_ids[1:500]) and e.is_pro and e.pro_expires_at > now() $$;
create or replace function public.apex_avatar_allowed(p_url text, p_user uuid) returns boolean language sql stable as $$ select true $$;
${fnFrom('2026-11-27_moderation.sql', 'apex_is_admin')}
${fnFrom('2026-11-27_moderation.sql', 'apex_blocked_with_me')}
${fnFrom('2026-12-06_profile_settings.sql', 'apex_is_friend_of_me')}
${fnFrom('2026-12-06_profile_settings.sql', 'apex_can_see_collection')}
${fnFrom('2026-11-21_cost_guards.sql', 'apex_profile_guard')}
create policy g_sel on public.garage for select using (public.apex_can_see_collection(user_id));
create trigger aa_apex_profile_guard before insert or update on public.profiles for each row execute function public.apex_profile_guard();
insert into public.profiles (id, username) values ('${A}','a'),('${B}','b'),('${C}','c'),('${D}','d')
  ${FRIENDS.map((f, i) => `,('${f}','f${i}')`).join('')};
grant service_role to postgres;
`;

process.on('unhandledRejection', e => { console.log(`FAIL  crashed: ${e?.code ?? ''} ${e?.message ?? e}`); process.exit(1); });
const db = new PGlite();
await db.exec(STUB);

// ---- preconditions: a database without Update 1 is refused with a message ----
{
  const bare = new PGlite();
  await bare.exec(STUB.replace(/create or replace function public\.apex_can_see_collection[\s\S]*?\$\$;/, '').replace(/create policy g_sel[^;]*;/, ''));
  let msg = '';
  try { await bare.exec(MIGRATION); } catch (e) { msg = String(e.message); }
  check('refused without apex_can_see_collection, with a message', msg.includes('apply these first') && msg.includes('apex_can_see_collection'), msg);
  await bare.close();
}

await db.exec(MIGRATION);
check('migration applies (self-check passed)', true);
await db.exec(MIGRATION);
check('migration applies twice (idempotent)', (await db.query('select count(*)::int n from public.cosmetic_items')).rows[0].n === 36);

const as = async (uid, sql, params = []) => {
  await db.exec(uid === 'anon' ? 'set role anon' : 'set role authenticated');
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [uid === 'anon' ? '' : JSON.stringify({ sub: uid })]);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claims', '', false)`); }
};
const fails = async (uid, sql, params = []) => { try { await as(uid, sql, params); return ''; } catch (e) { return `${e.code ?? ''} ${e.message}`; } };
const claim = async uid => (await as(uid, 'select public.claim_looks() r')).rows[0].r;
const looks = async (uid, ids) => (await as(uid, 'select * from public.profile_looks($1::uuid[]) order by user_id', [ids])).rows;
const cards = async (uid, rows) => { for (const r of rows) await db.query('insert into public.garage (user_id, rarity, city, country) values ($1,$2,$3,$4)', [uid, r.rarity ?? 'common', r.city ?? null, r.country ?? null]); };
const setRank = (uid, rank) => db.query('update public.profiles set rank = $2 where id = $1', [uid, rank]);
const pro = (uid, days) => db.query(`insert into public.apex_entitlements (user_id, is_pro, pro_expires_at) values ($1, true, now() + ($2 || ' days')::interval)
  on conflict (user_id) do update set is_pro = true, pro_expires_at = excluded.pro_expires_at`, [uid, String(days)]);

// ---- no direct access ----
check('anon cannot read cosmetic_items', (await fails('anon', 'select * from public.cosmetic_items')).includes('permission denied'));
check('authenticated cannot read user_cosmetics', (await fails(A, 'select * from public.user_cosmetics')).includes('permission denied'));
check('authenticated cannot insert into user_cosmetics', (await fails(A, `insert into public.user_cosmetics values ('${A}', 'apex')`)).includes('permission denied'));
check('nobody reads profiles.equipped_banner / cover_card_id directly',
  (await fails(B, 'select equipped_banner from public.profiles')).includes('permission denied') &&
  (await fails('anon', 'select cover_card_id from public.profiles')).includes('permission denied'));
check('the allow-listed columns are still readable', (await as(B, 'select username from public.profiles where id = $1', [A])).rows[0]?.username === 'a');
check('anon cannot claim or equip', (await fails('anon', 'select public.claim_looks()')).includes('permission denied') &&
  (await fails('anon', `select public.equip_look('fx', 'lap')`)).includes('permission denied'));

// ---- claim: free looks, then goals ----
let r = await claim(A);
check('a new user owns the two free looks', JSON.stringify(r.owned) === '["lanes","lap"]' && r.new.length === 2, JSON.stringify(r));
r = await claim(A);
check('claiming again grants nothing new', r.new.length === 0 && r.owned.length === 2);
await cards(A, Array.from({ length: 9 }, () => ({})));
check('9 spots: no Tread yet', !(await claim(A)).owned.includes('tread'));
await cards(A, [{}]);
check('10 spots: Tread', (await claim(A)).new.join() === 'tread');
await cards(A, Array.from({ length: 15 }, () => ({})));
check('25 spots: Chequered flag', (await claim(A)).new.join() === 'flag');
await cards(A, [{ rarity: 'Rare' }]);
check('a Rare card unlocks no rarity look', (await claim(A)).new.length === 0);
await cards(A, [{ rarity: ' EPIC ' }]);
check('an Epic card (any case) unlocks Orbit', (await claim(A)).new.join() === 'orbit');
await cards(A, [{ rarity: 'legendary' }]);
check('a Legendary card unlocks Pinstripe and Gold pinstripe', (await claim(A)).new.join() === 'pin,pinstripe');
await cards(B, [{ rarity: 'mythic' }]);
check('a Mythic card first unlocks every rarity look at once', JSON.stringify((await claim(B)).new) === '["apex","apexline","lanes","lap","orbit","pin","pinstripe"]');
await cards(C, [{ city: 'Springfield', country: 'US' }, { city: 'springfield ', country: 'us' }, { city: '' }, { city: 'Paris', country: 'FR' }]);
check('2 distinct cities: no Contours', !(await claim(C)).owned.includes('contour'));
await cards(C, [{ city: 'Springfield', country: 'AU' }]);
check('the same city name in another country counts: Contours', (await claim(C)).new.join() === 'contour');
for (const f of FRIENDS.slice(0, 4)) await db.query(`insert into public.friend_requests (sender_id, receiver_id, status) values ($1, $2, 'accepted')`, [D, f]);
await db.query(`insert into public.friend_requests (sender_id, receiver_id, status) values ($1, $2, 'accepted')`, [FRIENDS[0], D]);
await db.query(`insert into public.friend_requests (sender_id, receiver_id, status) values ($1, $2, 'pending')`, [D, FRIENDS[5]]);
check('4 friends (a duplicate both ways, a pending one): no Sonar', !(await claim(D)).owned.includes('sonar'));
await db.query(`insert into public.friend_requests (sender_id, receiver_id, status) values ($1, $2, 'accepted')`, [FRIENDS[4], D]);
check('5 accepted friends: Sonar', (await claim(D)).new.join() === 'sonar');
await setRank(D, 'Spotter');
check('Spotter: Chequered', (await claim(D)).new.join() === 'check');
await setRank(D, 'Ace');
check('Ace: Start lights, Rev Needle and Circuit at once', (await claim(D)).new.join() === 'circuit,lights,rev');
await setRank(D, 'Rookie');
check('a lower rank later keeps what was earned', (await claim(D)).owned.includes('circuit'));
await db.query('delete from public.garage where user_id = $1', [A]);
check('deleting the cards keeps the looks', (await claim(A)).owned.includes('pinstripe'));
check('the app cannot set its own rank to unlock (profile guard)', (await as(C, `update public.profiles set rank = 'Apex' where id = $1`, [C]), (await claim(C)).owned.includes('circuit') === false));

// ---- equip ----
const equip = (uid, slot, item) => as(uid, 'select public.equip_look($1, $2) r', [slot, item]);
check('a free look not earned: 42501', (await fails(C, `select public.equip_look('banner', 'apexline')`)).startsWith('42501'));
check('an fx look in the banner slot: 22023', (await fails(A, `select public.equip_look('banner', 'orbit')`)).startsWith('22023'));
check('an unknown slot: 22023', (await fails(A, `select public.equip_look('frame', 'orbit')`)).startsWith('22023'));
check('an unknown look: 22023', (await fails(A, `select public.equip_look('fx', 'nope')`)).startsWith('22023'));
check('a Pro look without Pro: 42501', (await fails(A, `select public.equip_look('banner', 'nightdrive')`)).startsWith('42501'));
await equip(A, 'fx', 'orbit');
await pro(A, 30);
await equip(A, 'banner', 'nightdrive');
let seen = await looks(B, [A]);
check('B sees A wearing Night Drive and Orbit', seen.length === 1 && seen[0].banner === 'nightdrive' && seen[0].avatar_fx === 'orbit', JSON.stringify(seen));
check('anon sees the same', (await looks('anon', [A]))[0]?.banner === 'nightdrive');
await db.query(`update public.apex_entitlements set pro_expires_at = now() - interval '1 minute' where user_id = $1`, [A]);
seen = await looks(B, [A]);
check('Pro ended: the Pro banner reads as none, the free fx stays', seen[0].banner === null && seen[0].avatar_fx === 'orbit', JSON.stringify(seen));
check('  and A cannot put on another Pro look', (await fails(A, `select public.equip_look('fx', 'nitro')`)).startsWith('42501'));
check('  but can still take it off and put on free ones', (await equip(A, 'banner', 'pinstripe'), (await looks(B, [A]))[0].banner === 'pinstripe'));
await equip(A, 'banner', 'nightdrive').catch(() => {});
await pro(A, 30);
await equip(A, 'banner', 'nightdrive');
check('Pro renewed: Night Drive shows again', (await looks(B, [A]))[0].banner === 'nightdrive');
await equip(A, 'fx', null);
check('null takes the fx off', (await looks(B, [A]))[0].avatar_fx === null);
check('a direct update by the app does not stick (profile guard)',
  (await as(B, `update public.profiles set equipped_banner = 'ascension', equipped_avatar_fx = 'aura' where id = $1`, [B]),
   (await db.query('select equipped_banner, equipped_avatar_fx from public.profiles where id = $1', [B])).rows[0].equipped_banner === null));
check('users with nothing on are left out', (await looks(B, [B, C])).length === 0);

// ---- blocks ----
await db.query('insert into public.user_blocks values ($1, $2)', [A, C]);
check('A blocked C: C does not get A', (await looks(C, [A])).length === 0);
await equip(C, 'fx', 'lap');
check('  and A does not get C', (await looks(A, [C])).length === 0);
check('  others still do', (await looks(B, [A, C])).length === 2);

// ---- cover ----
const [bCard] = (await db.query('select id from public.garage where user_id = $1 limit 1', [B])).rows;
check("someone else's card as cover: 42501", (await fails(A, 'select public.set_profile_cover($1)', [bCard.id])).startsWith('42501'));
await cards(A, [{ rarity: 'epic' }]);
const [aCard] = (await db.query('select id from public.garage where user_id = $1 limit 1', [A])).rows;
await as(A, 'select public.set_profile_cover($1)', [aCard.id]);
check('own card as cover; a public profile shows it', (await looks(B, [A]))[0].cover_card_id === aCard.id);
check('  the cover card is readable through the garage RLS', (await as(B, 'select id from public.garage where id = $1', [aCard.id])).rows.length === 1);
await db.query(`update public.profiles set profile_visibility = 'friends' where id = $1`, [A]);
check('friends-only profile: a stranger gets no cover', (await looks(B, [A]))[0].cover_card_id === null);
await db.query(`insert into public.friend_requests (sender_id, receiver_id, status) values ($1, $2, 'accepted')`, [A, B]);
check('  a friend gets it', (await looks(B, [A]))[0].cover_card_id === aCard.id);
await db.query(`update public.profiles set profile_visibility = 'private' where id = $1`, [A]);
check('private profile: the friend gets no cover, the owner does', (await looks(B, [A]))[0].cover_card_id === null && (await looks(A, [A]))[0].cover_card_id === aCard.id);
await as(A, 'delete from public.garage where id = $1', [aCard.id]);
check('deleting the cover card clears it', (await db.query('select cover_card_id from public.profiles where id = $1', [A])).rows[0].cover_card_id === null);
await as(A, 'select public.set_profile_cover(null)');
check('cover null is allowed', true);

// ---- limit ----
const many = Array.from({ length: 250 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
check('at most 200 ids are read (the rest ignored, no error)', (await looks(B, [...many, A])).length === 0 && (await looks(B, [A, ...many])).length === 1);

// ---- rollback ----
await db.exec(ROLLBACK);
const gone = (await db.query(`select to_regclass('public.cosmetic_items') t, to_regclass('public.user_cosmetics') u, to_regprocedure('public.profile_looks(uuid[])') f,
  exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'equipped_banner') c`)).rows[0];
check('rollback removes tables, functions and columns', gone.t === null && gone.u === null && gone.f === null && gone.c === false);
await db.exec(MIGRATION);
check('the migration applies again after the rollback', (await claim(A)).owned.includes('lap'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
