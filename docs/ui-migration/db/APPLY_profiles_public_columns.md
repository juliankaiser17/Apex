# Apply guide: profiles privacy fix (2026-12-08). The owner applies; Claude never does.

> **Status 2026-12-10 (read-only catalog check):** step 1 is **applied** (12 allow-listed columns, no table-level
> SELECT, `get_my_profile()` with `search_path=""`). Step 2 is **not** applied; the 137 stored coordinates are all
> `0, 0` (the column default), so it is safe at any time (`APPLY_PLAN_production_2026-12.md`, "Coordinate clean-up").

**Problem (live):** `anon` and `authenticated` hold table-level SELECT on `public.profiles` with a `true` row policy.
Anyone with the app's public key can read every column of every profile: `latitude` / `longitude` (130 rows set),
`last_login_at`, `coins`, `daily_scans_count`, `daily_scans_reset_at`, `last_scan_at`, `location_sharing`, ...

| # | File | What | Reversible |
|---|---|---|---|
| 1 | `migrations/2026-12-08_profiles_public_columns.sql` | anon / authenticated may read only `id, username, display_name, avatar_url, level, xp, total_spots, rarest_find, streak_days, city, country, created_at` (+ Update 1's public rank / visibility columns if already applied). Own full row through `get_my_profile()` (live since 2026-11-22; re-created with `search_path = ''`). Self-checks before commit. | yes: `…_rollback.sql` |
| 2 | `migrations/2026-12-08_profiles_clear_coordinates.sql` | clears `profiles.latitude / longitude` (run its read-only STEP A first and paste the result) | **no** |

This **supersedes** `2026-11-22_profile_columns.sql` (deny-list). Do not apply that file after this one: it would
re-open every column not on its deny-list (`location_sharing`, `allow_hunts`, …).

No new `my_profile()` function: `get_my_profile()` is the same thing (security definer, own row via `auth.uid()`,
execute for `authenticated` only) and every build from versionCode 24 already calls it. A second function would only
add surface.

## Before step 1 (read-only)
1. **Play Console → Statistics → app versions.** Builds without `get_my_profile()` (versionCode 7 and below, 11, 13,
   14, 15, 22; 9, 10, 23 unknown) read their own coins / last scan with a plain select. After step 1 that read is
   refused and the old build treats the user as having no profile (it then upserts `id, username, display_name`,
   which the profile guard allows; stats are not touched). Decide whether that is acceptable for the share still on
   those codes. The live 1.0.24 (code 32) is fine: see "Live build after step 1".
2. No view reads a private column with the user's key (expect no rows, or only views you know):
   ```sql
   select dependent.relname as view_name
     from pg_depend d
     join pg_rewrite r on r.oid = d.objid
     join pg_class dependent on dependent.oid = r.ev_class
     join pg_class source on source.oid = d.refobjid
    where source.relname = 'profiles' and dependent.relname <> 'profiles'
    group by 1;
   ```

## Verify after step 1 (read-only; expect `false, false, false, true, true, false`)
```sql
select has_column_privilege('anon', 'public.profiles', 'latitude', 'select')                 as lat_false,
       has_column_privilege('authenticated', 'public.profiles', 'last_login_at', 'select')   as login_false,
       has_column_privilege('anon', 'public.profiles', 'coins', 'select')                    as coins_false,
       has_column_privilege('anon', 'public.profiles', 'username', 'select')                 as username_true,
       has_function_privilege('authenticated', 'public.get_my_profile()', 'execute')         as own_row_true,
       has_function_privilege('anon', 'public.get_my_profile()', 'execute')                  as anon_own_row_false;
```
Then in the app: own profile loads (coins, streak), another user's profile, the Rank board (global / city / country),
spotter search, feed and comments show names and photos; Settings → Location sharing shows your saved choice.

## Live build after step 1 (1.0.24 = `51a28a6`)
Every read except one already uses public columns or `get_my_profile()`. The exception: Settings → Location sharing
reads its own `location_sharing` with a plain select (`src/features/privacy/locationSharing.ts:126`). After step 1 that
read is refused and the app keeps the phone's saved copy (its existing offline path). The server still enforces the
saved setting (`apex_garage_location_guard` / `apex_post_location_guard` are security definer). Only the screen can
show the phone's copy instead of the server's on a fresh install. Branch `fix/profiles-column-privacy` fixes it
(reads through `get_my_profile()`).

## Rollback
`migrations/2026-12-08_profiles_public_columns_rollback.sql`: every column readable again (re-exposes the data; use
only if a screen breaks). Step 2 has no rollback.

## Tested (offline, PGlite; no network)
`node scripts/ui-migration/test-profiles-public-columns-sql.mjs` (70): every app read shape (file by file), own row,
writes through the live profile guard and level trigger, `set_location_sharing`, Update 1 applied before or after,
idempotence, rollback, abort on a missing column, and both coordinate clean-up variants (nullable / NOT NULL).
