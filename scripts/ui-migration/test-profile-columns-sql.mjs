// Offline SQL test: 2026-11-22_profile_columns.sql is SUPERSEDED (2026-12-08) by 2026-12-08_profiles_public_columns.sql
// and must refuse to run, changing nothing. The new migration's own test is test-profiles-public-columns-sql.mjs.
// PGlite, no network. Run: node scripts/ui-migration/test-profile-columns-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
let passed = 0;
let failed = 0;
const check = (name, ok) => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
};

const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
grant usage on schema public to anon, authenticated;
create table public.profiles (id uuid primary key, username text, coins integer default 50, location_sharing text);
grant select on public.profiles to anon, authenticated;`);
await db.exec(read('2026-11-22_get_my_profile.sql'));

let refused = false;
try { await db.exec(read('2026-11-22_profile_columns.sql')); } catch (e) { refused = /SUPERSEDED/.test(e.message); }
await db.exec('rollback').catch(() => {});
check('the superseded deny-list migration refuses to run', refused);
const r = await db.query("select has_table_privilege('anon', 'public.profiles', 'select') a");
check('… and changes nothing (table-level SELECT still as before)', r.rows[0].a === true);

console.log(`\nsuperseded profile columns SQL: ${passed}/${passed + failed} passed`);
await db.close();
process.exitCode = failed ? 1 : 0;
