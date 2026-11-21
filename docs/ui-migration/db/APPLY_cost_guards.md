# Apply guide: cost guards and rate limits (A3; DECISIONS D24)

Files: `migrations/2026-11-21_cost_guards.sql`, undo `migrations/2026-11-21_cost_guards_rollback.sql`.
Tested offline in PGlite: `node scripts/ui-migration/test-cost-guards-sql.mjs` (all cases pass; the count grows with
each review fix, DECISIONS D26). Not run on the live project by Claude (you apply it). **Use the version from the
latest commit:** the review fixes changed this file before it was ever applied.

## What changes the moment it commits
- `/api/analyze`'s existing limits become real across all server instances (they used a function that did not
  exist): per signed-in user and per guest IP 30 scans a minute, 120 an hour, 300 a day; guests 5,000 a day in total;
  a repeated idempotency key is refused for an hour. Nothing to deploy for this.
- App writes to `profiles` can no longer change xp, level, coins, total spots, rarest find, the scan counter, the
  coordinates, location sharing (still changed through its RPC) or Pro status. Names, avatar, city, country and the
  hunt / privacy fields still save. Old app versions keep working (no error; a forbidden value just does not stick).
  The app can no longer delete its own profile row (account deletion still works through its function / endpoint).
- Posts, comments, messages, follows, friend requests, reports, cards and uploads get daily / hourly limits (numbers
  in the migration header). Normal use is far below them. Uploads are limited by count, by declared type and by size
  (2 MB a photo, 50 MB a video, 200 MB a day per user), counted by a trigger on Storage's own write.
- Not yet: the per-user daily cap and the global budget for signed-in users. They need protected-change window 2
  (`proposals/PROTECTED_WINDOW_2.md`) after this file is applied.

## Before
1. Check that `SUPABASE_SERVICE_ROLE_KEY` is set in Vercel for Production (Settings → Environment Variables; look at
   the name only). The new functions can only be called with it. If it is missing, everything keeps working as today
   (the analyze limits stay per instance), but the missions endpoint would also lose its XP write (it falls back to
   the user's own key, which the profile guard now limits). So: set it first if it is missing.

## Apply
1. Supabase → SQL Editor → New query. Paste the whole of `2026-11-21_cost_guards.sql`. Run.
2. Expected: "Success. No rows returned". It is one transaction: on any error nothing is changed.

## Check (read-only; paste the one row back)
```sql
select
  (select count(*) from pg_proc where proname in ('check_and_consume_rate_limit','consume_scan_quota','apex_rate_hit',
     'apex_profile_guard','apex_write_rate_guard','apex_upload_allowed','apex_orphan_media_report','apex_write_limits','apex_client_ip',
     'apex_upload_limits','apex_rate_add','apex_rate_peek','apex_storage_upload_guard')) as c1_functions_13,
  (select count(*) from pg_trigger where tgname in ('aa_apex_write_rate', 'aa_apex_write_rate_photo')) as c2_write_triggers_8,
  (select count(*) from pg_trigger where tgname = 'aa_apex_profile_guard') as c3_profile_guard_1,
  (select count(*) from pg_policies where schemaname = 'storage' and policyname = 'apex_upload_limits') as c4_upload_policy_1,
  (select count(*) from cron.job where jobname = 'apex_rate_counters_prune') as c5_prune_job_1,
  has_function_privilege('anon', 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)', 'EXECUTE') as c6_anon_can_call_quota_false,
  has_function_privilege('authenticated', 'public.check_and_consume_rate_limit(text,integer,integer)', 'EXECUTE') as c7_user_can_call_limit_false,
  has_table_privilege('authenticated', 'public.apex_rate_counters', 'SELECT') as c8_user_reads_counters_false,
  (select count(*) from pg_trigger where tgname = 'aa_apex_upload_guard') as c9_upload_trigger_1,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'apex_no_self_delete') as c10_no_self_delete_1;
```
Expected: `13, 8, 1, 1, 1, false, false, false, 1, 1`. If c9 is 0 and the run showed "must be owner of table objects",
Supabase no longer lets `postgres` add triggers to `storage.objects` (it could on 2026-11-21): tell me, the upload
limits then fall back to the policy alone (early check, not atomic).

A day later (optional, read-only): are the analyze limits counting?
```sql
select split_part(bucket, ':', 2) as kind, count(*) as windows, sum(hits) as hits
  from public.apex_rate_counters where window_start > now() - interval '1 day' group by 1 order by 1;
```

Report of files nobody points to (read-only, deletes nothing; OQ-19 a):
```sql
select * from public.apex_orphan_media_report();
```

## Change a limit later
Edit the numbers in `apex_write_limits` in the migration file and run only that `create or replace function` block.
Upload limits: the numbers in `apex_upload_limits` (run only that block). Scan caps: Vercel env values (window 2).

## Undo
Run `2026-11-21_cost_guards_rollback.sql`. If window 2 is deployed, deploy an analyze without it first, or every
signed-in scan answers "Scanner is busy" (it fails closed).
