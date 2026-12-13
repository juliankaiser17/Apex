# Apply guide: CarNET budget (2026-12-14, window 9, D57). The owner applies; Claude never does.

| File | What | Reversible |
|---|---|---|
| `migrations/2026-12-14_carnet_budget.sql` | Adds `carnet_usage`, the per-day CarNET count, 1-per-second slots and per-path scan counts. Adds `carnet_answers`, CarNET's answer per photo hash, kept 180 days. Adds three functions that only the server can call. | Yes: `…_rollback.sql` drops them. |

**What it does:**
- Nothing reads or writes these tables until the server runs with `CARNET_ENABLED=true`.
- No app user can read or call any of it. There are no policies, and anon and authenticated have no grants.
- `carnet_answers` holds only the photo's SHA-256, CarNET's make, model, generation, years and probability, and the
  registry id it was mapped to. There is no user, photo or location.

**Order:**
1. Apply this migration.
2. Deploy with `CARNET_ENABLED=false`.
3. Run the accuracy test.
4. Turn CarNET on.

If CarNET is on but the tables are missing, the server never calls CarNET; every scan uses today's pipeline.

Tested offline: `node scripts/ui-migration/test-carnet-budget-sql.mjs` (PGlite).

## Steps
In the SQL editor, paste the file, run it, and expect "Success. No rows returned".

## After (read-only)
```sql
select has_table_privilege('anon', 'public.carnet_usage', 'SELECT') as anon_usage,
       has_table_privilege('authenticated', 'public.carnet_answers', 'SELECT') as signed_in_answers,
       has_function_privilege('anon', 'public.carnet_take_slot(integer,integer,integer,integer)', 'EXECUTE') as anon_slot;
-- expect false, false, false
```

## Daily usage
```sql
select day, used, by_path from public.carnet_usage order by day desc limit 14;
```
`used` counts CarNET requests, at most `CARNET_DAILY_LIMIT` per day. `by_path` counts scans by the path that
answered:

| Path | Meaning |
|---|---|
| `carnet` | CarNET answered |
| `fallback` | CarNET was unsure, said "Other", the car is pre-1995, or it isn't in the mapping table |
| `gated` | the app build is older than 33, or the scan came from the web |
| `quota_exhausted` | the daily limit was reached |
| `busy` | the next free slot was too far away |
| `timeout` / `error` | CarNET was slow or failed |

## Weekly "Wrong car?" review (for mapping-table fixes)
Corrections made in the last 7 days on scans where CarNET answered, with CarNET's answer next to the user's:
```sql
-- weekly review
select date_trunc('week', c.created_at) as wk, a.carnet_make, a.carnet_model, a.carnet_generation, a.carnet_years,
       round(a.probability, 2) as p, a.mapped_canonical_id, c.user_make, c.user_model, c.user_generation, count(*) as n
from public.scan_corrections c
join public.carnet_answers a on a.image_sha256 = c.scan_id
where c.action = 'correct' and c.created_at > now() - interval '7 days'
group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
order by n desc, wk desc;
```

**How to read it:**
- A CarNET answer that keeps getting corrected to the same car means a wrong row in
  `src/api/carnet/carnetMappingTable.ts`. It can also mean a threshold that is too low (`CARNET_MIN_PROBABILITY`).
- **Only phone-camera scans can be matched.** The join uses the photo hash. The card stores the hash of the original
  photo, and the server hashes what it received. These are the same for camera scans, which are sent unchanged
  (≤ 1280 px, < 800 KB). Gallery photos that get resized don't match.
- To see how many CarNET answers had any correction at all:
  `select count(*) from carnet_answers a join scan_corrections c on c.scan_id = a.image_sha256;`
