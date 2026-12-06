# Apply guide: feed filter preferences (Update 1, step 2 f)

**When to apply (owner, 2026-12-06):** whenever you approve it. Only `scan_tiers` waits for the Update 1 app release (see `APPLY_scan_tiers.md`).

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-06_feed_preferences.sql` | `feed_preferences` (one row per user: `scope`, `time_window`, `sort`, `verified_only`, `crown_takes_only`, `updated_at`), owner-only RLS for select / insert / update / delete, no anon access, `updated_at` trigger | nothing new |
| `migrations/2026-12-06_feed_preferences_rollback.sql` | undo (saved filters deleted) | — |

`scope` / `time_window` / `sort` are checked only as short lowercase tokens until the feed filter UI fixes the value
lists (defaults `everyone` / `7d` / `latest`). **TODO (feed filters phase):** replace with the final lists.

Tested offline: `node scripts/ui-migration/test-update1-foundations-sql.mjs` (section "Feed preferences").

## Steps (owner)
1. SQL editor → paste the whole file → Run.
2. Check: `select has_table_privilege('anon', 'public.feed_preferences', 'select') as anon_false;`
