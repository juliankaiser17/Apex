// Offline SQL test for 2026-12-21_carnet_outside.sql (window 10, D59 / DECISIONS D64). PGlite (WebAssembly Postgres,
// dev only) with a Supabase-like stub: roles, auth.uid(), default grants, RLS. Real files loaded at run time: the
// window 9 budget migration, the saved record_car_scan (db/record_car_scan.sql) + the 2026-12-06 uuid fix, then this
// migration. Stubs: record_car_scan's XP / score helpers, and a stand-in for derive_authoritative_rarity (its live text
// is not in the repository; it behaves as the proposal describes: "m3" rare, "supra" rare, "golf r" uncommon,
// "ford gt" legendary, F40 / F50 / Enzo / LaFerrari mythic, everything else common). The migration's own self-check
// compares the approved table against the live function at apply time.
// No network. Run: node scripts/ui-migration/test-carnet-outside-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db', rel), 'utf8');
const MIGRATION = read('migrations/2026-12-21_carnet_outside.sql');
const ROLLBACK = read('migrations/2026-12-21_carnet_outside_rollback.sql');

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
process.on('unhandledRejection', e => {
  console.error(`harness error: ${e?.message || e}`);
  process.exit(2);
});

const A = '00000000-0000-4000-8000-00000000000a';
const XP = { common: 100, uncommon: 200, rare: 400, epic: 700, legendary: 1000, mythic: 1500 };
const DERIVE_STANDIN = `
create or replace function public.derive_authoritative_rarity(p_make text, p_model text, p_year text, p_conf double precision)
returns text language plpgsql immutable as $$
declare m text := upper(btrim(coalesce(p_make, ''))); d text := upper(btrim(coalesce(p_model, '')));
begin
  if m = 'FERRARI' and d in ('F40', 'F50', 'ENZO', 'LAFERRARI') then return 'mythic'; end if;
  if m = 'FORD' and d = 'GT' then return 'legendary'; end if;
  if m = 'BMW' and d ~ '^M[2-8]' then return 'rare'; end if;
  if m = 'TOYOTA' and d like '%SUPRA%' then return 'rare'; end if;
  if m = 'VOLKSWAGEN' and d = 'GOLF R' then return 'uncommon'; end if;
  return 'common';
end $$;`;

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
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create function public.uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';

create table public.profiles (id uuid primary key, username text, xp integer not null default 0, level integer not null default 1,
  total_spots integer not null default 0, rarest_find text, updated_at timestamptz);
create table public.garage (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles (id),
  make text not null, model text, year_estimate text, color text, rarity text, card_number text unique, image_url text,
  horsepower integer, top_speed_kmh integer, city text, country text, latitude double precision, longitude double precision,
  xp_awarded integer, caption text, image_hash text, scanned_at timestamptz not null default now());
create table public.scan_receipts (user_id uuid, card_id uuid, make text, model text, rarity text, xp_earned integer,
  client_ip text, ai_confidence double precision, image_hash text);
create table public.economy_ledger (user_id uuid, currency_type text, amount integer, reason text, reference_id uuid, balance_after integer);
create table public.sighting_contributions (user_id uuid, canonical_vehicle_id text, geography_bucket_id text, image_hash text,
  contribution_weight numeric, dedupe_key text unique, scanner_status text, ai_confidence double precision, model_version integer);
create table public.vehicle_local_rarity_aggregates (geography_bucket_id text, coarse_area_name text, canonical_vehicle_id text,
  make text, model_family text, weighted_observation_count numeric, unique_contributor_count integer, active_sighting_days integer,
  bucket_total_mass numeric, local_prevalence numeric, local_rarity_score integer, local_rarity_tier text, confidence_state text,
  confidence_score numeric, model_version integer, last_sighting_at timestamptz, updated_at timestamptz,
  unique (geography_bucket_id, canonical_vehicle_id));

create function public.calculate_scan_xp(p text, m numeric) returns integer language sql as $$
  select case p when 'common' then ${XP.common} when 'uncommon' then ${XP.uncommon} when 'rare' then ${XP.rare}
                when 'epic' then ${XP.epic} when 'legendary' then ${XP.legendary} else ${XP.mythic} end $$;
create function public.get_baseline_score_from_tier(text) returns integer language sql as $$ select 50 $$;
create function public.get_global_baseline_prevalence(text) returns numeric language sql as $$ select 0.05 $$;
create function public.calculate_level_from_xp(integer) returns integer language sql as $$ select 1 $$;
create function public.get_tier_rank(text) returns integer language sql as $$
  select array_position(array['common','uncommon','rare','epic','legendary','mythic'], coalesce($1, 'common')) $$;
create function public.get_tier_from_rarity_score(integer) returns text language sql as $$ select 'rare' $$;
${DERIVE_STANDIN}
insert into public.profiles (id, username) values ('${A}', 'fixture_a');
`;

async function freshDb({ derive = DERIVE_STANDIN, recordCarScan = null } = {}) {
  const db = new PGlite();
  await db.exec(STUB.replace(DERIVE_STANDIN, () => derive));
  await db.exec(read('migrations/2026-12-14_carnet_budget.sql'));
  await db.exec(recordCarScan ?? read('record_car_scan.sql'));
  if (!recordCarScan) await db.exec(read('migrations/2026-12-06_record_car_scan_uuid_fix.sql'));
  return db;
}
const tryExec = async (db, sql) => {
  try { await db.exec(sql); return null; } catch (e) { await db.exec('rollback').catch(() => {}); return String(e.message || e); }
};
const rows = async (db, sql, params, role = null) => {
  if (role) await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { if (role) await db.exec('reset role'); }
};
const errOf = async (db, sql, role) => { try { await rows(db, sql, [], role); return null; } catch (e) { await db.exec('reset role').catch(() => {}); return String(e.message); } };

const db = await freshDb();
const SIG = 'public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)';
const prosrc = async d => (await rows(d, `select replace(prosrc, E'\\r', '') s, md5(replace(prosrc, E'\\r', '')) h from pg_proc where oid = to_regprocedure($1)`, [SIG]))[0];

// ── apply ──
let e = await tryExec(db, MIGRATION);
check('migration applies (fresh database with the uuid-fixed record_car_scan)', e === null, e);
const newBody = await prosrc(db);
check('this file names the md5 of its own record_car_scan (a re-run is accepted)', MIGRATION.includes(`'${newBody.h}')`), `md5 is ${newBody.h}`);
check('a database with the first draft (no 4c) is accepted too', MIGRATION.includes("not in ('80a8185d2e532d7dca2743cc4dfffd94', "));
e = await tryExec(db, MIGRATION);
check('migration can be applied twice', e === null, e);
check('re-run adds no rows', (await rows(db, `select (select count(*) from make_rarity_tiers)::int m, (select count(*) from model_rarity_overrides)::int o`))[0].o === 14);

// ── seed ──
const tiers = Object.fromEntries((await rows(db, `select make, rarity from make_rarity_tiers`)).map(r => [r.make, r.rarity]));
check('113 makes seeded', Object.keys(tiers).length === 113, String(Object.keys(tiers).length));
check('Ferrari, Lamborghini and McLaren are rare (R5); Rolls-Royce stays epic',
  tiers.ferrari === 'rare' && tiers.lamborghini === 'rare' && tiers.mclaren === 'rare' && tiers['rolls royce'] === 'epic');
check('makes stored normalised (skoda, citroen, mercedes benz, w motors)',
  tiers.skoda === 'common' && tiers.citroen === 'common' && tiers['mercedes benz'] === 'uncommon' && tiers['w motors'] === 'legendary');
const tierCounts = Object.values(tiers).reduce((a, t) => ({ ...a, [t]: (a[t] || 0) + 1 }), {});
check('tier sizes 54 / 25 / 17 / 6 / 11', tierCounts.common === 54 && tierCounts.uncommon === 25 && tierCounts.rare === 17
  && tierCounts.epic === 6 && tierCounts.legendary === 11, JSON.stringify(tierCounts));
const win = await rows(db, `select make, model, year_from, year_to, rarity from model_rarity_overrides where year_from is not null order by model`);
check('year windows: Skyline GT-R 1989-2002, Supra 1993-2002, NSX 1990-2005',
  JSON.stringify(win.map(r => [r.model, r.year_from, r.year_to, r.rarity])) === JSON.stringify([
    ['gt r', 1989, 2002, 'epic'], ['nsx', 1990, 2005, 'epic'], ['skyline gt r', 1989, 2002, 'epic'], ['supra', 1993, 2002, 'epic']]),
  JSON.stringify(win));

// ── the rule ──
const rarity = async (make, model, years) =>
  (await rows(db, `select public.apex_outside_rarity($1, $2, $3) r`, [make, model, years], 'service_role'))[0].r;
const cases = [
  // the approved final-rarities table (2026-12-20)
  ['Ferrari', 'California', '2014-2017', 'rare', 'make rare (R5)'],
  ['Ferrari', '308', '1975-1985', 'epic', 'make rare +1 (ended 1985)'],
  ['Lamborghini', 'Countach', '1974-1978', 'legendary', 'override'],
  ['BMW', 'M3', '1986-1991', 'epic', 'server rule rare +1 (R3)'],
  ['BMW', '3 Series', '1982-1994', 'rare', 'make uncommon +1'],
  ['Citroën', 'DS', '1968-1976', 'rare', 'override (R2 cut-off stays)'],
  ['Mercedes-Benz', '300 SL', '1954-1963', 'legendary', 'override'],
  ['Mitsubishi', 'Lancer Evolution', '2003-2005', 'rare', 'override'],
  ['Volkswagen', 'Golf GTI', '2020-', 'uncommon', 'override'],
  ['Volvo', 'XC60', '2017-', 'uncommon', 'make uncommon'],
  ['Lamborghini', 'Urus', '2018-', 'rare', 'make rare, still built'],
  ['Toyota', 'Supra', '1993-1996', 'epic', 'A80 override, final (not the rule\'s rare)'],
  ['Honda', 'NSX', '2016-2022', 'common', '2016 NSX: outside the window, normal rule (make common, no bump)'],
  // windows and spelling
  ['Honda', 'NSX', '1990-2005', 'epic', 'first-generation NSX: override'],
  ['Nissan', 'Skyline GT-R', '1999-2002', 'epic', 'R34 Skyline GT-R'],
  ['Nissan', 'Skyline GT-R', '1989-1994', 'epic', 'R32, no bump on top (override is final)'],
  ['Nissan', 'GT-R', '2007-', 'common', 'R35 GT-R: outside the window'],
  ['Toyota', 'Supra', '2019-', 'rare', 'A90: outside the window, server rule rare'],
  ['Toyota', 'Supra', '1986-1993', 'epic', 'A70: outside the window, server rule rare +1 (ended 1993)'],
  // cap
  ['Ferrari', 'F40', '1987-1992', 'legendary', 'server rule mythic, capped at legendary'],
  ['Bugatti', 'Type 57', '1934-1940', 'legendary', 'make legendary +2, capped'],
  ['Porsche', '911', '1963-1973', 'legendary', 'make rare +2'],
  ['Porsche', '911', '1973-1989', 'epic', 'make rare +1'],
  // unknown make and "Other"
  ['VinFast', 'VF 8', '2022-', 'common', 'unknown make → common'],
  ['VinFast', 'Old One', '1960-1970', 'common', 'unknown make → common, no bump'],
  ['Other', 'Other', '-', 'common', '"Other" → common'],
  // bump boundaries
  ['Toyota', 'Corolla', '1987-1992', 'uncommon', 'make common +1 (ended 1992)'],
  ['Toyota', 'Corolla', '1991-1995', 'common', 'ended 1995: no bump (strict)'],
  ['Toyota', 'Corolla', '1970-1975', 'uncommon', 'ended 1975: +1 only (strict)'],
  ['Toyota', 'Corolla', '1966-1974', 'rare', 'ended 1974: +2'],
  ['Jaguar', 'E-type', '1961–1968', 'epic', 'en dash parsed: make uncommon +2'],
  ['Hindustan', 'Ambassador', '1990 - Now', 'common', '"Now": still built, no bump'],
  ['Mercedes', 'W123', '1975-1986', 'rare', 'alias mercedes → mercedes benz, +1'],
  ['Škoda', 'Octavia', '2019-', 'common', 'accents folded'],
  ['Toyota', '2000GT', '1967-1970', 'legendary', 'override'],
  ['Ford', 'GT40', '1964-1969', 'legendary', 'override (rule "ford gt" does not match GT40)'],
  ['Ford', 'GT', '2017-2022', 'legendary', 'server rule legendary'],
  ['Volkswagen', 'Golf R', '2020-', 'uncommon', 'server rule uncommon'],
];
for (const [make, model, years, want, why] of cases) {
  const got = await rarity(make, model, years);
  check(`${make} ${model} ${years} → ${want} (${why})`, got === want, `got ${got}`);
}
check('years with no year: no bump, make tier', (await rarity('Porsche', '911', '')) === 'rare' && (await rarity('Porsche', '911', null)) === 'rare');
check('a throwing server rule counts as common (falls to the make tier)', await (async () => {
  const d2 = await freshDb();
  await d2.exec(MIGRATION);
  await d2.exec(`drop function public.derive_authoritative_rarity(text, text, text, double precision); create function public.derive_authoritative_rarity(text, text, text, double precision) returns text language plpgsql as $$ begin raise exception 'boom'; end $$`);
  return (await rows(d2, `select public.apex_outside_rarity('BMW', 'M3', '1986-1991') r`))[0].r === 'rare';
})());

// ── outside answers ──
const H = n => n.repeat(64).slice(0, 64);
const H_LAMBO = H('a'), H_VIN = H('b'), H_CAT = H('c'), H_URUS = H('d');
const rec = async (hash, make, model, gen, years, p = 0.95) =>
  (await rows(db, `select public.carnet_record_outside($1, $2, $3, $4, $5, $6) r`, [hash, make, model, gen, years, p], 'service_role'))[0].r;
check('carnet_record_outside returns the card rarity', (await rec(H_LAMBO, 'Lamborghini', 'Countach', 'LP400', '1974-1978')) === 'legendary');
await rec(H_VIN, 'VinFast', 'VF 8', 'I', '2022-');
await rec(H_URUS, 'Lamborghini', 'Urus', 'I', '2018-');
const row = (await rows(db, `select * from carnet_answers where image_sha256 = $1`, [H_LAMBO]))[0];
check('the answer is kept with a null canonical id (= outside)', row && row.mapped_canonical_id === null && row.carnet_model === 'Countach' && row.carnet_years === '1974-1978', JSON.stringify(row));
check('bad hash or "Other" → null, nothing stored', (await rec('nope', 'Ferrari', '308', '', '1975-1985')) === null
  && (await rec(H('e'), 'Other', 'Other', '', '-')) === null
  && (await rows(db, `select count(*)::int n from carnet_answers where image_sha256 in ('nope', $1)`, [H('e')]))[0].n === 0);
await rows(db, `select public.carnet_record_answer($1, 'McLaren', '570S', '2015 - Now', '2015-', 0.97, 'mclaren-570s')`, [H_CAT], 'service_role');
await rows(db, `select public.carnet_record_answer($1, 'McLaren', '570S', '2015 - Now', '2015-', 0.97, '')`, [H('f')], 'service_role');
check('catalogue answers still keep their id; an empty id is stored as null',
  (await rows(db, `select mapped_canonical_id m from carnet_answers where image_sha256 = $1`, [H_CAT]))[0].m === 'mclaren-570s'
  && (await rows(db, `select mapped_canonical_id m from carnet_answers where image_sha256 = $1`, [H('f')]))[0].m === null);
await rows(db, `select public.carnet_count_path('outside', 0), public.carnet_count_path('outside', 0), public.carnet_count_path('nonsense', 0)`, [], 'service_role');
const bp = (await rows(db, `select by_path from carnet_usage where day = public.carnet_day(0)`))[0].by_path;
check('path "outside" counted; unknown paths still ignored', bp.outside === 2 && !('nonsense' in bp), JSON.stringify(bp));
const unmapped = await rows(db, `select * from carnet_unmapped_weekly`);
check('carnet_unmapped_weekly lists VinFast (unknown make) only', unmapped.length === 1 && unmapped[0].make === 'vinfast'
  && unmapped[0].answers === 1 && unmapped[0].models === 'VF 8', JSON.stringify(unmapped));

// ── record_car_scan: XP for one outside card ──
const scan = async (o) => {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: A, role: 'authenticated' })]);
  try {
    return (await rows(db, `select public.record_car_scan(p_make => $1, p_model => $2, p_year_estimate => $3, p_color => 'Red',
      p_image_url => '', p_image_hash => $4, p_scanner_status => $5, p_ai_confidence => 0.95, p_local_rarity_enabled => false) r`,
      [o.make, o.model, o.year ?? '1974', o.hash, o.status ?? 'not_in_catalogue'], 'authenticated'))[0].r;
  } finally {
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
};
const before = (await rows(db, `select xp from profiles where id = $1`, [A]))[0].xp;
const r1 = await scan({ make: 'Lamborghini', model: 'Countach', hash: H_LAMBO });
check('outside card: server rarity legendary, XP from it', r1.success === true && r1.rarity === 'legendary' && r1.global_rarity === 'legendary'
  && r1.xp_earned === XP.legendary, JSON.stringify(r1));
const g1 = (await rows(db, `select rarity, xp_awarded from garage where id = $1`, [r1.card_id]))[0];
const rc1 = (await rows(db, `select rarity, xp_earned from scan_receipts where card_id = $1`, [r1.card_id]))[0];
const led = (await rows(db, `select amount from economy_ledger where reference_id = $1`, [r1.card_id]))[0];
const after = (await rows(db, `select xp, total_spots, rarest_find from profiles where id = $1`, [A]))[0];
check('garage row, receipt, ledger and profile all say legendary / 1000 XP', g1.rarity === 'legendary' && g1.xp_awarded === XP.legendary
  && rc1.rarity === 'legendary' && led.amount === XP.legendary && after.xp === before + XP.legendary && after.rarest_find === 'legendary',
  JSON.stringify({ g1, rc1, led, after }));
const r2 = await scan({ make: 'Lamborghini', model: 'Countach', hash: H_URUS });
check('the model rated is the server\'s (phone says Countach, CarNET said Urus → rare)', r2.rarity === 'rare' && r2.xp_earned === XP.rare, JSON.stringify(r2));
const r3 = await scan({ make: 'Ferrari', model: 'F40', hash: H_VIN, year: '1990' });
check('make differs from the server\'s answer → today\'s rule (F40 mythic stand-in), not the outside branch', r3.rarity === 'mythic', JSON.stringify(r3));
const r4 = await scan({ make: 'McLaren', model: '570S', hash: H_CAT, status: 'identified', year: '2015' });
check('catalogue answer (canonical id set) → today\'s rule', r4.rarity === 'common', JSON.stringify(r4));
await rec(H('9'), 'Lamborghini', 'Countach', 'LP400', '1974-1978');
const r5 = await scan({ make: 'Lamborghini', model: 'Countach', hash: H('9'), status: 'identified' });
check('status other than not_in_catalogue → today\'s rule', r5.rarity === 'common', JSON.stringify(r5));
const r6 = await scan({ make: 'Lamborghini', model: 'Countach', hash: H('8') });
check('no server answer for this photo → today\'s rule (a phone cannot claim an outside card)', r6.rarity === 'common', JSON.stringify(r6));
// ── the card's recognition source (owner, 2026-12-21), from the server's rows only ──
const src = async id => (await rows(db, `select recognition_source s, in_catalogue c from garage where id = $1`, [id]))[0];
check('outside card confirmed by the server → carnet, not in the catalogue', JSON.stringify(await src(r1.card_id)) === '{"s":"carnet","c":false}', await src(r1.card_id));
check('outside card whose model the phone changed → still carnet (the server\'s row)', JSON.stringify(await src(r2.card_id)) === '{"s":"carnet","c":false}');
check('outside status, make differs from the server\'s answer → ai_guess', JSON.stringify(await src(r3.card_id)) === '{"s":"ai_guess","c":false}', await src(r3.card_id));
check('catalogue card with the same canonical id as the server\'s answer → carnet, in the catalogue', JSON.stringify(await src(r4.card_id)) === '{"s":"carnet","c":true}', await src(r4.card_id));
check('catalogue status, only an outside answer for the photo → pipeline', JSON.stringify(await src(r5.card_id)) === '{"s":"pipeline","c":true}', await src(r5.card_id));
check('outside status without any server answer → ai_guess (a phone cannot claim CarNET)', JSON.stringify(await src(r6.card_id)) === '{"s":"ai_guess","c":false}', await src(r6.card_id));
// the app's own writes cannot set or change them
await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: A, role: 'authenticated' })]);
await rows(db, `update garage set recognition_source = 'carnet', in_catalogue = true, color = 'Blue' where id = $1`, [r6.card_id], 'authenticated');
const lockedId = '00000000-0000-4000-8000-00000000f00d';
await rows(db, `insert into garage (id, user_id, make, model, rarity, recognition_source, in_catalogue) values ($1, $2, 'Lamborghini', 'Countach', 'common', 'carnet', false)`, [lockedId, A], 'authenticated');
await rows(db, `insert into garage (id, user_id, make, model, rarity, recognition_source) values ($1, $2, 'X', 'Y', 'common', 'carnet')
  on conflict (id) do update set recognition_source = excluded.recognition_source`, [r3.card_id, A], 'authenticated');
await db.query(`select set_config('request.jwt.claims', '', false)`);
const upd = (await rows(db, `select recognition_source s, in_catalogue c, color from garage where id = $1`, [r6.card_id]))[0];
check('app UPDATE: source kept, other columns still change', upd.s === 'ai_guess' && upd.c === false && upd.color === 'Blue', JSON.stringify(upd));
check('app INSERT: source and in_catalogue saved as null', JSON.stringify(await src(lockedId)) === '{"s":null,"c":null}', await src(lockedId));
check('app upsert on an existing card: source kept', JSON.stringify(await src(r3.card_id)) === '{"s":"ai_guess","c":false}', await src(r3.card_id));
check('only carnet / pipeline / ai_guess allowed', /garage_recognition_source_check/.test(String(await errOf(db, `update garage set recognition_source = 'phone' where id = '${r1.card_id}'`, 'service_role'))));

const r7 = await scan({ make: 'Lamborghini', model: 'Countach', hash: H_LAMBO });
check('same photo again within 24 h → duplicate, 0 XP', r7.success === false && r7.duplicate === true && r7.xp_earned === 0, JSON.stringify(r7));

// ── access ──
for (const role of ['anon', 'authenticated']) {
  for (const t of ['make_rarity_tiers', 'model_rarity_overrides', 'carnet_unmapped_weekly', 'carnet_answers']) {
    check(`${role}: cannot read ${t}`, String(await errOf(db, `select * from public.${t}`, role)).includes('permission denied'));
  }
  check(`${role}: cannot run apex_outside_rarity / carnet_record_outside`,
    String(await errOf(db, `select public.apex_outside_rarity('Ferrari', '308', '1975-1985')`, role)).includes('permission denied')
    && String(await errOf(db, `select public.carnet_record_outside('${H('7')}', 'Ferrari', '308', '', '1975-1985', 0.9)`, role)).includes('permission denied'));
}
check('RLS on both seed tables', (await rows(db, `select bool_and(relrowsecurity) b from pg_class where relname in ('make_rarity_tiers', 'model_rarity_overrides')`))[0].b === true);
const meta = (await rows(db, `select prosecdef sd, array_to_string(proconfig, ',') cfg from pg_proc where oid = to_regprocedure($1)`, [SIG]))[0];
check('record_car_scan stays SECURITY DEFINER with search_path public, pg_temp', meta.sd === true && /search_path=public, pg_temp/.test(meta.cfg), JSON.stringify(meta));
check('record_car_scan changed only by branches 4b, 4c and the two saved columns', (() => {
  const uuidFix = read('migrations/2026-12-06_record_car_scan_uuid_fix.sql').replace(/\r/g, '');
  const live = uuidFix.slice(uuidFix.indexOf('AS $function$') + 'AS $function$'.length, uuidFix.indexOf('$function$;'));
  const stripped = newBody.s.replace(/  v_outside_rarity TEXT; -- window 10 \(D59\)\n/, '')
    .replace(/  v_recognition_source TEXT; -- window 10 \(D64\)\n  v_in_catalogue BOOLEAN; -- window 10 \(D64\)\n/, '')
    .replace(/\n  -- 4b\. Window 10[\s\S]*?\n  END IF;\n/, '')
    .replace(/\n  -- 4c\. Window 10[\s\S]*?\n  END IF;\n/, '')
    .replace('image_hash,\n    recognition_source, in_catalogue\n  )', 'image_hash\n  )')
    .replace('p_image_hash,\n    v_recognition_source, v_in_catalogue\n  );', 'p_image_hash\n  );');
  return stripped === live;
})());

// ── stops ──
{
  const d = await freshDb({ recordCarScan: read('record_car_scan.sql').replace("'Universal rarity applied'", "'changed'") });
  const err = await tryExec(d, MIGRATION);
  check('a live record_car_scan that is not the saved copy stops it, nothing changed', /not the saved copy with the uuid fix/.test(err || '')
    && (await rows(d, `select to_regclass('public.make_rarity_tiers') t`))[0].t === null, err);
}
{
  const d = await freshDb({ recordCarScan: read('record_car_scan.sql') });
  const err = await tryExec(d, MIGRATION);
  check('without the uuid fix it stops, nothing changed', /not the saved copy with the uuid fix/.test(err || ''), err);
}
{
  const d = await freshDb({ derive: DERIVE_STANDIN.replace(`return 'common';\nend`, `if m = 'FERRARI' then return 'legendary'; end if;\n  return 'common';\nend`) });
  const err = await tryExec(d, MIGRATION);
  check('self-check: a live server rule that rates Ferraris legendary stops it, nothing changed',
    /other rarities than the approved table: Ferrari California \(2014-2017\): legendary, approved rare/.test(err || '')
    && (await rows(d, `select to_regclass('public.make_rarity_tiers') t`))[0].t === null, err);
}
{
  const d = new PGlite();
  await d.exec(STUB);
  const err = await tryExec(d, MIGRATION);
  check('without window 9 it stops with "nothing changed"', /stopped, nothing changed\. Missing: carnet_answers/.test(err || ''), err);
}

// ── rollback ──
e = await tryExec(db, ROLLBACK);
check('rollback applies', e === null, e);
const back = await prosrc(db);
const backMd5 = (await rows(db, `select md5(replace($1, 'gen_random_uuid()', 'uuid_generate_v4()')) h`, [back.s]))[0].h;
check('record_car_scan is the uuid-fixed live text again', backMd5 === 'd298d6ebc5d57618bab7226875c6f1d8' && back.s.includes('gen_random_uuid()') && !back.s.includes('v_outside_rarity'), backMd5);
check('seed tables, rule, view and writer are gone', (await rows(db, `select to_regclass('public.make_rarity_tiers') a, to_regclass('public.model_rarity_overrides') b,
  to_regclass('public.carnet_unmapped_weekly') c, to_regprocedure('public.apex_outside_rarity(text,text,text)') d,
  to_regprocedure('public.carnet_record_outside(text,text,text,text,text,numeric)') e, to_regprocedure('public.apex_norm_make(text)') f`))
  .every(r => Object.values(r).every(v => v === null)));
const left = await rows(db, `select image_sha256, mapped_canonical_id from carnet_answers order by 1`);
check('outside answers deleted, catalogue answers kept, column not null again', left.length === 1 && left[0].mapped_canonical_id === 'mclaren-570s'
  && (await rows(db, `select is_nullable from information_schema.columns where table_name = 'carnet_answers' and column_name = 'mapped_canonical_id'`))[0].is_nullable === 'NO',
  JSON.stringify(left));
check('cards already given stay as they were', (await rows(db, `select rarity from garage where id = $1`, [r1.card_id]))[0].rarity === 'legendary');
await rows(db, `select public.carnet_count_path('outside', 0)`, [], 'service_role');
check('after rollback "outside" is not counted', (await rows(db, `select by_path from carnet_usage where day = public.carnet_day(0)`))[0].by_path.outside === 2);
check('rollback: garage columns, their check and the lock are gone', (await rows(db, `select count(*)::int n from information_schema.columns where table_name = 'garage' and column_name in ('recognition_source', 'in_catalogue')`))[0].n === 0
  && (await rows(db, `select to_regprocedure('public.apex_garage_source_lock()') f`))[0].f === null
  && (await rows(db, `select count(*)::int n from pg_trigger where tgname = 'ab_apex_garage_source_lock'`))[0].n === 0);
const r8 = await scan({ make: 'Lamborghini', model: 'Countach', hash: H('6') });
check('after rollback record_car_scan works with today\'s rule', r8.success === true && r8.rarity === 'common', JSON.stringify(r8));
e = await tryExec(db, MIGRATION);
check('migration applies again after the rollback', e === null, e);
check('re-applied: older cards have no source (null = unknown)', JSON.stringify(await src(r1.card_id)) === '{"s":null,"c":null}', await src(r1.card_id));

// ── follow-up 2026-12-22: NSX from 2006 on is common (owner), with a server rule that rates the NSX epic ──
{
  const NSX = read('migrations/2026-12-22_carnet_nsx_common.sql');
  const NSX_BACK = read('migrations/2026-12-22_carnet_nsx_common_rollback.sql');
  const d = await freshDb({ derive: DERIVE_STANDIN.replace(`return 'common';\nend`, `if m = 'HONDA' and d = 'NSX' then return 'epic'; end if;\n  return 'common';\nend`) });
  const r = async y => (await rows(d, `select public.apex_outside_rarity('Honda', 'NSX', $1) r`, [y]))[0].r;
  const err0 = await tryExec(d, NSX);
  check('NSX follow-up without window 10 stops, nothing changed', /apply 2026-12-21_carnet_outside\.sql first/.test(err0 || ''), err0);
  await d.exec(MIGRATION);
  check('before: a 2016 NSX is epic (the server rule), as on the live database', (await r('2016-2022')) === 'epic');
  let e2 = await tryExec(d, NSX);
  check('NSX follow-up applies', e2 === null, e2);
  check('after: 2016-2022 and "2016 - Now" common, 2006-2015 common, first generation still epic',
    (await r('2016-2022')) === 'common' && (await r('2016 - Now')) === 'common' && (await r('2006-2015')) === 'common' && (await r('1990-2005')) === 'epic',
    JSON.stringify([await r('2016-2022'), await r('2016 - Now'), await r('2006-2015'), await r('1990-2005')]));
  e2 = await tryExec(d, NSX);
  check('NSX follow-up can be applied twice (one row)', e2 === null
    && (await rows(d, `select count(*)::int n from model_rarity_overrides where model = 'nsx'`))[0].n === 2, e2);
  check('other cars unchanged (Countach legendary, Ferrari 308 epic)',
    (await rows(d, `select public.apex_outside_rarity('Lamborghini', 'Countach', '1974-1978') a, public.apex_outside_rarity('Ferrari', '308', '1975-1985') b`))
      .every(x => x.a === 'legendary' && x.b === 'epic'));
  e2 = await tryExec(d, NSX_BACK);
  check('NSX rollback: back to the server rule (epic), first generation still epic', e2 === null && (await r('2016-2022')) === 'epic' && (await r('1990-2005')) === 'epic', e2);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
