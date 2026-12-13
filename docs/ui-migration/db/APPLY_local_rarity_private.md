# Apply guide: local-rarity privacy (2026-12-14, Part 0c). The owner applies; Claude never does.

| File | What | Reversible |
|---|---|---|
| `migrations/2026-12-14_local_rarity_private.sql` | Removes public read access to `vehicle_local_rarity_aggregates`: drops the "viewable by everyone" policy and revokes every privilege from anon and authenticated. | Yes: `…_rollback.sql` restores the policy and grants exactly. |

**Why:**
- Live on 2026-12-13, anyone (signed out too) could read the table.
- All 18 buckets (~5 km) have exactly one contributor, so a bucket shows where one person scans a given car.
- Scans by users on Hidden are counted too.

**Nothing in the app changes:**
- No app code reads the table.
- `record_car_scan` reads and writes it as a security definer, owned by `postgres`, so it is not affected. Local
  rarity on new cards keeps working.

**It stops with nothing changed** unless the table has exactly the one public read policy. A second run says
"already applied".

Tested offline: `node scripts/ui-migration/test-local-rarity-private-sql.mjs` (PGlite, 13 checks).

## Before (read-only)
```sql
select polname from pg_policy where polrelid = 'public.vehicle_local_rarity_aggregates'::regclass;
-- expect: Aggregates are viewable by everyone.
select has_table_privilege('anon', 'public.vehicle_local_rarity_aggregates', 'SELECT');   -- true
```

## Steps
In the SQL editor, paste the file, run it, and expect "Success. No rows returned".

## After (read-only)
```sql
select has_table_privilege('anon', 'public.vehicle_local_rarity_aggregates', 'SELECT') as anon,
       has_table_privilege('authenticated', 'public.vehicle_local_rarity_aggregates', 'SELECT') as signed_in,
       (select count(*) from pg_policy where polrelid = 'public.vehicle_local_rarity_aggregates'::regclass) as policies;
-- expect false, false, 0
```

Then do one normal scan on a phone. The card saves and shows its local rarity as before.
