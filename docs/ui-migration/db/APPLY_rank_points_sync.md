# Apply guide: rank points for spots (2026-12-12). The owner applies; Claude never does.

Plan: Profile + ranks (owner-approved 2026-12-11, with the owner's three changes). DECISIONS D53.

**What it does:**
- **Who pays:** a new `sync_my_rank_points()`, which the Update 1 app calls on open, on resume and after each scan. It
  reads the caller's own `scan_receipts` (and, once, their old garage cards) and pays every missing key through the
  existing `award_rank_points()`. Nothing in the scan path changes: `record_car_scan`, `consume_scan_quota` and
  `/api/analyze` are not touched.
- **How much** (all in `rank_point_rules`, readable by the app for its "How to earn" list):

  | Event | RP | Key (paid once) |
  |---|---|---|
  | Spot, by the rarity the server gave the card: common / uncommon / rare / epic / legendary / mythic | 10 / 15 / 25 / 50 / 120 / 300 | `spot:<card id>` |
  | First card of a make + model (once ever, even after deleting it) | +20 | `first_model:<make-model>` |
  | Same make + model on the same UTC day: the first 3 score (order: receipt time, then card id), the 4th and later 0 | 0 from the 4th | — |
  | Card from before ranked scans (no receipt; written by the app's old fallback): flat 10, whatever rarity the app stored, at most 50 per user, oldest first | 10 | `legacy:<card id>` |

- **Thresholds** replace the 2026-12-06 placeholders (min RP):

  | Rank | III | II | I |
  |---|---|---|---|
  | Rookie | 0 | 100 | 250 |
  | Spotter | 450 | 700 | 1,000 |
  | Hunter | 1,400 | 1,900 | 2,500 |
  | Tracker | 3,200 | 4,000 | 5,000 |
  | Ace | 6,200 | 7,600 | 9,200 |
  | Elite | 11,000 | 13,000 | 15,500 |
  | Legend | 18,500 | 22,000 | 26,000 |
  | Apex | 30,000 | | |

  Tunable later with a plain `update public.rank_definitions …` (then the same profile recompute as in the file).
  Review after about 3 weeks of Season 1 with the report below.
- **"Before ranked scans"** is set once, when the file is first applied: `apex_settings.rank_legacy_before` = the time
  of the first receipt ever (receipts only started after the B-5 and uuid fixes). A card the app writes without a
  receipt after that never counts, so the fallback can't be used to farm points. A re-apply keeps the value. (With
  no receipts at all it would be the apply time; production has had receipts since the uuid fix, row 1b.)
- `get_public_profile()` also returns `rank_points`. Nothing else in it changes.

| # | File | What | Reversible |
|---|---|---|---|
| 1 | `migrations/2026-12-12_rank_points_sync.sql` | `rank_point_rules`, thresholds, cut-off, `apex_rank_model_slug()`, `sync_my_rank_points()`, `get_public_profile()` + `rank_points` | yes: `…_rollback.sql` puts back the placeholders and the 2026-12-06 `get_public_profile()` exactly, drops the rest. **Points already paid are kept** (removing them is a separate decision: a negative award per user). |

**When:** any time; `ranks`, `rank_points` and `profile_settings` are live (2026-12-10). Before the Update 1 build
ships: without it, the app's sync call fails quietly and Profile shows 0 RP / Rookie III. Row 4c in
`APPLY_PLAN_production_2026-12.md`.

**It stops, and nothing changes,** unless all of these hold:
- `award_rank_points`, `apex_rank_for_points`, `rank_definitions`, `rank_seasons`, `apex_settings`, `scan_receipts`
  exist; `scan_receipts` has `user_id, card_id, make, model, rarity, created_at`; `garage` has `id, user_id, scanned_at`;
- exactly one current season;
- the live `get_public_profile()` is the 2026-12-06 version (md5), so a hand edit is never overwritten.

A second run changes nothing.

## Before (read-only)
```sql
-- the cut-off the file will store, and how many old cards would get the flat 10
select min(created_at) as first_receipt from public.scan_receipts;
select count(*) as legacy_cards, count(distinct g.user_id) as users
  from public.garage g
 where g.scanned_at < (select min(created_at) from public.scan_receipts)
   and not exists (select 1 from public.scan_receipts r where r.card_id::text = g.id::text);
-- expect about 13 cards / 3 users (OQ-21 counted those on 2026-12-06); paid only when each user's app syncs
select count(*) from public.economy_ledger where currency_type = 'rank_points';   -- expect 0: nothing pays yet
```

## Steps
1. SQL editor → paste the whole file → Run. Expect "Success".
   - If it says `rank_points_sync stopped, nothing changed: …`, paste the message to Claude.
2. Check (read-only):
   ```sql
   select key, value from public.rank_point_rules order by sort_order;                   -- 10 rows, as the table above
   select rank, tier, min_points from public.rank_definitions order by sort_order;      -- the new thresholds
   select value from public.apex_settings where key = 'rank_legacy_before';            -- = first_receipt above
   select has_function_privilege('anon', 'public.sync_my_rank_points()', 'execute');   -- false
   select has_function_privilege('authenticated', 'public.sync_my_rank_points()', 'execute'); -- true
   ```
3. Optional self-test from the app (Update 1 build, signed in): open Profile; your rank points appear and a second
   open pays nothing new. Or read your own ledger:
   ```sql
   select idempotency_key, amount, created_at from public.economy_ledger
    where currency_type = 'rank_points' and user_id = '<your user id>' order by created_at;
   ```

## Report: rank points by user (read-only; run after ~3 weeks of Season 1)
```sql
-- 1. spread: users, percentiles, top
select count(*) filter (where rank_points > 0)                        as users_with_points,
       percentile_disc(0.50) within group (order by rank_points)     as p50,
       percentile_disc(0.75) within group (order by rank_points)     as p75,
       percentile_disc(0.90) within group (order by rank_points)     as p90,
       percentile_disc(0.99) within group (order by rank_points)     as p99,
       max(rank_points)                                              as top
  from public.profiles where rank_points > 0;

-- 2. users per rank and tier (empty ranks show 0)
select d.rank, d.tier, d.min_points, count(p.id) as users
  from public.rank_definitions d
  left join public.profiles p on p.rank = d.rank and p.rank_tier = d.tier and p.rank_points > 0
 group by d.rank, d.tier, d.min_points, d.sort_order
 order by d.sort_order;

-- 3. buckets
select case when rank_points < 100 then '0–99' when rank_points < 450 then '100–449'
            when rank_points < 1400 then '450–1,399' when rank_points < 3200 then '1,400–3,199'
            when rank_points < 6200 then '3,200–6,199' when rank_points < 11000 then '6,200–10,999'
            when rank_points < 18500 then '11,000–18,499' when rank_points < 30000 then '18,500–29,999'
            else '30,000+' end as bucket,
       count(*) as users
  from public.profiles where rank_points > 0
 group by 1 order by min(rank_points);

-- 4. where the points come from
select reason, count(*) as awards, sum(amount) as points
  from public.economy_ledger where currency_type = 'rank_points'
 group by reason order by points desc;
```
What to look for: the plan aimed at casual (about 3 spots a week) ≈ Spotter, daily free ≈ Tracker, maxed free ≈
Elite, heavy Pro ≈ Apex by the season's end (about 10 Mar 2027). If most active users sit in Rookie, or many reach
Apex early, change `rank_definitions` and re-run the profile recompute from the file (section 2).

## Tested (offline, PGlite; no network)
`node scripts/ui-migration/test-rank-points-sql.mjs` 47/47 (2026-12-11). Base: production's shape in apply order
(`rank-base.mjs`). It covers:
- refusals (missing column, no current season, unexpected `get_public_profile`) leave nothing behind;
- apply twice; `consume_scan_quota`, `get_my_scan_quota`, `award_rank_points` unchanged (md5); the file never
  creates `record_car_scan` and never writes `garage` or `scan_receipts`;
- rules, thresholds, cached rank recomputed (1,500 RP: Spotter I → Hunter III), cut-off = first receipt;
- anon refused, no user id refused, users still can't call `award_rank_points`, rules read-only;
- spots by rarity, unknown rarity → common, first-of-model once per make + model (case and spaces ignored), the 4th
  same-model spot of a UTC day pays 0 and the next day pays again;
- legacy: 50 of 52 paid at 10 each (a stored "mythic" still pays 10), a card without a receipt after the cut-off
  pays nothing, deleting legacy cards does not let more in;
- a second sync pays nothing; re-spotting a deleted model pays the spot but not the bonus again;
- another user's sync touches only that user; `get_public_profile` shows `rank_points`;
- rollback (placeholders and the old `get_public_profile` back, points kept) and re-apply (nothing paid twice).

Existing SQL tests unchanged: `test-update1-foundations-sql` 200/200, `test-scan-caps-sql` 41/41,
`test-app-config-sql` 21/21.
