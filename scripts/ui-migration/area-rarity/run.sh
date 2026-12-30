#!/usr/bin/env bash
# Offline test of 2026-12-30_area_rarity.sql on a local Postgres (no network, no Supabase).
# Builds the live rarity functions from the repo's migrations (their md5 matches production on 2026-12-30), applies
# area rarity, scans as three players, tests sightings, backfill, a second apply, the rollback and a re-apply.
# Usage: PSQL="psql -h <socket dir> -p <port> -U postgres" scripts/ui-migration/area-rarity/run.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); db=$here/../../../docs/ui-migration/db
P="${PSQL:?set PSQL} -q -v ON_ERROR_STOP=1"
stub=$(mktemp); node "$here/stub.mjs" "$here/../test-carnet-outside-sql.mjs" | grep -v '^create role' > "$stub"
$P -c "do \$\$ begin perform 1; if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$"
name=area_rarity_test_$$
$P -c "create database $name"
for f in "$stub" $db/migrations/2026-12-14_carnet_budget.sql $db/record_car_scan.sql $db/migrations/2026-12-06_record_car_scan_uuid_fix.sql \
         $db/migrations/2026-12-21_carnet_outside.sql $db/migrations/2026-12-22_carnet_nsx_common.sql $db/migrations/2026-12-22_claude_scan.sql \
         "$here/live_helpers.sql"; do $P -d $name -f "$f" 2>&1 | grep -v NOTICE || true; done
$P -d $name -tAc "select 'live record_car_scan matches: ' || (md5(replace(prosrc, E'\r','')) = 'be1535cbda42a6d1369d3b7ad04300f2') from pg_proc where proname = 'record_car_scan'"
$P -d $name -f $db/migrations/2026-12-30_area_rarity.sql 2>&1 | grep -v NOTICE || true
$P -d $name -f "$here/matrix.sql"
$P -d $name -f "$here/e2e.sql" 2>&1 | grep -v NOTICE || true
$P -d $name -f "$here/blend.sql" 2>&1 | grep -v NOTICE || true
$P -d $name -f $db/migrations/2026-12-30_area_rarity.sql 2>&1 | grep -v NOTICE || true   # second apply
$P -d $name -f $db/migrations/2026-12-30_area_rarity_rollback.sql 2>&1 | grep -v NOTICE || true
$P -d $name -tAc "select 'rollback restored: ' || (md5(replace(prosrc, E'\r','')) = 'be1535cbda42a6d1369d3b7ad04300f2') from pg_proc where proname = 'record_car_scan'"
$P -d $name -f $db/migrations/2026-12-30_area_rarity.sql 2>&1 | grep -v NOTICE || true   # re-apply after rollback
$P -c "drop database $name"; rm -f "$stub"; echo done
