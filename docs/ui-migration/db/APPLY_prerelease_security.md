# Apply guide: pre-release security fixes (2026-12-13). The owner applies; Claude never does.

From the security audit of 2026-12-13 (owner: "write them"). Three independent migrations; each runs in one
transaction, checks what it replaces first (md5 of the live function, so a hand edit is never overwritten) and stops
with "nothing changed" if anything is unexpected. Each can be applied twice.

| # | File | What | Reversible |
|---|---|---|---|
| 1 | `migrations/2026-12-13_location_grid.sql` | Others see the centre of a fixed ~1.5 km grid cell instead of a random point 0.8–2.5 km away. The 12 stored public points are recomputed and the shown cards move. | yes: `…_rollback.sql` puts back the ring function exactly; points already moved stay (re-randomising would show a second point). |
| 2 | `migrations/2026-12-13_garage_insert_guard.sql` | A card the app inserts itself (only when `record_car_scan` failed or was skipped) is saved as common, 0 XP, dated within the last day. The reward lock also keeps `scanned_at`. | yes: `…_rollback.sql` drops the guard and puts back the reward lock exactly. Cards already saved stay. |
| 3 | `migrations/2026-12-13_function_grants.sql` | Signed-out callers lose 4 functions that need sign-in anyway; 4 trigger / test functions are no longer callable through the API; fixed `search_path` on 4 small functions. | yes: `…_rollback.sql` puts back the exact live grants. |

Tested offline: `node scripts/ui-migration/test-prerelease-security-sql.mjs` (PGlite, 65 checks, includes "the file
this replaces is the live version" by md5, every rollback, and re-applying after a rollback).

## Order and timing
- **2 and 3:** any time; no app change needed, users see no difference (except a fallback card now shows as Common).
- **1:** the app's text says "0.8–2.5 km". Apply 1 together with the new copy (below), in the build that ships it,
  or accept that the old text is wrong (too generous: the real point is now ≤ ~1.06 km from the spot, but every spot in
  the cell shows the same point) until that build is out.

## Before (read-only)
```sql
-- 1: what will move
select count(*) filter (where public_lat is not null) as points,
       count(*) filter (where mode = 'approx' and published_at is not null) as shown
  from public.spot_locations;
-- 2: cards without a receipt in the last 7 days (the fallback path; 2 on 2026-12-13)
select count(*) from public.garage g
 where g.scanned_at >= now() - interval '7 days'
   and not exists (select 1 from public.scan_receipts r where r.card_id = g.id);
-- 3: who can call what now
select p.oid::regprocedure, has_function_privilege('anon', p.oid, 'EXECUTE') as anon
  from pg_proc p where p.pronamespace = 'public'::regnamespace
   and p.proname in ('delete_user_account','claim_mission_reward','get_or_create_direct_conversation',
                     'apex_is_friend_of_me','apex_ip_selftest','handle_new_user','update_post_comments_count','rls_auto_enable');
```

## Steps
SQL editor (project Apex), one file at a time: paste, Run, expect "Success. No rows returned".

## After (read-only)
```sql
-- 1: every shown card is at its cell centre; none at a ring point
select count(*) as off_grid
  from public.garage g join public.spot_locations s on s.card_id = g.id
 cross join lateral public.apex_grid_point(s.lat, s.lng) c
 where s.mode = 'approx' and s.published_at is not null
   and (g.latitude <> c.lat or g.longitude <> c.lng);                         -- expect 0
-- 2: the guard is there
select tgname from pg_trigger where tgrelid = 'public.garage'::regclass and tgname = 'aa_apex_garage_insert_guard';
-- 3: anon lost them, the app still works signed out
select has_function_privilege('anon', 'public.delete_user_account()', 'EXECUTE') as anon_delete,   -- false
       has_function_privilege('anon', 'public.get_app_config()', 'EXECUTE') as anon_config;         -- true
```
Then: get_advisors (security) should no longer list the 4 `function_search_path_mutable` warnings for apex_avatar_allowed,
apex_distance_m, apex_upload_limits, apex_write_limits, nor anon access to the 8 functions above.

Device check after 2: scan a car normally → the card keeps its rarity (record_car_scan path). Sign-up and comments
still work after 3 (the trigger functions still fire; tested offline).

## Copy that must change with 1 (needs a new build; not done yet)
- `src/features/privacy/locationSharing.ts`:
  - `approx`: "Approx. · ~1.5 km area, after 5 min"
  - `approxDetail`: "~1.5 km area, after 5 min"
  - `approxDesc`: "Others see the centre of the ~1.5 km area you were in, 5 minutes after it is saved."
- `public/privacy.html` (and the copy on apexcars.app): "…see a spot either approximately — at the centre of the
  roughly 1.5 km square area you were in (every spot in that area shows the same point), and no earlier than 5 minutes
  after the scan — or not at all (Hidden)…"
- Code comments that say 0.8–2.5 km (MapScreen, PostComposer, friendSpots, ownSpots) and the e2e text check.

## Known limits (not fixed here; Update 2 proposals C1–C3)
- Grid edges: spots on both sides of a cell edge show two neighbouring centres, which tells an observer the place is
  near that edge. Still a ~1.5 km strip, never a point. A minimum number of distinct spotters per cell (C3) and a
  per-spot "Show on map?" (C1) close this.
- The 5-minute delay is unchanged: a burst of posts still shows which cell someone was in 5 minutes ago.
- Missions still read horsepower / body style the app wrote (claim_mission_reward); small daily coin / XP amounts.
- The scan path's helper functions keep their advisor warnings until a protected-change window.
