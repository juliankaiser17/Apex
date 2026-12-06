# Apply guide: Rank Points in `economy_ledger` + `award_rank_points()` (Update 1, step 2 c)

**When to apply (owner, 2026-12-06):** whenever you approve it. Only `scan_tiers` waits for the Update 1 app release (see `APPLY_scan_tiers.md`).

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-06_rank_points.sql` | widens the live `economy_ledger_currency_type_check` from `('xp','coins')` to `('xp','coins','rank_points')` (owner approved 2026-12-06); adds `economy_ledger.idempotency_key` + partial unique index on `(user_id, currency_type, idempotency_key)`; `award_rank_points(user, amount, reason, idempotency_key)` (service role / security-definer functions only) | `2026-12-06_ranks.sql` |
| `migrations/2026-12-06_rank_points_rollback.sql` | undo: **deletes every `rank_points` ledger row** and clears the cached rank on profiles (the old constraint cannot come back while they exist), restores the constraint, drops the column, index and function. Export first. | — |

Order for all of Update 1 (production, owner 2026-12-06): **entitlement_status → ranks → rank_points → profile_settings →
block_gaps → feed_preferences** whenever you approve them; **scan_tiers last, with the Update 1 app release** (it changes
live limits: Free drops to 5 scans a day) and after the `/api/analyze` build from protected window 7 is on Vercel.
Roll back in the reverse order (scan_tiers first). Both orders tested offline.

Tested offline: `node scripts/ui-migration/test-update1-foundations-sql.mjs` (section "Rank Points"). Mutation run:
without the same-key guard and its index, 6 checks fail.

## How `award_rank_points` works (one transaction)
1. Locks the user's profile row (one award at a time per user).
2. Same `idempotency_key` already written for this user and currency → nothing changes, returns `{"status":"duplicate", …}`.
3. Balance = sum of the user's `rank_points` ledger rows (the ledger is the source of truth). New balance must stay ≥ 0;
   negative amounts are allowed for corrections.
4. Writes one ledger row (`currency_type 'rank_points'`, `balance_after`, `idempotency_key`).
5. Updates `profiles.rank_points`, `rank`, `rank_tier` (from `rank_definitions`, placeholder thresholds) and
   `rank_season_id` (the current season).

Who can call it: the service role, and any security-definer function (they run as the owner), e.g. a future
"crown take" function. Signed-in users and anon cannot. Users can read their own ledger rows (existing policy).
Key format suggestion: `<event>:<id>`, e.g. `spot:<card id>`, `crown:<take id>`, `season_reset:<season id>`.

**TODO:** season reset (a negative `season_reset` entry per user through this function). Nothing calls
`award_rank_points` yet; which events award points, and how many, is for the ranks phase.

## Steps (owner)
1. Read-only check first (must be 0):
   `select count(*) from public.economy_ledger where currency_type not in ('xp','coins');`
2. SQL editor → paste the whole file → Run.
3. Check:
   ```sql
   select pg_get_constraintdef(oid) from pg_constraint where conname = 'economy_ledger_currency_type_check';
   select has_function_privilege('authenticated', 'public.award_rank_points(uuid,integer,text,text)', 'execute') as auth_false;
   ```
