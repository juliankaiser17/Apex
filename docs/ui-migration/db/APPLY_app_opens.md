# Apply guide: app opens, daily active users and weekly retention (owner 2027-01-01)

**Not applied. The owner applies it.** Not a protected change. Apply it before the build that carries
`src/features/funnel/appOpens.ts`; until then that build's calls are refused quietly and nothing breaks.

| File | What it does |
|---|---|
| `migrations/2027-01-01_app_opens.sql` | `app_opens` + `log_app_open(platform, app_build, resumed)`, the views `app_daily_active` and `app_weekly_retention`, and `apex_app_opens_purge()` (daily via pg_cron, keeps 400 days). |
| `migrations/2027-01-01_app_opens_rollback.sql` | removes all of it (rows included) and the cron job. |

## What is recorded
One row when a **signed-in** user starts the app or brings it back to the foreground, at most one per user every
30 minutes. The user id comes from the session on the server (`auth.uid()`). Only the platform (android / ios /
web), the app build and whether it was a resume. **No** device id, IP or location. RLS on, no client can read it.

## Steps (owner)
1. Supabase → SQL Editor → paste the whole of `2027-01-01_app_opens.sql` → **Run**. Expect "Success".
2. Build and release the app from this branch (web bundle, `npx cap sync android`, AAB, Play release).
3. After the release, check: `select * from public.app_daily_active limit 7;` and
   `select * from public.app_weekly_retention where cohort_week >= current_date - 35;`

Weekly retention reads: of the accounts made in `cohort_week` (Monday to Sunday, IST), `active_pct` opened the app in
week `week_n` after it (0 = the sign-up week). Users on older builds don't report, so the first weeks undercount.

## Tested
Offline on PostgreSQL 16 (stub `auth.uid()` and `profiles`): first open logged, second within 30 minutes refused,
guest refused, views return the expected rows, clients can call `log_app_open` but can't read `app_opens`, rollback
removes everything.
