# Apply guide: Looks, animated profile banners and avatar decorations (2026-12-18). The owner applies; Claude never does.

DECISIONS D62. Test (offline, PGlite): `node scripts/ui-migration/test-looks-sql.mjs` (55 checks).

**What it does:**
- `cosmetic_items`: the 36 looks (17 free, 19 Pro) and the goal that unlocks each free one. No API access.
- `user_cosmetics`: which free looks each user has earned. No API access.
- `profiles.equipped_banner`, `profiles.equipped_avatar_fx`, `profiles.cover_card_id`. **No column grant**: nobody reads
  them with a plain select. Other people's looks come through `profile_looks()`, your own through `claim_looks()` /
  `get_my_profile()`. `apex_profile_guard` already stops the app writing them directly.
- `claim_looks()`, `equip_look(slot, item)`, `set_profile_cover(card)`, `profile_looks(user_ids)`: see the file header.

**Free goals** (checked on the server from the user's own data):

| Goal | Looks |
|---|---|
| Free for everyone | Lap, Lane lines |
| Cards spotted | Tread 10, Chequered flag 25, Viewfinder 50, Speed lines 100 |
| Best rarity found | Orbit (Epic), Pinstripe and Gold pinstripe (Legendary), Apex and Apex line (Mythic) |
| Rank reached | Chequered (Spotter), Start lights (Hunter), Rev Needle (Tracker), Circuit (Ace) |
| Other | Sonar (5 accepted friends), Contours (cars in 3 cities) |

The Pro looks come with Apex Pro while it is active. When Pro ends, a Pro look reads as none for everyone; it comes back
if they renew.

| # | File | What | Reversible |
|---|---|---|---|
| 1 | `migrations/2026-12-18_looks.sql` | the tables, columns and functions above, a self-check before commit | yes: `…_rollback.sql` (drops all of it, **including who earned and equipped what**) |

**When:** any time after `cost_guards`, `moderation`, and Update 1's `ranks` and `profile_settings` (live since
2026-12-10). Rank goals only unlock as ranks move, so apply `2026-12-12_rank_points_sync.sql` (row 4c) first or together.
The app shows nothing about Looks until the build has `VITE_LOOKS=true` (see "Turn it on").

**It stops, and nothing changes,** if `apex_pro_active(uuid[])`, `apex_blocked_with_me(uuid)`,
`apex_can_see_collection(uuid)`, `profiles.rank` or the `aa_apex_profile_guard` trigger is missing, or a different
`cosmetic_items` table already exists. A second run changes nothing.

## Apply
Paste `migrations/2026-12-18_looks.sql` into the SQL editor and run it. It ends with `commit` only if its own checks pass.

## Verify (read-only; expect `36`, `false`, `false`, `true`)
```sql
select count(*) from public.cosmetic_items;
select has_table_privilege('authenticated', 'public.user_cosmetics', 'select');
select has_column_privilege('anon', 'public.profiles', 'cover_card_id', 'select');
select has_function_privilege('authenticated', 'public.claim_looks()', 'execute');
```

## Turn it on
Build the app with `VITE_LOOKS=true` (with `.env.production` or the release build's env). Without it the picker, the
banners and the decorations stay hidden, even with the migration applied. To check on a dev build first:
`localStorage.setItem('apex.looks', '1')` and reload.

## Rollback
Build without `VITE_LOOKS` first (or leave it off), then run `migrations/2026-12-18_looks_rollback.sql`. A build with
Looks on and no migration shows plain profiles: every Looks call fails quietly.
