# Production apply plan: B-5, L6 profile_columns, Update 1 (written 2026-12-06; the owner applies, Claude never does)

## Live state (read-only checks, 2026-12-06)
- **B-5 is needed: `record_car_scan` fails on every call.** Last 24 h: 81 calls to `/rest/v1/rpc/record_car_scan`, all
  HTTP 400; Postgres logs `column "image_hash" does not exist` (last at 06:49 UTC). Last 48 h: 49 new garage cards,
  0 `scan_receipts` (0 ever), 0 `economy_ledger` rows with reason `car_scan` (0 ever). Cards exist only because the app
  falls back to a direct garage upsert, so no server XP, no receipt, no server duplicate check.
- B-5's own precondition block would pass: no missing columns or functions, no blocking NOT NULL garage column,
  `garage.scanned_at` has a default, `spot_locations` exists.
- L6: step 1 `get_my_profile()` is live; step 2 `profile_columns` is not (anon / authenticated still have table-level
  SELECT on `profiles`). No view depends on `profiles`.

## Order
| # | What | When | Depends on |
|---|---|---|---|
| 1 | **B-5** `2026-11-21_record_car_scan_columns.sql` | as soon as the build with protected window 1 (scan-time call without position + no second XP award, "2b") is what users have | nothing in Update 1 |
| 2 | Update 1: `entitlement_status` → `ranks` → `rank_points` → `profile_settings` → `block_gaps` → `feed_preferences` | whenever you approve | each file's APPLY guide |
| 3 | **L6 step 2** `2026-11-22_profile_columns.sql` | after the window 3 build is released **and** older builds are gone (Play Console → Statistics → app versions) | `get_my_profile` (live). Order vs #2 does not matter any more (see below) |
| 4 | Update 1: `scan_tiers` | **with the Update 1 app release**, and only after the `/api/analyze` build that knows `USER_MONTHLY_LIMIT_EXCEEDED` is deployed on Vercel | `entitlement_status` |

B-5 and Update 1 do not touch the same objects: B-5 adds garage columns + a trigger; `record_car_scan` then writes
`'xp'` ledger rows, which the widened currency constraint (`rank_points`) still allows; its rows pass the
private-collection and block policies (they only filter reads).

**L6 before or after Update 1:** `profile_columns` replaces the table-wide SELECT with a per-column list taken at apply
time. Columns added later would be unreadable, so `ranks.sql` and `profile_settings.sql` now grant SELECT on their new
public columns explicitly. Tested both orders (`test-update1-foundations-sql.mjs`, section "Order"; without the grants
the app gets `permission denied for table profiles`).

## B-5: what it does, risk, verify
- **Does:** adds nullable `garage.image_hash`, `xp_awarded`, `caption`, a duplicate-check index and the
  `apex_garage_xp_compat` trigger (`xp_earned` from `xp_awarded`). `record_car_scan` itself is not edited.
- **Effect:** from the first scan after it, the server mints the card, adds XP to `profiles`, writes a scan receipt and
  an `'xp'` ledger row, and refuses a repeat photo within 24 h (0 XP).
- **Risk:**
  - phones on a build from before window 1 award the scan XP twice on the phone; the server counts it once, so those
    users see their XP drop back after a restart. Privacy is not affected (the server keeps scan-time positions
    owner-only). Lower it by applying after the window 1 build is the one in use.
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
- **Risk:** an app build older than window 3 reads its own coins / last scan with a plain select; after this it is
  refused and that build treats the user as having no profile. Apply only when those builds are gone. Rollback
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
