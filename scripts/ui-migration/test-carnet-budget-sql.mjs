// Offline test for 2026-12-14_carnet_budget.sql (window 9, D57). PGlite with a Supabase-like role stub.
// Run: node scripts/ui-migration/test-carnet-budget-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mig = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const forward = mig('2026-12-14_carnet_budget.sql');
const back = mig('2026-12-14_carnet_budget_rollback.sql');

let passed = 0, failed = 0;
const out = [];
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; out.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`); };

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  -- Supabase grants new tables and functions to these roles by default; the migration must take that back
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);
const q = async (sql, role = null) => {
  if (role) await db.exec(`set role ${role}`);
  try { return (await db.query(sql)).rows; } finally { if (role) await db.exec('reset role'); }
};
// a whole migration file (several statements) goes through exec; single statements through query
const err = async (sql, role = null) => { try { role || !sql.includes(';') ? await q(sql.replace(/;\s*$/, ''), role) : await db.exec(sql); return null; } catch (e) { await db.exec('rollback').catch(() => {}); await db.exec('reset role').catch(() => {}); return e.message; } };
const slot = async (limit = 3, maxWait = 1500, spacing = 1100, hour = 0) =>
  (await q(`select public.carnet_take_slot(${limit}, ${hour}, ${maxWait}, ${spacing}) r`, 'service_role'))[0].r;

let e = await err(forward);
check('migration applies', e === null, e);
check('migration can be applied twice', (await err(forward)) === null);

// budget
const s1 = await slot();
check('first request: slot now', s1.ok === true && s1.wait_ms === 0 && s1.used === 1, JSON.stringify(s1));
const s2 = await slot();
check('second request right after: waits ~1.1 s', s2.ok === true && s2.wait_ms > 900 && s2.wait_ms <= 1100, JSON.stringify(s2));
const s3 = await slot();
check('third request: would wait ~2.2 s > 1.5 s → busy, not reserved', s3.ok === false && s3.reason === 'busy', JSON.stringify(s3));
check('busy did not use the budget', (await q(`select used from public.carnet_usage`))[0].used === 2);
const s4 = await slot(3, 5000);
check('with a longer allowed wait it is reserved', s4.ok === true && s4.wait_ms > 2000 && s4.used === 3, JSON.stringify(s4));
const s5 = await slot(3, 99999);
check('daily limit reached → quota_exhausted', s5.ok === false && s5.reason === 'quota_exhausted' && s5.used === 3, JSON.stringify(s5));
await q(`update public.carnet_usage set day = day - 1`);
const s6 = await slot(3, 99999);
check('next CarNET day starts at 0 again', s6.ok === true && s6.used === 1, JSON.stringify(s6));
const dayUtc = (await q(`select public.carnet_day(0)::text d, public.carnet_day(23)::text d23, ((now() at time zone 'utc') - interval '23 hours')::date::text e`, 'service_role'))[0];
check('reset hour shifts the day', dayUtc.d23 === dayUtc.e, JSON.stringify(dayUtc));
const s0 = await slot(0);
check('limit 0 → never calls CarNET', s0.ok === false && s0.reason === 'quota_exhausted');

// path counts
await q(`select public.carnet_count_path('carnet', 0), public.carnet_count_path('carnet', 0), public.carnet_count_path('gated', 0),
               public.carnet_count_path('nonsense', 0), public.carnet_count_path(null, 0)`, 'service_role');
const bp = (await q(`select by_path from public.carnet_usage where day = public.carnet_day(0)`))[0].by_path;
check('paths counted; unknown paths ignored', bp.carnet === 2 && bp.gated === 1 && Object.keys(bp).length === 2, JSON.stringify(bp));

// answers
const H = 'a'.repeat(64);
await q(`select public.carnet_record_answer('${H}', 'McLaren', '570S', '2015 - Now', '2015-', 0.9712, 'mclaren-570s')`, 'service_role');
await q(`select public.carnet_record_answer('${H}', 'McLaren', '600LT', '2018 - Now', '2018-', 0.91, 'mclaren-600lt')`, 'service_role');
await q(`select public.carnet_record_answer('not-a-hash', 'X', 'Y', null, null, 0.9, 'x')`, 'service_role');
const ans = await q(`select * from public.carnet_answers`);
check('one row per photo, latest answer kept, bad hash ignored', ans.length === 1 && ans[0].carnet_model === '600LT' && Number(ans[0].probability) === 0.91, JSON.stringify(ans));
await q(`insert into public.carnet_answers values ('${'b'.repeat(64)}', 'A', 'B', null, null, 0.9, 'x', now() - interval '181 days')`);
await q(`select public.carnet_record_answer('${'c'.repeat(64)}', 'A', 'B', null, null, 0.9, 'x')`, 'service_role');
check('answers older than 180 days are purged', (await q(`select count(*)::int n from public.carnet_answers where image_sha256 = '${'b'.repeat(64)}'`))[0].n === 0);
check('no user, photo or location column', (await q(`select string_agg(column_name, ',') c from information_schema.columns where table_name = 'carnet_answers'`))[0].c
  .split(',').every(c => !/user|photo|image_url|lat|lng|location/.test(c) || c === 'image_sha256'));

// access
for (const role of ['anon', 'authenticated']) {
  check(`${role}: cannot read carnet_usage`, String(await err(`select * from public.carnet_usage`, role)).includes('permission denied'));
  check(`${role}: cannot read carnet_answers`, String(await err(`select * from public.carnet_answers`, role)).includes('permission denied'));
  check(`${role}: cannot take a slot`, String(await err(`select public.carnet_take_slot(100, 0, 1500, 1100)`, role)).includes('permission denied'));
  check(`${role}: cannot write answers`, String(await err(`select public.carnet_record_answer('${H}', 'a', 'b', null, null, 1, 'x')`, role)).includes('permission denied'));
}

// the weekly review query from the APPLY guide runs
await db.exec(`create table public.scan_corrections (id bigint generated always as identity, scan_id text, action text, ai_make text, ai_model text,
  user_make text, user_model text, user_generation text, created_at timestamptz default now())`);
await q(`insert into public.scan_corrections (scan_id, action, ai_make, ai_model, user_make, user_model, user_generation)
         values ('${H}', 'correct', 'McLaren', '600LT', 'McLaren', '570S', null), ('${H}', 'revert', 'McLaren', '600LT', null, null, null)`);
const apply = fs.readFileSync(path.join(repo, 'docs/ui-migration/db/APPLY_carnet_budget.md'), 'utf8');
const weekly = apply.match(/-- weekly review\n([\s\S]*?;)/)?.[1];
const rows = weekly ? await q(weekly) : [];
check('weekly "Wrong car?" query finds the correction next to CarNET\'s answer', rows.length === 1 && rows[0].carnet_model === '600LT' && rows[0].user_model === '570S', JSON.stringify(rows));

e = await err(back);
check('rollback applies', e === null, e);
check('rollback removed everything', (await q(`select count(*)::int n from pg_class where relname in ('carnet_usage', 'carnet_answers')`))[0].n === 0
  && (await q(`select count(*)::int n from pg_proc where proname like 'carnet_%'`))[0].n === 0);
check('migration applies again after the rollback', (await err(forward)) === null);

console.log(out.join('\n'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
