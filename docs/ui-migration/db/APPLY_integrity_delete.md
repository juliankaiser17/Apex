# Apply guide: delete Play Integrity records with the account (2026-12-27). The owner applies; Claude never does.

| File | What | Reversible |
|---|---|---|
| `migrations/2026-12-27_integrity_delete_with_account.sql` | When an account is deleted, its `integrity_events` rows go too. Also removes rows left by accounts already deleted. | Yes: `…_rollback.sql` (deleted rows do not come back). |

No app update or website deploy is needed. Scans, the scanner and guest counts do not change.

## Steps
1. Supabase > the Apex project > SQL Editor > New query.
2. Paste the whole migration file and press Run. Expect "Success. No rows returned".
3. Check (read-only), in a new query:

```sql
select
  (select tgenabled = 'O' from pg_trigger
    where tgrelid = 'public.profiles'::regclass and tgname = 'apex_delete_integrity_events') as trigger_on,
  (select count(*) from public.integrity_events i
    where i.user_id <> '00000000-0000-0000-0000-000000000000'
      and not exists (select 1 from auth.users u where u.id = i.user_id)) as records_without_account;
```

Expect `trigger_on` = true and `records_without_account` = 0.

## Known limit
A scan still running at the moment the account is deleted can add one record afterwards. It is removed by the 90-day
cleanup, which runs whenever a new record is saved.

Tested offline: `node scripts/ui-migration/test-integrity-delete-sql.mjs`.
