// Shared base for test-rank-points-sql.mjs: a PGlite database in the production state just before
// 2026-12-12_rank_points_sync.sql. The schema stub is read from test-update1-foundations-sql.mjs; then the live
// migrations in production order (cost_guards parts, apex_pro, RevenueCat fix, moderation, L6 allow-list, Update 1 row 2,
// scan_tiers, app_config, scan caps). scan_receipts is not in the stub: added here with its live columns
// (2026-11-21_record_car_scan_columns.sql checks them; created_at is queried in APPLY_PLAN_production_2026-12.md).
// Dev only, no network.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const readMigration = name => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', name), 'utf8');

const between = (s, from, to) => {
  const a = s.indexOf(from);
  const b = s.indexOf(to, a + 1);
  if (a < 0 || b < 0) throw new Error(`marker not found: ${from} / ${to}`);
  return s.slice(a, b);
};

const FOUNDATIONS = fs.readFileSync(path.join(repo, 'scripts/ui-migration/test-update1-foundations-sql.mjs'), 'utf8');
const STUB = between(FOUNDATIONS, 'const STUB = `', '\n`;').slice('const STUB = `'.length);
const COST = readMigration('2026-11-21_cost_guards.sql');
const COST_PARTS = [
  between(COST, '-- 1. Counters', '-- Which request header holds'),
  between(COST, '-- 3a. Private per-user rows', '-- 4. Profile guard'),
  between(COST, '-- 4. Profile guard', '-- 5. Write limits'),
].join('\n');

// live shape of the tables the scan RPC writes (only what the rank sync reads)
const SCAN_TABLES = `
alter table public.garage add column if not exists rarity text;
create table if not exists public.scan_receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  card_id uuid, make text, model text, rarity text, xp_earned integer, client_ip text, ai_confidence double precision,
  image_hash text, created_at timestamptz not null default now());
alter table public.scan_receipts enable row level security;
`;

export const BASE = [
  ['cost_guards (sections 1, 3a, 3, 4)', `begin;\n${COST_PARTS}\ncommit;`],
  ['apex_pro', readMigration('2026-11-22_apex_pro.sql')],
  ['RevenueCat entitlement id fix', readMigration('2026-12-10_revenuecat_entitlement_id.sql')],
  ['moderation', readMigration('2026-11-27_moderation.sql')],
  ['L6 allow-list', readMigration('2026-12-08_profiles_public_columns.sql')],
  ['entitlement_status', readMigration('2026-12-06_entitlement_status.sql')],
  ['ranks', readMigration('2026-12-06_ranks.sql')],
  ['rank_points', readMigration('2026-12-06_rank_points.sql')],
  ['profile_settings', readMigration('2026-12-06_profile_settings.sql')],
  ['block_gaps', readMigration('2026-12-06_block_gaps.sql')],
  ['feed_preferences', readMigration('2026-12-06_feed_preferences.sql')],
  ['scan_tiers', readMigration('2026-12-06_scan_tiers.sql')],
  ['app_config', readMigration('2026-12-10_app_config.sql')],
];

export async function baseDb({ scanTables = true } = {}) {
  const db = new PGlite();
  await db.exec(STUB);
  if (scanTables) await db.exec(SCAN_TABLES);
  for (const [name, sql] of BASE) {
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`base migration ${name}: ${e.message}`);
    }
  }
  return db;
}

/** md5 of a function body, line endings ignored (the migration's own check). */
export async function fnMd5(db, signature) {
  const r = await db.query(`select md5(replace(prosrc, E'\\r', '')) as m from pg_proc where oid = to_regprocedure($1)`, [signature]);
  return r.rows[0]?.m ?? null;
}
