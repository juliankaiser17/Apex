# Applying the scan RPC fix (B-5; protected-change window 1)

> **Applied live 2026-12-06 08:41 UTC.** B-5 alone is not enough on Supabase: `record_car_scan` also needs
> `2026-12-06_record_car_scan_uuid_fix.sql` (`uuid_generate_v4()` is not on its search path). See
> `APPLY_record_car_scan_uuid_fix.md`.

Files: `migrations/2026-11-21_record_car_scan_columns.sql` (apply) and `…_rollback.sql` (undo). Nothing in the app
applies them. **When** to apply is your decision in `proposals/PROTECTED_WINDOW_1.md` section 3 (recommended: after
the app release that carries the window's step 2 and the 2b XP fix).

**What it changes:** three new nullable columns on `garage` (`image_hash`, `xp_awarded`, `caption`), an index for the
RPC's 24-hour duplicate check, and a trigger that fills `xp_earned` from `xp_awarded` when it is empty. The RPC
`record_car_scan` itself is not edited. From then on every scan is recorded by the server: profile XP, a scan
receipt, a ledger entry, the duplicate check. The location rules (live since 2026-11-20) apply to its rows too.

**Tested offline** (`node scripts/ui-migration/test-location-sql.mjs`, section 9; on your live 22-column garage shape):
it stops with "nothing changed" when something is missing; after it the RPC works, its row has no public position,
XP is counted once, a repeated photo within 24 hours is a duplicate, an old app version's scan-time position stays
owner-only, the location self-test passes; the rollback restores today's behaviour.

## Steps
1. SQL Editor → paste the whole of `2026-11-21_record_car_scan_columns.sql` → **Run**. "Success. No rows returned".
   - `record_car_scan_columns migration stopped, nothing changed. Missing or blocking: …` → send me the message.
2. Paste the check below (one row).
3. Paste `checks/2026-11-20_location_sharing_selftest.sql`. Expected: `APEX SELF-TEST PASSED: 11 checks (…). scan
   RPC works, its card has no coordinates. …`
4. Paste the one-row location check from `APPLY_location_sharing.md` again: all `c7_*` still 0.

**Undo:** `2026-11-21_record_car_scan_columns_rollback.sql`. Deletes the values in the three new columns (cards,
`xp_earned` and everything else stay); the RPC fails again as before.

## Check (one row)
Expected: `columns` = `caption:text, image_hash:text, xp_awarded:integer`; `xp_trigger` = `O`; `dup_index` = 1.
```sql
select
  (select string_agg(column_name || ':' || data_type, ', ' order by column_name) from information_schema.columns
    where table_schema = 'public' and table_name = 'garage' and column_name in ('image_hash', 'xp_awarded', 'caption')) as columns,
  (select tgenabled::text from pg_trigger where tgname = 'apex_garage_xp_compat') as xp_trigger,
  (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'garage_user_image_hash_idx') as dup_index;
```
