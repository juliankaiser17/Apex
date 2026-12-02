// Offline SQL test for 2026-12-02_discovery_attribution.sql (PGlite). No network.
// Run: node scripts/ui-migration/test-discovery-attribution-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db', rel), 'utf8');
const MIGRATION = read('migrations/2026-12-02_discovery_attribution.sql');
const ROLLBACK = read('migrations/2026-12-02_discovery_attribution_rollback.sql');

const ALLOWED = [
  'instagram',
  'tiktok',
  'youtube',
  'friend_family',
  'community_forum',
  'creator_influencer',
  'google_search',
  'app_store',
  'car_meet_event',
  'other',
];

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const NO_PROFILE = '00000000-0000-4000-8000-000000000099';

const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create table public.profiles (id uuid primary key, username text);
insert into public.profiles values ('${A}', 'alpha'), ('${B}', 'beta');
`);

async function as(uid, sql, params = []) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [
    uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : '{"role":"anon"}',
  ]);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

const err = async (uid, sql, params = []) => {
  try {
    await as(uid, sql, params);
    return null;
  } catch (e) {
    return String(e.message || e);
  }
};

async function suite(label) {
  console.log(`\n== ${label}`);
  await db.exec('delete from public.user_discovery_sources');

  check(
    'anon cannot call record_discovery_source',
    !!(await err(null, `select public.record_discovery_source('instagram')`)),
  );
  check(
    'unprofiled auth user rejected (42501)',
    /sign in first/.test((await err(NO_PROFILE, `select public.record_discovery_source('instagram')`)) || ''),
  );
  check(
    'invalid source rejected (22023)',
    /invalid_discovery_source/.test((await err(A, `select public.record_discovery_source('bogus_channel')`)) || ''),
  );
  check(
    'empty source rejected (22023)',
    /invalid_discovery_source/.test((await err(A, `select public.record_discovery_source('   ')`)) || ''),
  );
  check(
    'anon cannot select directly from user_discovery_sources',
    !!(await err(null, `select count(*) from public.user_discovery_sources`)),
  );
  check(
    'authenticated cannot insert directly into user_discovery_sources',
    !!(await err(A, `insert into public.user_discovery_sources (user_id, source) values ('${A}', 'instagram')`)),
  );

  // First submission records and trims/lowercases
  const r1 = (await as(A, `select public.record_discovery_source('  YouTube ') r`)).rows[0].r;
  check('first valid submission recorded cleanly', r1.status === 'recorded' && r1.source === 'youtube', JSON.stringify(r1));

  // Duplicate / overwrite attempt does not overwrite
  const r2 = (await as(A, `select public.record_discovery_source('tiktok') r`)).rows[0].r;
  check('duplicate submission does not overwrite first source', r2.status === 'exists' && r2.source === 'youtube', JSON.stringify(r2));

  // RLS own-row isolation
  const bRows = (await as(B, `select count(*)::int n from public.user_discovery_sources`)).rows[0].n;
  const aRows = (await as(A, `select source from public.user_discovery_sources`)).rows;
  check('RLS isolates own rows only', bRows === 0 && aRows.length === 1 && aRows[0].source === 'youtube');

  // Verify every canonical allowed value works
  for (const src of ALLOWED) {
    const uid = `00000000-0000-4000-8000-${String(ALLOWED.indexOf(src) + 100).padStart(12, '0')}`;
    await db.exec(`insert into public.profiles values ('${uid}', 'u_${src}') on conflict (id) do nothing`);
    const res = (await as(uid, `select public.record_discovery_source($1) r`, [src])).rows[0].r;
    check(`allowed option "${src}" accepted`, res.status === 'recorded' && res.source === src);
  }
}

await db.exec(MIGRATION);
await suite('first apply');
await db.exec(MIGRATION);
await suite('re-applied (idempotent)');

await db.exec(ROLLBACK);
console.log('\n== rollback');
check(
  'rollback removes RPC',
  !!(await err(A, `select public.record_discovery_source('instagram')`)),
);
check(
  'rollback preserves collected user_discovery_sources data',
  (await db.query(`select count(*)::int n from public.user_discovery_sources`)).rows[0].n === 11,
);

await db.exec(MIGRATION);
await suite('re-applied after rollback');

console.log(`\n${passed} passed, ${failed} failed`);
await db.close();
process.exitCode = failed ? 1 : 0;
