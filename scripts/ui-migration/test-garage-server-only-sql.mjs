// Offline SQL test for 2026-12-28_garage_server_only.sql (only record_car_scan creates cards; allowlist reward lock).
// No network, no Supabase, no npm packages: a throwaway database on a local Postgres (psql must be on PATH and reach a
// server through the usual PGHOST / PGPORT / PGUSER variables; the user needs CREATEDB and CREATEROLE). A small
// Supabase-like stub (roles anon / authenticated / service_role, auth.uid() from request.jwt.claims, RLS) with the live
// garage columns, policies and the triggers this file touches. The reward lock it replaces is loaded from the real
// 2026-12-13 migration and checked against the md5 of the live source (read-only catalog query, 2026-12-28).
// Upserts are written the way PostgREST sends them (INSERT ... ON CONFLICT (id) DO UPDATE SET col = EXCLUDED.col).
// Run: PGHOST=... PGPORT=... PGUSER=postgres node scripts/ui-migration/test-garage-server-only-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mig = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8').replace(/\r/g, '');
const LIVE_LOCK_MD5 = '9d490efa9b35b61c2852837384ccf1ad'; // apex_garage_reward_lock prosrc, production 2026-12-28

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SERVER_CARD = '00000000-0000-4000-8000-000000000101';
const B_CARD = '00000000-0000-4000-8000-000000000102';
const NEW_CARD = '00000000-0000-4000-8000-000000000103';
const HIDDEN_CARD = '00000000-0000-4000-8000-000000000104';
const DB = `apex_garage_test_${process.pid}`;

const psql = (sql, db = 'postgres') => spawnSync('psql', ['-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', db], {
  input: sql, encoding: 'utf8',
});

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

// --- stub -------------------------------------------------------------------------------------------------------------
const insertGuardFile = mig('2026-12-13_garage_insert_guard.sql');
const fnBody = (text, name) => {
  const m = text.match(new RegExp(`create or replace function public\\.${name}\\(\\)[\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;`));
  if (!m) throw new Error(`${name} not found`);
  return m;
};
const oldLock = fnBody(insertGuardFile, 'apex_garage_reward_lock');
const oldGuard = fnBody(insertGuardFile, 'apex_garage_insert_guard');

const STUB = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

-- live columns of public.garage (2026-12-28)
create table public.garage (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, make text not null, model text not null,
  year_estimate text not null, color text not null, rarity text not null, image_url text not null, city text not null,
  country text not null, latitude double precision, longitude double precision, horsepower integer,
  top_speed_kmh integer, xp_earned integer default 0, is_minted boolean default false, card_number text,
  scanned_at timestamptz not null default timezone('utc'::text, now()), year text, confidence double precision,
  specs jsonb, body_style text, hidden_at timestamptz, hidden_reason text, image_hash text, xp_awarded integer,
  caption text, recognition_source text, in_catalogue boolean);
alter table public.garage enable row level security;
-- live policies (roles public)
create policy "Garage is viewable by everyone." on public.garage for select using (true);
create policy "Users can insert own cars." on public.garage for insert with check (auth.uid() = user_id);
create policy "Users can update own cars." on public.garage for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own cars." on public.garage for delete using (auth.uid() = user_id);

-- live triggers this file interacts with (insert guard + reward lock from the 2026-12-13 file, source lock, xp compat)
${oldGuard[0]}
create trigger aa_apex_garage_insert_guard before insert on public.garage
  for each row execute function public.apex_garage_insert_guard();
${oldLock[0]}
create trigger aa_apex_garage_reward_lock before update on public.garage
  for each row execute function public.apex_garage_reward_lock();
create function public.apex_garage_source_lock() returns trigger language plpgsql set search_path to 'public', 'pg_temp' as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'INSERT' then new.recognition_source := null; new.in_catalogue := null;
  else new.recognition_source := old.recognition_source; new.in_catalogue := old.in_catalogue; end if;
  return new;
end $$;
create trigger ab_apex_garage_source_lock before insert or update on public.garage
  for each row execute function public.apex_garage_source_lock();
create function public.apex_garage_xp_compat() returns trigger language plpgsql set search_path to 'public', 'pg_temp' as $$
begin
  if NEW.xp_earned is null and NEW.xp_awarded is not null then NEW.xp_earned := NEW.xp_awarded; end if;
  return NEW;
end $$;
create trigger apex_garage_xp_compat before insert or update on public.garage
  for each row execute function public.apex_garage_xp_compat();

-- record_car_scan stand-in: security definer, owned by the database owner, inserts the card like step 8 of the real one
create function public.record_car_scan_stub(p_id uuid, p_make text, p_model text, p_hp integer) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into garage (id, user_id, make, model, year_estimate, color, rarity, card_number, image_url, horsepower,
                      top_speed_kmh, city, country, xp_awarded, image_hash, recognition_source, in_catalogue)
  values (p_id, auth.uid(), p_make, p_model, 'Unknown', 'Black', 'uncommon', 'APX-0001-1234', 'data:image/jpeg;base64,AA',
          p_hp, 0, 'Kanpur', 'India', 100, repeat('a', 64), 'ai_guess', false);
  return p_id;
end $$;
grant execute on function public.record_car_scan_stub(uuid, text, text, integer) to authenticated;
`;

const asUser = uid => `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`;
const asOwner = `reset role; select set_config('request.jwt.claims', '', false);`;
const asService = `set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false);`;

// The app's post-scan save, as PostgREST sends upsert([garagePayload], { onConflict: 'id' }) (useApexStore.ts)
const COLS = ['id', 'user_id', 'make', 'model', 'year_estimate', 'year', 'color', 'rarity', 'card_number', 'image_url',
  'city', 'country', 'latitude', 'longitude', 'horsepower', 'top_speed_kmh', 'xp_earned', 'is_minted', 'scanned_at',
  'body_style', 'confidence', 'specs'];
const appUpsert = (rows) => {
  const vals = rows.map(r => `(${COLS.map(c => r[c] === undefined || r[c] === null ? 'null' : `'${String(r[c]).replace(/'/g, "''")}'`).join(', ')})`);
  return `insert into public.garage (${COLS.join(', ')}) select * from (values ${vals.join(', ')}) v(${COLS.join(', ')}) ` +
    `on conflict (id) do update set ${COLS.map(c => `${c} = excluded.${c}`).join(', ')};`;
};
// the VALUES list is untyped text; cast it like PostgREST's json_populate_recordset would
const typed = sql => sql.replace(/select \* from \(values/, 'select id::uuid, user_id::uuid, make, model, year_estimate, year, color, rarity, card_number, image_url, city, country, latitude::float8, longitude::float8, horsepower::int, top_speed_kmh::int, xp_earned::int, is_minted::boolean, scanned_at::timestamptz, body_style, confidence::float8, specs::jsonb from (values');
const payload = (id, user, over = {}) => ({
  id, user_id: user, make: 'Bugatti', model: 'Chiron', year_estimate: '2023', year: '2023', color: 'Blue',
  rarity: 'mythic', card_number: '#APX-482910', image_url: 'data:image/jpeg;base64,BB', city: 'Lucknow', country: 'India',
  latitude: 26.85, longitude: 80.95, horsepower: 1500, top_speed_kmh: 420, xp_earned: 2000, is_minted: true,
  scanned_at: '2020-01-01T00:00:00Z', body_style: 'SUV', confidence: 0.99, specs: '{"locationSharing":"approx","engine":"W16"}',
  ...over,
});
const upsertSql = rows => typed(appUpsert(rows));

// run one block in a fresh database copy; returns {ok, out, err}
const run = (sql) => {
  const r = psql(sql, DB);
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
};
const val = (sql) => run(`${asOwner}\n${sql}`).out.split('\n').filter(Boolean).pop();

const reset = () => {
  psql(`drop database if exists ${DB};`);
  const c = psql(`create database ${DB};`);
  if (c.status !== 0) throw new Error(`cannot create test database: ${c.stderr}`);
  const s = run(STUB);
  if (!s.ok) throw new Error(`stub failed: ${s.err}`);
};
const NEW_FILE = mig('2026-12-28_garage_server_only.sql');
const ROLLBACK = mig('2026-12-28_garage_server_only_rollback.sql');
const apply = () => run(NEW_FILE);

try {
  // 0. the file this replaces is the live version
  check('2026-12-13 reward lock in the repo = live source (md5)',
    crypto.createHash('md5').update(oldLock[1]).digest('hex') === LIVE_LOCK_MD5);

  // 1. Before: the app can insert a card of its own (today's hole)
  reset();
  let r = run(`${asUser(A)}\n${upsertSql([payload(NEW_CARD, A)])}`);
  check('before: app upsert with a new id adds a card', r.ok && val(`select count(*) from garage where id = '${NEW_CARD}'`) === '1', r.err);
  check('before: that card is common, 0 XP (insert guard)', val(`select rarity || ' ' || xp_earned from garage where id = '${NEW_CARD}'`) === 'common 0');
  check('before: but horsepower 1500 sticks (mission m6/m7)', val(`select horsepower from garage where id = '${NEW_CARD}'`) === '1500');

  // 2. Apply
  reset();
  r = apply();
  check('migration applies', r.ok, r.err);
  r = apply();
  check('migration applies twice', r.ok, r.err);
  check('old insert policy replaced by the narrow one', val(`select string_agg(policyname, ',') from pg_policies where tablename = 'garage' and cmd = 'INSERT'`) === 'Users can only save over their own cards.');

  // 3. The scan still creates cards; the app can no longer
  r = run(`${asUser(A)}\nselect public.record_car_scan_stub('${SERVER_CARD}', 'Mercedes-Benz', 'C-Class', 0);`);
  check('record_car_scan (security definer) still creates a card', r.ok && val(`select count(*) from garage where id = '${SERVER_CARD}'`) === '1', r.err);
  r = run(`${asUser(A)}\n${upsertSql([payload(NEW_CARD, A)])}`);
  check('app upsert with a new id is refused (RLS)', !r.ok && /row-level security/.test(r.err), r.err || 'it went through');
  check('  ... and nothing was added', val(`select count(*) from garage where id = '${NEW_CARD}'`) === '0');
  r = run(`${asUser(A)}\ninsert into garage (user_id, make, model, year_estimate, color, rarity, image_url, city, country) values ('${A}', 'Ferrari', 'F40', '1990', 'Red', 'mythic', '', 'X', 'Y');`);
  check('plain app insert is refused', !r.ok && /row-level security/.test(r.err), r.err || 'it went through');
  r = run(`${asService}\ninsert into garage (user_id, make, model, year_estimate, color, rarity, image_url, city, country) values ('${A}', 'Honda', 'City', '2020', 'White', 'common', '', 'X', 'Y');`);
  check('service role can still insert (corrections, admin)', r.ok, r.err);

  // 4. The app's normal save after a scan (upsert on the server's id) still works
  r = run(`${asUser(A)}\n${upsertSql([payload(SERVER_CARD, A)])}`);
  check('app upsert on the scan\'s own card id still works', r.ok, r.err);
  const after = val(`select concat_ws('|', make, model, rarity, xp_earned, xp_awarded, to_char(scanned_at, 'YYYY'), image_hash = repeat('a', 64), recognition_source, user_id) from garage where id = '${SERVER_CARD}'`);
  check('  ... make, model, rarity, XP, date, photo hash, source, owner unchanged',
    after === `Mercedes-Benz|C-Class|uncommon|0|100|${new Date().getUTCFullYear()}|t|ai_guess|${A}`, after);
  const saved = val(`select concat_ws('|', city, latitude, card_number, is_minted, specs->>'engine', image_url) from garage where id = '${SERVER_CARD}'`);
  check('  ... location, card number, minted, specs, photo saved', saved === 'Lucknow|26.85|#APX-482910|t|W16|data:image/jpeg;base64,BB', saved);
  const filled = val(`select concat_ws('|', horsepower, top_speed_kmh, body_style, confidence) from garage where id = '${SERVER_CARD}'`);
  check('  ... empty horsepower / top speed / body style / confidence filled once', filled === '1500|420|SUV|0.99', filled);

  // 5. Fill-once: a second save cannot change them
  r = run(`${asUser(A)}\nupdate garage set horsepower = 9999, top_speed_kmh = 999, body_style = 'Coupe', confidence = 1 where id = '${SERVER_CARD}';`);
  const refilled = val(`select concat_ws('|', horsepower, top_speed_kmh, body_style, confidence) from garage where id = '${SERVER_CARD}'`);
  check('set values cannot be changed by the app later', r.ok && refilled === '1500|420|SUV|0.99', refilled);
  r = run(`${asUser(A)}\nupdate garage set caption = 'Spotted today', specs = specs || '{"locationSharing":"hidden"}' where id = '${SERVER_CARD}';`);
  check('caption and specs (location choice) still editable', r.ok && val(`select caption || '|' || (specs->>'locationSharing') from garage where id = '${SERVER_CARD}'`) === 'Spotted today|hidden', r.err);

  // 6. Moderation and ownership
  run(`${asOwner}\ninsert into garage (id, user_id, make, model, year_estimate, color, rarity, image_url, city, country, hidden_at, hidden_reason) values ('${HIDDEN_CARD}', '${A}', 'BMW', 'M3', '2020', 'Grey', 'rare', '', 'X', 'Y', now(), 'reported');`);
  r = run(`${asUser(A)}\nupdate garage set hidden_at = null, hidden_reason = null where id = '${HIDDEN_CARD}';`);
  check('app cannot un-hide a card moderation hid', r.ok && val(`select hidden_at is not null and hidden_reason = 'reported' from garage where id = '${HIDDEN_CARD}'`) === 't', r.err);
  r = run(`${asUser(A)}\nupdate garage set user_id = '${B}', id = '${NEW_CARD}' where id = '${HIDDEN_CARD}';`);
  check('app cannot move a card to another user or id', val(`select user_id || '|' || id from garage where id = '${HIDDEN_CARD}'`) === `${A}|${HIDDEN_CARD}`, r.err);
  run(`${asOwner}\ninsert into garage (id, user_id, make, model, year_estimate, color, rarity, image_url, city, country) values ('${B_CARD}', '${B}', 'Audi', 'R8', '2020', 'Red', 'epic', '', 'X', 'Y');`);
  r = run(`${asUser(A)}\nupdate garage set city = 'Nowhere' where id = '${B_CARD}';`);
  check('app cannot edit someone else\'s card', val(`select city from garage where id = '${B_CARD}'`) === 'X', r.err);
  r = run(`${asUser(A)}\n${upsertSql([payload(B_CARD, A)])}`);
  check('app upsert on someone else\'s card id is refused', !r.ok, 'it went through');
  r = run(`${asOwner}\nupdate garage set rarity = 'legendary', horsepower = 700 where id = '${SERVER_CARD}';`);
  check('owner / security-definer writes are not limited', val(`select rarity || '|' || horsepower from garage where id = '${SERVER_CARD}'`) === 'legendary|700', r.err);

  // 7. Deleting your own card still works
  r = run(`${asUser(A)}\ndelete from garage where id = '${HIDDEN_CARD}';`);
  check('app can still delete its own card', r.ok && val(`select count(*) from garage where id = '${HIDDEN_CARD}'`) === '0', r.err);

  // 8. A changed reward lock stops the migration with nothing changed
  reset();
  run(`${asOwner}\ncreate or replace function public.apex_garage_reward_lock() returns trigger language plpgsql as $$ begin return new; end $$;`);
  r = apply();
  check('hand-edited reward lock: migration stops', !r.ok && /nothing changed/.test(r.err), r.err || 'it applied');
  check('  ... old insert policy still there', val(`select string_agg(policyname, ',') from pg_policies where tablename = 'garage' and cmd = 'INSERT'`) === 'Users can insert own cars.');

  // 9. Rollback
  reset();
  apply();
  r = run(ROLLBACK);
  check('rollback applies', r.ok, r.err);
  check('rollback puts back the exact 2026-12-13 reward lock',
    val(`select md5(prosrc) from pg_proc where proname = 'apex_garage_reward_lock'`) === LIVE_LOCK_MD5);
  r = run(`${asUser(A)}\n${upsertSql([payload(NEW_CARD, A)])}`);
  check('after rollback the app can insert again (as before)', r.ok, r.err);
  check('  ... helper function removed', val(`select count(*) from pg_proc where proname = 'apex_garage_card_is_mine'`) === '0');
  r = apply();
  r = apply();
  check('re-apply after rollback', r.ok && val(`select string_agg(policyname, ',') from pg_policies where tablename = 'garage' and cmd = 'INSERT'`) === 'Users can only save over their own cards.', r.err);
} finally {
  psql(`drop database if exists ${DB};`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
