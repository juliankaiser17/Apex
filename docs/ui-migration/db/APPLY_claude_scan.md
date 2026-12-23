# Apply guide: Haiku scanner (2026-12-22). The owner applies; Claude never does.

`migrations/2026-12-22_claude_scan.sql` adds the spending record, the saved specs, Haiku's answers for cars outside the
catalogue (photo hash only; no user, photo or location; kept 180 days) and one branch in `record_car_scan`, a protected
function. Approve that first: `proposals/PROTECTED_WINDOW_11.md`, edit 4.
Undo: `migrations/2026-12-22_claude_scan_rollback.sql` (deletes the saved specs; cards keep their rarity and XP).

Needs `2026-12-21_carnet_outside.sql` (applied 2026-12-22). Tested offline: `node scripts/ui-migration/test-claude-sql.mjs`.

1. Supabase, SQL Editor: paste the whole file, Run, expect "Success". "… stopped, nothing changed" means exactly that:
   send Claude the message.
2. Check (all three `true`):
```sql
select to_regclass('public.outside_specs') is not null as specs_table,
       not has_table_privilege('anon', 'public.claude_usage', 'SELECT') as private,
       strpos((select prosrc from pg_proc where proname = 'record_car_scan'), 'v_claude_rarity') > 0 as rarity_branch;
```

## Useful later
```sql
-- money spent per day, in dollars
select day, micro_usd / 1e6 as usd, scans, specs from claude_usage order by day desc;
-- newest estimated specs
select make, model, version, horsepower, torque_nm, created_at from outside_specs order by created_at desc limit 50;
-- correct one by hand (everyone gets it at the next scan or app start)
update outside_specs set horsepower = 375, source = 'owner' where make = 'Lamborghini' and model = 'Countach' and year_from = 1974;
```
