// Offline SQL test for 2026-12-22_claude_scan.sql (Haiku scanner: spending limit, saved specs, rarity of outside cards).
// PGlite with the same Supabase-like stub as test-carnet-outside-sql.mjs, then the real migrations in order.
// No network. Run: node scripts/ui-migration/test-claude-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = rel => fs.readFileSync(path.join(here, '../../docs/ui-migration/db', rel), 'utf8');
const MIGRATION = read('migrations/2026-12-22_claude_scan.sql');
const ROLLBACK = read('migrations/2026-12-22_claude_scan_rollback.sql');
// The stub database lives in the window 10 test; only its constants are taken, the test itself is not run.
const other = fs.readFileSync(path.join(here, 'test-carnet-outside-sql.mjs'), 'utf8');
const STUB = new Function(`${other.slice(other.indexOf("const A = '"), other.indexOf('async function freshDb'))}; return STUB;`)();
const A = '00000000-0000-4000-8000-00000000000a';

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : `\n      ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};
const tryExec = async (db, sql) => {
  try { await db.exec(sql); return null; } catch (e) { await db.exec('rollback').catch(() => {}); return String(e.message || e); }
};
const rows = async (db, sql, params = [], role = 'service_role') => {
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role').catch(() => {}); }
};
const refused = async (db, sql, role) => { try { await rows(db, sql, [], role); return false; } catch (e) { return /permission denied/.test(String(e.message)); } };
const one = async (db, sql, params, role) => Object.values((await rows(db, sql, params, role))[0])[0];

const db = new PGlite();
await db.exec(STUB);
for (const f of ['migrations/2026-12-14_carnet_budget.sql', 'record_car_scan.sql', 'migrations/2026-12-06_record_car_scan_uuid_fix.sql']) await db.exec(read(f));
const early = await tryExec(db, MIGRATION);
check('stops with a clear message without the window 10 migration', /apply 2026-12-21_carnet_outside.sql first/.test(early || ''), early);
await db.exec(read('migrations/2026-12-21_carnet_outside.sql'));
const body = () => one(db, `select replace(prosrc, E'\\r', '') from pg_proc where proname = 'record_car_scan'`, [], 'postgres');
const before = await body();
let e = await tryExec(db, MIGRATION);
check('migration applies', e === null, e ?? '');
const patched = await body();
e = await tryExec(db, MIGRATION);
check('applying it twice changes nothing', e === null && await body() === patched, e ?? '');

// money
const reserve = (kind, micro, daily = 5000, total = 9000) => one(db, 'select claude_reserve($1, $2, $3, $4)', [kind, micro, daily, total]);
const spent = async () => Number(await one(db, 'select micro_usd from claude_usage'));
const r1 = await reserve('scan', 2100);
check('a call inside the limits is reserved', r1.ok === true && await spent() === 2100, r1);
await db.exec('set role service_role');
await db.query('select claude_settle($1, $2, $3)', [r1.day, 2100, 500]);
await db.exec('reset role');
check('the reservation becomes the real price', await spent() === 500);
check('over the daily limit: refused, nothing added', (await reserve('scan', 4600)).reason === 'daily_limit' && await spent() === 500);
check('exactly at the daily limit: allowed', (await reserve('specs', 4500)).ok === true && await spent() === 5000);
await db.exec(`insert into claude_usage (day, micro_usd) values ('2026-01-01', 3000)`);
check('over the total limit across days: refused', (await reserve('scan', 1500, 100000)).reason === 'total_limit');
check('a limit of 0 stops every call', (await reserve('scan', 1, 0)).reason === 'daily_limit');
check('a zero or negative price is refused', (await reserve('scan', 0)).ok === false && (await reserve('scan', -5000)).ok === false);
const n = await rows(db, `select scans, specs from claude_usage where day <> '2026-01-01'`);
check('calls are counted by kind', n[0].scans === 1 && n[0].specs === 1, n);

// specs
const save = (year, specs, make = 'Lamborghini', model = 'Countach') => one(db, 'select outside_specs_save($1, $2, $3, $4, $5, $6)', [make, model, 'LP400', year, JSON.stringify(specs), 'claude-haiku-5-5']);
const get = (make, model, year) => one(db, 'select outside_specs_get($1, $2, $3)', [make, model, year]);
const LP400 = { version: '4.0 V12, manual', engine: '4.0L V12', horsepower: 375, torque_nm: 365, top_speed_kmh: 288, zero_to_hundred_seconds: 5.4, kerb_weight_kg: 1065, production_years: '1974–1978', origin_country: 'Italy', body_style: 'Coupe' };
const saved = await save(1974, LP400);
check('specs are saved and returned', saved?.horsepower === 375 && saved.zero_to_hundred_seconds === 5.4, saved);
check('found again whatever the spelling, and one year off', (await get('LAMBORGHINI', 'countach', 1975))?.horsepower === 375);
check('another generation is not mixed in', await get('Lamborghini', 'Countach', 2021) === null);
check('the first answer stays', (await save(1974, { ...LP400, horsepower: 999 })).horsepower === 375);
const empty = await save(2021, { version: null, engine: null, horsepower: null }, 'Czinger', '21C');
check('an unknown car keeps an empty row (not paid for again)', empty !== null && empty.horsepower === null && empty.engine === null, empty);
e = await rows(db, `select outside_specs_save('Kia', 'Forte', '', 2019, '{"horsepower": 90000}', 'x')`).then(() => null, x => String(x.message));
check('an impossible number is refused', /check constraint/.test(e || ''), e ?? '');

// rarity
const HASH = 'a'.repeat(64);
const record = (hash, make, model, years) => one(db, 'select claude_record_outside($1, $2, $3, $4, $5, $6)', [hash, make, model, '', years, 'high']);
check('the server rates an outside car (Countach: legendary)', await record(HASH, 'Lamborghini', 'Countach', '1974-1990') === 'legendary');
check('no rarity without a model or a photo hash', await record(HASH.replace('a', 'b'), 'Lamborghini', '', '1974') === null && await record('x', 'Lamborghini', 'Countach', '1974') === null);
await db.exec(`select set_config('request.jwt.claims', '{"sub":"${A}"}', false)`);
const scan = async (o) => (await rows(db, `select public.record_car_scan(p_make => $1, p_model => $2, p_year_estimate => $3, p_color => 'Red', p_image_url => '', p_image_hash => $4, p_scanner_status => $5) r`,
  [o.make, o.model, o.year, o.hash, o.status ?? 'not_in_catalogue'], 'authenticated'))[0].r;
const reset = () => db.exec(`update profiles set updated_at = now() - interval '1 day'; update garage set scanned_at = now() - interval '2 days'`);
const s1 = await scan({ make: 'Lamborghini', model: 'Countach', year: '1974', hash: HASH });
check('the saved card gets the rarity shown on the reveal', s1.success && s1.global_rarity === 'legendary', s1);
const g1 = (await rows(db, 'select recognition_source, in_catalogue from garage where id = $1', [s1.card_id], 'postgres'))[0];
check('its source stays "ai_guess", outside the catalogue', g1.recognition_source === 'ai_guess' && g1.in_catalogue === false, g1);
await reset();
const s2 = await scan({ make: 'Lamborghini', model: 'Countach', year: '1974', hash: 'c'.repeat(64) });
check('a photo the server never saw gets no such rarity', s2.global_rarity === 'common', s2);
await reset();
await record('d'.repeat(64), 'Lamborghini', 'Countach', '1974-1990');
const s3 = await scan({ make: 'Fiat', model: 'Panda', year: '2012', hash: 'd'.repeat(64) });
check('a phone that sends another make gets no such rarity', s3.global_rarity === 'common', s3);

// own cards after a restart
const mine = await rows(db, 'select * from my_outside_specs()', [], 'authenticated');
check('a player reads the specs of their own cards', mine.some(r => r.card_id === s1.card_id && r.torque_nm === 365), mine);
await db.exec(`select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b"}', false)`);
check('and nobody else\'s', (await rows(db, 'select * from my_outside_specs()', [], 'authenticated')).length === 0);
await db.exec(`update garage set year_estimate = 'Unknown' where id = '${s2.card_id}'`);
await db.exec(`select set_config('request.jwt.claims', '{"sub":"${A}"}', false)`);
check('a card without a year does not break it', (await rows(db, 'select * from my_outside_specs()', [], 'authenticated')).length >= 1);

// access
let open = 0;
for (const role of ['anon', 'authenticated']) {
  for (const t of ['claude_usage', 'outside_specs', 'claude_answers']) if (!await refused(db, `select * from ${t}`, role)) open++;
  for (const f of [`claude_reserve('scan', 1, 1, 1)`, `claude_settle(current_date, 1, 0)`, `outside_specs_get('a', 'b', 2000)`, `outside_specs_find('a', 'b', 2000)`,
    `outside_specs_save('a', 'b', '', 2000, '{}', 'x')`, `claude_record_outside('a', 'b', 'c', '', '', 'high')`]) if (!await refused(db, `select ${f}`, role)) open++;
}
check('players cannot read the tables or call the server functions', open === 0, `${open} open`);
check('a visitor without an account cannot call my_outside_specs', await refused(db, 'select * from my_outside_specs()', 'anon'));

// rollback
e = await tryExec(db, ROLLBACK);
check('rollback applies', e === null, e ?? '');
check('record_car_scan is byte for byte what it was', await body() === before);
check('nothing is left', Number(await one(db, `select count(*) from pg_class where relname in ('claude_usage', 'outside_specs', 'claude_answers')`, [], 'postgres')) === 0);
await reset();
check('scans still record after it', (await scan({ make: 'Lamborghini', model: 'Countach', year: '1974', hash: 'e'.repeat(64) })).success === true);

console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
