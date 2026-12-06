# Production apply plan: B-5, L6 profile_columns, Update 1 (written 2026-12-06; the owner applies, Claude never does)

## Live state (read-only checks, 2026-12-06)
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

## Order
| # | What | When | Depends on |
|---|---|---|---|
| 1 | **B-5** `2026-11-21_record_car_scan_columns.sql` | when most active installs are on **versionCode ≥ 24 (1.0.16)** (window 1: scan-time call without position + no second XP award, "2b"). See "Which builds have windows 1 and 3" | nothing in Update 1 |
| 1b | **`record_car_scan` uuid fix** `2026-12-06_record_car_scan_uuid_fix.sql` (protected window, owner 2026-12-06) | right after B-5 (now) | B-5. Guide: `APPLY_record_car_scan_uuid_fix.md` |
| 2 | Update 1: `entitlement_status` → `ranks` → `rank_points` → `profile_settings` → `block_gaps` → `feed_preferences` | whenever you approve | each file's APPLY guide |
| 3 | **L6 step 2** `2026-11-22_profile_columns.sql` | when **no active installs are below versionCode 24 (1.0.16)**, apart from 8 and 12 (Play Console → Statistics → app versions) | `get_my_profile` (live). Order vs #2 does not matter any more (see below) |
| 4 | Update 1: `scan_tiers` | **with the Update 1 app release**, and only after the `/api/analyze` build that knows `USER_MONTHLY_LIMIT_EXCEEDED` is deployed on Vercel | `entitlement_status` |

B-5 and Update 1 do not touch the same objects: B-5 adds garage columns + a trigger; `record_car_scan` then writes
`'xp'` ledger rows, which the widened currency constraint (`rank_points`) still allows; its rows pass the
private-collection and block policies (they only filter reads).

**L6 before or after Update 1:** `profile_columns` replaces the table-wide SELECT with a per-column list taken at apply
time. Columns added later would be unreadable, so `ranks.sql` and `profile_settings.sql` now grant SELECT on their new
public columns explicitly. Tested both orders (`test-update1-foundations-sql.mjs`, section "Order"; without the grants
the app gets `permission denied for table profiles`).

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

## L6 profile_columns: what it does, risk, verify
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
