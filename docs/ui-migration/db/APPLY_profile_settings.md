# Apply guide: profile visibility, onboarding answers, settings RPCs (Update 1, step 2 a)

**When to apply (owner, 2026-12-06):** whenever you approve it. Only `scan_tiers` waits for the Update 1 app release (see `APPLY_scan_tiers.md`).

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-06_profile_settings.sql` | profiles `profile_visibility` (public / friends / private) and `hide_collection_value`; private table `profile_private` (`interests`, `spotting_frequency`, `onboarding_completed_at`, own-row read); `complete_onboarding()`, `save_profile_settings()`, `get_public_profile()`; a RESTRICTIVE garage policy hiding a private / friends-only collection | `2026-12-06_ranks.sql`, `2026-11-27_moderation.sql` (live) |
| `migrations/2026-12-06_profile_settings_rollback.sql` | undo (onboarding answers deleted; everyone back to public) | — |

Tested offline: `node scripts/ui-migration/test-update1-foundations-sql.mjs` (section "Profile settings").

## Owner decisions applied, and one change
- **Visibility is a new column, not `default_privacy_level`.** `default_privacy_level` is the per-card photo /
  location privacy (`public_blurred`, `friends_only`, `approximate_only`, `no_hunt_private`); the app sets it to
  `no_hunt_private` whenever hunts are off. Reusing it would make those users private overnight.
- Private answers are in `profile_private`, not on `profiles`: every `profiles` column is public today
  (`2026-11-22_profile_columns.sql` is not applied, checked live).
- Private / friends-only: strangers do not see the cards, except a card inside a post they can see (feed posts keep
  their car). Username, avatar and rank stay visible. `get_public_profile()` leaves out level, XP, spots, rarest find.
- **TODO (Profile tab task, owner 2026-12-06):** `profiles.level / xp / total_spots / rarest_find` stay readable through
  a direct `select` on `profiles`, so a private profile's stats are still visible to a client that asks for them.
  Step 1: the app reads other users through `get_public_profile()`. Step 2: a column-privilege migration locks those
  four columns. Not done now.
- `hide_collection_value` on a public profile is honoured by the app (the value is computed in the app).

## Steps (owner)
1. SQL editor → paste the whole file → Run.
2. Read-only check:
   ```sql
   select profile_visibility, count(*) from public.profiles group by 1; -- all 'public'
   select has_table_privilege('anon', 'public.profile_private', 'select') as anon_false;
   ```
