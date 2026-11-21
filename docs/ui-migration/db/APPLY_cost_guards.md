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
- Private per-user values leave the public profile: today's scan count goes to `apex_scan_usage` (nobody can read it
  through the API) and Apex Pro will live in `apex_entitlements` (each user reads only their own row; the webhook
  writes it; badges ask `apex_pro_active()`, which says only "Pro now").
- A profile photo must be empty or a file in our `social-media` bucket under the user's own folder, for every writer
  except the service role. New sign-ups therefore start without a photo (no Google picture, no Unsplash default);
  existing photos stay until the user changes them (optional clean-up below). This also applies to edits you make in
  the SQL editor (use the service role, or pause the trigger, as the clean-up file does).
- Posts, comments, messages, follows, friend requests, reports, cards and uploads get daily / hourly limits (numbers
  in the migration header). Normal use is far below them. Uploads are limited by count, by declared type and by size
  (2 MB a photo, 50 MB a video, 200 MB a day per user), counted by a trigger on Storage's own write.
- Not yet: the per-user daily cap and the global budget for signed-in users. They need protected-change window 2
  (`proposals/PROTECTED_WINDOW_2.md`) after this file is applied.

## Before
1. Check that `SUPABASE_SERVICE_ROLE_KEY` is set in Vercel for Production (Settings → Environment Variables; look at
   the name only). The new functions can only be called with it. **Done 2026-11-21 (owner), redeployed.** If it is missing, everything keeps working as today
   (the analyze limits stay per instance), and nothing tells you, so check it. (The missions endpoint no longer needs
   it: since review fix 9 it claims through `claim_mission_reward` with the user's own session.)

## Apply
1. Supabase → SQL Editor → New query. Paste the whole of `2026-11-21_cost_guards.sql`. Run.
2. Expected: "Success. No rows returned". It is one transaction: on any error nothing is changed.
3. Optional, after `2026-11-21_security_fixes.sql` is applied too (its photo cleaner is used): first run the read-only
   count in the header of `2026-11-21_cost_guards_legacy_avatars.sql`, then the file. It cleans photos stored inside
   profiles (metadata removed) and removes links to other servers (initials show). Not reversible.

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
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'apex_no_self_delete') as c10_no_self_delete_1,
  (to_regclass('public.apex_scan_usage') is not null and to_regclass('public.apex_entitlements') is not null) as c11_private_tables_true,
  has_table_privilege('authenticated', 'public.apex_scan_usage', 'SELECT') as c12_user_reads_scan_counts_false,
  has_table_privilege('authenticated', 'public.apex_entitlements', 'INSERT') as c13_user_writes_pro_false,
  public.apex_avatar_allowed('https://example.com/x.jpg', gen_random_uuid()) as c14_outside_photo_allowed_false,
  (select value from public.apex_settings where key = 'client_ip_source') as c15_ip_source;
```
Expected: `13, 8, 1, 1, 1, false, false, false, 1, 1, true, false, false, false, none` (c15 shows your choice once
you have done "Client IP" below).

## Client IP (review fix 11; do once, after applying)
Per-IP limits (comments, posts, messages, …, and the network list in `APPLY_read_limits.md`) use one request header,
and only after you confirm which one a client cannot fake. Until then they are skipped (per-user limits still apply).
The scan quota does not depend on this (it uses the IP Vercel gives `/api/analyze`).
1. From your own computer, in PowerShell (the anon key is public: it is in the app):
   ```powershell
   $k = '<anon key>'; $u = 'https://nxrtnexhyieiszgglhbn.supabase.co/rest/v1/rpc/apex_ip_selftest'
   Invoke-RestMethod -Method Post -Uri $u -Headers @{ apikey = $k } -ContentType 'application/json' -Body '{}'
   Invoke-RestMethod -Method Post -Uri $u -Headers @{ apikey = $k; 'X-Forwarded-For' = '1.2.3.4' } -ContentType 'application/json' -Body '{}'
   ```
2. Compare with your real IP (any "what is my IP" page). The right header shows your real IP in **both** answers;
   a header that shows `1.2.3.4` in the second answer can be faked by anyone and must not be used. Usually that is
   `cf-connecting-ip` (Supabase's API logs record it at its edge) or `xff-last`; `xff-first` is the one the review
   found spoofable.
3. Set it (SQL editor): `update public.apex_settings set value = '<cf-connecting-ip | x-real-ip | xff-last>',
   updated_at = now() where key = 'client_ip_source';` — run the self-test again: `used_now` shows your IP.
Paste me the two answers if you are unsure; they contain only your own IP. If c9 is 0 and the run showed "must be owner of table objects",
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
