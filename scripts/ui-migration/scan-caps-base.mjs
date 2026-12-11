// Shared base for test-scan-caps-sql.mjs: a PGlite database in the production state just before
// 2026-12-11_scan_caps_single_source.sql (cost_guards, apex_pro, RevenueCat fix, entitlement_status, scan_tiers,
// app_config). The schema stub is read from test-update1-foundations-sql.mjs so both tests build the same live shape.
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

export const BASE = [
  ['cost_guards (sections 1, 3a, 3, 4)', `begin;\n${COST_PARTS}\ncommit;`],
  ['apex_pro', readMigration('2026-11-22_apex_pro.sql')],
  ['RevenueCat entitlement id fix', readMigration('2026-12-10_revenuecat_entitlement_id.sql')],
  ['entitlement_status', readMigration('2026-12-06_entitlement_status.sql')],
  ['scan_tiers', readMigration('2026-12-06_scan_tiers.sql')],
  ['app_config', readMigration('2026-12-10_app_config.sql')],
];

export async function baseDb() {
  const db = new PGlite();
  await db.exec(STUB);
  for (const [name, sql] of BASE) {
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`base migration ${name}: ${e.message}`);
    }
  }
  return db;
}

/** md5 of the three function bodies, line endings ignored (the migration's own check). */
export async function bodyMd5(db) {
  const r = await db.query(`select
    (select md5(replace(prosrc, E'\\r', '')) from pg_proc where oid = 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)'::regprocedure) as consume,
    (select md5(replace(prosrc, E'\\r', '')) from pg_proc where oid = 'public.get_my_scan_quota()'::regprocedure) as quota,
    (select md5(replace(prosrc, E'\\r', '')) from pg_proc where oid = 'public.get_app_config()'::regprocedure) as config`);
  return r.rows[0];
}
