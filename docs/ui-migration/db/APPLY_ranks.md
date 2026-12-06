# Apply guide: rank seasons, rank ladder, cached rank on profiles (Update 1, step 2 c, partial)

**When to apply (owner, 2026-12-06):** whenever you approve it. Only `scan_tiers` waits for the Update 1 app release (see `APPLY_scan_tiers.md`).

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-06_ranks.sql` | `rank_seasons` (Season 1 = apply time → +3 months, current), `rank_definitions` (8 ranks, tiers 3→2→1, Apex tier 1 only; **placeholder thresholds, TODO-tune**), `apex_rank_for_points()`, profiles `rank_season_id`, `rank`, `rank_tier`, `rank_points` (server-written only) | nothing new |
| `migrations/2026-12-06_ranks_rollback.sql` | undo (no rank data exists yet). Roll back `profile_settings` first. | — |

Tested offline: `node scripts/ui-migration/test-update1-foundations-sql.mjs` (section "Ranks").

## Rank Points: separate file
Rank Points in `economy_ledger` and `award_rank_points()` are in `2026-12-06_rank_points.sql` (apply right after this
one; `APPLY_rank_points.md`). The owner approved widening the live currency constraint on 2026-12-06.
**TODO:** season reset job.

## Steps (owner)
1. SQL editor → paste the whole file → Run.
2. Read-only check:
   ```sql
   select name, starts_at, ends_at, is_current from public.rank_seasons;
   select count(*) from public.rank_definitions; -- 22
   ```
