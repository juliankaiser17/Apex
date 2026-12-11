# Production apply plan: B-5, L6 profile_columns, Update 1 (written 2026-12-06; the owner applies, Claude never does)

## Live state (read-only catalog checks, 2026-12-10): what is applied
| What | Applied? | Evidence (read-only, project `nxrtnexhyieiszgglhbn`) |
|---|---|---|
| B-5 `2026-11-21_record_car_scan_columns.sql` | **yes** (owner, 2026-12-06 08:41 UTC) | `garage.image_hash`, `xp_awarded`, `caption` exist; trigger `apex_garage_xp_compat` exists |
| 1b `2026-12-06_record_car_scan_uuid_fix.sql` | **yes** | live `record_car_scan` body calls `gen_random_uuid()`, no `uuid_generate_v4`. It works: 78 `scan_receipts` and 78 `car_scan` ledger rows in total; 21 receipts in the last 48 h = 21 new garage cards; last receipt 2026-12-10 02:13 UTC |
| L6 **allow-list** `2026-12-08_profiles_public_columns.sql` | **yes** | anon / authenticated have no table-level SELECT on `profiles`; anon can read exactly the 12 allow-listed columns; `coins`, `latitude`, `location_sharing`, `allow_hunts`, `last_login_at`, `daily_scans_count` not readable; `get_my_profile()` has `search_path=""` |
| L6 old deny-list `2026-11-22_profile_columns.sql` | **no, and never**: SUPERSEDED, the file now raises before changing anything | — |
| `2026-12-08_profiles_clear_coordinates.sql` | **no** | 137 of 137 profiles have `latitude` / `longitude` set, **all `0, 0`** (the column default `0`); 0 non-zero rows |
| Update 1 (`entitlement_status`, `scan_tiers`, `ranks`, `rank_points`, `profile_settings`, `block_gaps`, `feed_preferences`) | **no** | no `is_pro()`, `get_my_scan_quota()`, `rank_seasons`, `feed_preferences`, `profile_private`, `profiles.profile_visibility`, `economy_ledger.idempotency_key`; `consume_scan_quota` has no monthly code |

**Known gap in the live build after the allow-list:** 1.0.24 (`51a28a6`) reads its own `location_sharing` with a plain
select (`src/features/privacy/locationSharing.ts:126`), which is now refused, so Settings → Location sharing shows the
phone's saved copy. The server still enforces the saved setting. Fixed in the app on `update1/db-foundations`
(`292d487`, reads through `get_my_profile()`); it reaches users with the next build.

## Live state (read-only checks, 2026-12-06; kept for history)
- **B-5 is needed: `record_car_scan` fails on every call.** Last 24 h: 81 calls to `/rest/v1/rpc/record_car_scan`, all
  HTTP 400; Postgres logs `column "image_hash" does not exist` (last at 06:49 UTC). Last 48 h: 49 new garage cards,
  0 `scan_receipts` (0 ever), 0 `economy_ledger` rows with reason `car_scan` (0 ever). Cards exist only because the app
  falls back to a direct garage upsert, so no server XP, no receipt, no server duplicate check.
- B-5's own precondition block would pass: no missing columns or functions, no blocking NOT NULL garage column,
  `garage.scanned_at` has a default, `spot_locations` exists.
- **Update 2026-12-06 08:41 UTC: B-5 applied by the owner** (columns, trigger and index checked). The self-test then
  showed a second bug: `record_car_scan` calls `uuid_generate_v4()`, which lives only in the `extensions` schema, and
  runs with `search_path = public, pg_temp`, so it still fails ("function uuid_generate_v4() does not exist"). Already
  noted in PROGRESS on 2026-11-26, but missed in this plan. Fix: row 1b. Until then the app keeps its fallback (direct
  garage write), so users see no change.
- L6: step 1 `get_my_profile()` is live; step 2 `profile_columns` is not (anon / authenticated still have table-level
  SELECT on `profiles`). No view depends on `profiles`.

## Order (updated 2026-12-11)
**Applied by the owner on 2026-12-10** (read-only check, 2026-12-11): 1d, 1e, 1f, all of row 2, and row 4 `scan_tiers`
together with `scan_tiers_live = 'true'` (16:12 UTC; earlier than planned, so free users of the live 1.0.24 are
limited to 5 a day from then on). Still open: **4b**, **4c**.

| # | What | When | Depends on |
|---|---|---|---|
| 1 | ~~**B-5** `2026-11-21_record_car_scan_columns.sql`~~ | **DONE** (2026-12-06 08:41 UTC) | — |
| 1b | ~~**`record_car_scan` uuid fix** `2026-12-06_record_car_scan_uuid_fix.sql`~~ | **DONE** (live body uses `gen_random_uuid()`; receipts flowing) | — |
| 1c | ~~**L6** `2026-12-08_profiles_public_columns.sql` (allow-list)~~ | **DONE** (replaces old row 3; `APPLY_profiles_public_columns.md`) | — |
| 1d | **`2026-12-08_profiles_clear_coordinates.sql`** | any time: every stored value is `0, 0`, nothing reads them (see "Coordinate clean-up" below) | 1c |
| 1e | **`2026-12-10_revenuecat_entitlement_id.sql`** (RevenueCat entitlement `apex_pro`, not `pro`) | **before monetization is switched on**, and before `entitlement_status` | `apex_pro` (live). Guide: `APPLY_revenuecat_entitlement_id.md` |
| 1f | **`2026-12-10_app_config.sql`** (`get_app_config()`: minimum versionCode `32`, `scan_tiers_live` `false`) | before the Update 1 build ships; blocks nobody | 1e; `apex_settings` (cost_guards, live). Guide: `APPLY_app_config.md` |
| 2 | Update 1: `entitlement_status` → `ranks` → `rank_points` → `profile_settings` → `block_gaps` → `feed_preferences` | whenever you approve | each file's APPLY guide; `entitlement_status` after 1e |
| ~~3~~ | ~~**L6 step 2** `2026-11-22_profile_columns.sql`~~ | **NEVER**: superseded by 1c, and the file now refuses to run | — |
| 4 | Update 1: `scan_tiers` | **with the Update 1 app release**, and only after the `/api/analyze` build that knows `USER_MONTHLY_LIMIT_EXCEEDED` is deployed on Vercel; **same step:** `scan_tiers_live = 'true'` (`APPLY_app_config.md`) | `entitlement_status`, 1f |
| 4b | **`2026-12-11_scan_caps_single_source.sql`** (one source for the caps: `consume_scan_quota`, `get_my_scan_quota` and `get_app_config` read the three `apex_settings` keys, no numbers in SQL) | any time after 4 and 1f; before the Update 1 build ships, so its text shows the server's caps (without it, it falls back to 5 / 20 / 300). Changes no limit today | 4, 1f. Guide: `APPLY_scan_caps_single_source.md` |
| 4c | **`2026-12-12_rank_points_sync.sql`** (rank points for spots: `sync_my_rank_points()` pays spots / first-of-model / pre-B-5 cards through `award_rank_points`; `rank_point_rules`; real thresholds; `get_public_profile` + `rank_points`). No scan-path change | any time; before the Update 1 build ships (without it the app's sync fails quietly and Profile shows 0 RP) | row 2 (`ranks`, `rank_points`, `profile_settings`). Guide: `APPLY_rank_points_sync.md` |

B-5 and Update 1 do not touch the same objects: B-5 adds garage columns + a trigger; `record_car_scan` then writes
`'xp'` ledger rows, which the widened currency constraint (`rank_points`) still allows; its rows pass the
private-collection and block policies (they only filter reads).

**L6 and Update 1 (updated 2026-12-10):** the live L6 is the allow-list: any column added later is private until a
migration grants it. `ranks.sql` and `profile_settings.sql` grant SELECT on their new public columns explicitly, and
the allow-list file grants them too if it is re-applied after Update 1. `test-update1-foundations-sql.mjs` now applies
the allow-list in its base build, before every Update 1 migration (the production order), and re-applies it after
(198/198, 2026-12-10).

## Which builds have windows 1 and 3 (checked 2026-12-06, read-only)
Window 1 (`18319fc`, 21 Nov) and window 3 (`acc35ff`, 22 Nov) always ship together: no Android web-bundle sync
happened between them. Each AAB's own manifest was read, and its web code checked for the window 3 call
`get_my_profile`. Release AABs are built in `DownloadsApex-mainApex-main`, not from this repo's `build.gradle`
(never bumped, still 6 / 1.0.5).

| versionName | versionCode | AAB built | Web bundle | Windows 1 + 3 |
|---|---|---|---|---|
| 1.0.6 | 7 | 17 Nov | old Apex-main code | no |
| 1.0.7 | 8 | 23 Nov 16:51 | sync `07c2686` | **yes (first)** |
| 1.0.8–1.0.9 | 9–10 | no AAB on disk | ? | unknown |
| 1.0.10 | 11 | 24 Nov 00:09 | old Apex-main code | **no** |
| 1.0.11 | 12 | 24 Nov 02:19 | sync `e29dbc4` | yes |
| 1.0.12 | 13 | 24 Nov 11:03 | old Apex-main code | **no** |
| 1.0.13 | 14 | 24 Nov 11:23 | old Apex-main code | **no** |
| 1.0.14 | 15 | 24 Nov 15:00 | old Apex-main code | **no** |
| 1.0.14 | 22 | 25 Nov 11:05 | old Apex-main code (same bundle as 15) | **no** |
| 1.0.15 | 23 (inferred) | no AAB on disk | ? | unknown |
| 1.0.16–1.0.19 | 24–27 (inferred) | after the D35 release guard (26 Nov) | syncs `4e3b862` … `dbdc444` | yes |
| 1.0.24 | 32 | 2 Dec 17:02 | sync `51a28a6` | yes |

"Old Apex-main code" = the D33 / D35 bug (a sync inside Apex-main overwrote the copied bundle): bundle not tracked here,
no `get_my_profile`. Codes 23–31 are inferred from steady +1 numbering (1.0.14 = 22 read, 1.0.19 = 27 from
`OWNER_ACTIONS.md`, 1.0.24 = 32 read); their AABs were overwritten.

**Rule for Play Console:** versionCode ≥ 24 has both windows; 8 and 12 have them too. 7 and below, 11, 13, 14, 15
and 22 do not; 9, 10 and 23 are unknown, so treat them as not.

## B-5: what it does, risk, verify
- **Does:** adds nullable `garage.image_hash`, `xp_awarded`, `caption`, a duplicate-check index and the
  `apex_garage_xp_compat` trigger (`xp_earned` from `xp_awarded`). `record_car_scan` itself is not edited.
- **Effect:** from the first scan after it, the server mints the card, adds XP to `profiles`, writes a scan receipt and
  an `'xp'` ledger row, and refuses a repeat photo within 24 h (0 XP).
- **Risk:**
  - phones on a build from before window 1 award the scan XP twice on the phone; the server counts it once, so those
    users see their XP drop back after a restart. Privacy is not affected (the server keeps scan-time positions
    owner-only). Lower it by applying when most active installs are on versionCode ≥ 24 (table above).
  - XP earned before B-5 stays missing on the server (OQ-21 back-fill: still your decision).
  - additive only; rollback (`…_record_car_scan_columns_rollback.sql`) removes the three columns' values and the RPC
    fails again as today.
- **Verify** (from `APPLY_record_car_scan_columns.md`):
  1. its one-row check: `caption:text, image_hash:text, xp_awarded:integer` / `O` / `1`;
  2. `checks/2026-11-20_location_sharing_selftest.sql` → "APEX SELF-TEST PASSED … scan RPC works, its card has no
     coordinates";
  3. scan one car with the app, then (aggregates only):
     ```sql
     select (select count(*) from public.scan_receipts where created_at > now() - interval '15 minutes') as receipts,
            (select count(*) from public.economy_ledger where reason = 'car_scan' and created_at > now() - interval '15 minutes') as ledger;
     ```
     both ≥ 1; Supabase → Logs → API: `rpc/record_car_scan` answers 200, no new `image_hash does not exist`.

## Coordinate clean-up `2026-12-08_profiles_clear_coordinates.sql` (checked 2026-12-10, read-only)
- **Does:** one `UPDATE public.profiles SET latitude = null, longitude = null WHERE either is not null` (or `0, 0` if
  the columns were NOT NULL; live they are nullable, default `0`). Raises a notice with the row count. No rollback.
- **What is there today:** 137 / 137 profiles have both set, **all exactly `0, 0`** (0 non-zero rows). They are the
  column default, not positions. So the clean-up only turns `0` into `NULL`; no information is lost.
- **Who uses them:** nobody.
  - App (1.0.24 = `51a28a6` and `update1/db-foundations`): no `profiles` query selects or writes `latitude` /
    `longitude`. The own-profile read names its columns (`get_my_profile` + `fullColumns`, no coordinates); writes send
    only `id`, `username`, `display_name`, `avatar_url`, `city`, `country`. The store's `user.latitude = 0` is a local
    default, never loaded from the server.
  - Live database: no view depends on `profiles`. The two functions whose text mentions both `profiles` and
    `latitude` use the **garage** row's coordinates: `apex_garage_location_guard` (`NEW.latitude`, reads only
    `profiles.location_sharing`) and `record_car_scan` (inserts the scan's position into `garage`).
  - Since the allow-list, anon / authenticated cannot read the columns anyway.
- **Safe to apply now:** yes. Low value (nothing real is stored), harmless. New sign-ups will get `0, 0` again from the
  column default; dropping the two columns is the real end state (later, ask first).

## L6 profile_columns (OLD deny-list, SUPERSEDED 2026-12-08: never apply; kept for history)
- **Does:** anon / authenticated can read only the public columns of `profiles`; private ones (`coins`, `last_scan_at`,
  `last_login_at`, the old scan counters, coordinates, `default_privacy_level`, push tokens, …) only through
  `get_my_profile()` (own row).
- **Risk:** a build without window 3 (versionCode 7 and below, 11, 13, 14, 15, 22; 9, 10, 23 unknown) reads its own
  coins / last scan with a plain select; after this it is refused and that build treats the user as having no profile.
  Apply only when Play Console shows no active installs on those codes. Rollback
  (`…_profile_columns_rollback.sql`) makes everything readable again, safe at any time.
- **Not in it (TODO, Profile tab task):** level / XP / spots / rarest find stay public; locking them needs the app to read
  other users through `get_public_profile()` first, then its own column-privilege migration.
- **Verify** (from `APPLY_profile_columns.md`): expect `false, false, true, true`:
  ```sql
  select has_column_privilege('authenticated', 'public.profiles', 'last_login_at', 'select') as last_login_false,
         has_column_privilege('anon', 'public.profiles', 'coins', 'select')                 as coins_false,
         has_column_privilege('anon', 'public.profiles', 'username', 'select')              as username_true,
         has_function_privilege('authenticated', 'public.get_my_profile()', 'execute')      as own_row_true;
  ```
  If Update 1's `ranks` / `profile_settings` are already applied, also expect `true`:
  `select has_column_privilege('anon', 'public.profiles', 'rank', 'select') and has_column_privilege('anon', 'public.profiles', 'profile_visibility', 'select');`
  Then open the app: own profile, the Rank board and another user's profile load.
