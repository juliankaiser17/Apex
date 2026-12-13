// Offline test for 2026-12-14_local_rarity_private.sql (Part 0c). PGlite with a Supabase-like stub; the table, its
// grants and its policy are set up exactly as live on 2026-12-13 (read-only catalog query). A SECURITY DEFINER
// stand-in for record_car_scan checks that the scan path still reads and writes the table.
// Run: node scripts/ui-migration/test-local-rarity-private-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mig = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const forward = mig('2026-12-14_local_rarity_private.sql');
const back = mig('2026-12-14_local_rarity_private_rollback.sql');

let passed = 0, failed = 0;
const out = [];
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; out.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`); };
const U = '00000000-0000-4000-8000-00000000000a';

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  create table public.vehicle_local_rarity_aggregates (
    id uuid primary key default gen_random_uuid(), geography_bucket_id text, coarse_area_name text,
    canonical_vehicle_id text, make text, model_family text, weighted_observation_count numeric(10,2),
    unique_contributor_count integer, local_rarity_tier text, updated_at timestamptz default now(),
    unique (geography_bucket_id, canonical_vehicle_id));
  alter table public.vehicle_local_rarity_aggregates enable row level security;
  grant all on public.vehicle_local_rarity_aggregates to anon, authenticated, service_role;
  create policy "Aggregates are viewable by everyone." on public.vehicle_local_rarity_aggregates for select using (true);
  insert into public.vehicle_local_rarity_aggregates (geography_bucket_id, coarse_area_name, canonical_vehicle_id,
    make, model_family, weighted_observation_count, unique_contributor_count, local_rarity_tier)
  values ('b_1', 'Somewhere', 'ferrari-458-italia', 'Ferrari', '458', 1, 1, 'mythic');
  -- stand-in for record_car_scan: security definer, owned by the superuser like the live one (postgres)
  create function public.record_scan_stub(p_bucket text, p_canon text) returns text language plpgsql security definer
    set search_path = public as $$
    declare v_tier text;
    begin
      insert into vehicle_local_rarity_aggregates (geography_bucket_id, canonical_vehicle_id, make, model_family,
        weighted_observation_count, unique_contributor_count, local_rarity_tier)
      values (p_bucket, p_canon, 'X', 'Y', 1, 1, 'rare')
      on conflict (geography_bucket_id, canonical_vehicle_id) do update
        set weighted_observation_count = vehicle_local_rarity_aggregates.weighted_observation_count + 1;
      select local_rarity_tier into v_tier from vehicle_local_rarity_aggregates
       where geography_bucket_id = p_bucket and canonical_vehicle_id = p_canon;
      return v_tier;
    end $$;
  grant execute on function public.record_scan_stub(text, text) to authenticated;
`);
const as = role => role === 'authenticated'
  ? `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${U}"}', false);`
  : `set role ${role};`;
const count = async role => {
  try { const r = await db.query(`${'select'} 1`); void r; await db.exec(as(role));
    const n = (await db.query(`select count(*)::int n from public.vehicle_local_rarity_aggregates`)).rows[0].n;
    await db.exec('reset role'); return n;
  } catch (e) { await db.exec('reset role'); return `error: ${e.message}`; }
};
const fails = async sql => {
  try { await db.exec(sql); return null; } catch (e) {
    await db.exec('rollback').catch(() => {});   // the migration's own begin/commit leaves the transaction aborted
    await db.exec('reset role').catch(() => {});
    return e.message;
  }
};

check('before: anon can read the buckets (the leak)', (await count('anon')) === 1);
check('before: signed-in users can read the buckets', (await count('authenticated')) === 1);

const err = await fails(forward);
check('migration applies', err === null, err);
check('after: anon cannot read', String(await count('anon')).startsWith('error: permission denied'));
check('after: signed-in users cannot read', String(await count('authenticated')).startsWith('error: permission denied'));
check('after: service_role still reads', (await count('service_role')) === 1);
await db.exec(as('authenticated'));
const tier = (await db.query(`select public.record_scan_stub('b_1', 'ferrari-458-italia') t`)).rows[0].t;
const tier2 = (await db.query(`select public.record_scan_stub('b_2', 'bmw-m3') t`)).rows[0].t;
await db.exec('reset role');
check('scan path (security definer) still reads and writes', tier === 'mythic' && tier2 === 'rare', `${tier} ${tier2}`);
check('no policy left', (await db.query(`select count(*)::int n from pg_policy where polrelid = 'public.vehicle_local_rarity_aggregates'::regclass`)).rows[0].n === 0);
check('migration can be applied twice', (await fails(forward)) === null);

// a table that is not in the expected state is left alone
const db2err = await (async () => {
  await db.exec(`create policy "extra" on public.vehicle_local_rarity_aggregates for select to authenticated using (false)`);
  const e = await fails(forward);
  await db.exec(`drop policy "extra" on public.vehicle_local_rarity_aggregates`);
  return e;
})();
check('unexpected policies: stops with nothing changed', db2err !== null && db2err.includes('stopped, nothing changed'), db2err);

const errB = await fails(back);
check('rollback applies', errB === null, errB);
check('rollback: anon can read again (old behaviour)', (await count('anon')) === 2);
check('migration applies again after the rollback', (await fails(forward)) === null && String(await count('anon')).startsWith('error'));

console.log(out.join('\n'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
