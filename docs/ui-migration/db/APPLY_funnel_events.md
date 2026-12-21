# Apply guide: funnel logging and app versions (D65, owner 2026-12-20 / 2026-12-21)

**Not applied. The owner applies it.** Not a protected change; it can go in before or with 1.1.3 / 39. Builds before
39 never send anything, so applying early is harmless.

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-21_funnel_events.sql` | `funnel_events` + `log_funnel_event(...)`, `app_versions` + `report_app_version(...)`, the views `funnel_weekly`, `funnel_offering_failures_weekly`, `app_versions_active`, and `apex_funnel_purge()` (daily via pg_cron). | `2026-11-22_apex_pro.sql` (`subscription_events`, live) |
| `migrations/2026-12-21_funnel_events_rollback.sql` | removes all of it (rows included) and the cron job. | — |

## What is recorded
One row per step a **signed-in** user reaches. The user id comes from the session on the server (`auth.uid()`),
never from the app. **No** device id, IP, location, error text or prices. RLS on, no client can read anything.

| step | source | plan | result / reason | sent from |
|---|---|---|---|---|
| `offering_loaded` | where the plans were asked for | — | `trial` / `no_trial` (does the annual plan have a trial for this account) | `loadOffering()` |
| `offering_failed` | " | — | reason: `no_current_offering`, `timeout`, `sdk_error`, `no_packages`, `not_signed_in`, `billing_disabled` | `loadOffering()`; onboarding when it skips the trial and plans screens because the plans did not load |
| `trial_seen` | | — | — | trial screen shown |
| `plans_seen` | | — | — | plans screen / Pro sheet shown |
| `out_of_scans_seen` | `out_of_scans` | — | — | out-of-scans screen shown |
| `try_tapped` | | annual | — | "Try for 0" on the trial screen |
| `purchase_tapped` | | annual / monthly | — | `purchase()`, before the store sheet opens |
| `purchase_result` | | annual / monthly | `success`, `cancelled`, `pending`, `offline`, `failed` | `purchase()`, after the store sheet |

Sources: `onboarding` (first-run onboarding), `plans` (the existing-user trial offer), `out_of_scans` (out-of-scans
screen and the Pro sheet opened from it), `settings` (the Pro sheet from anywhere else).

**At most one row per user, step, result and reason per hour.** That is "one per step per hour" for every step
without a result; for `purchase_result` and `offering_failed` a different result or reason in the same hour is kept
(a success after a cancel is not lost).

**App versions:** one row per user (latest build, version name, platform, last seen), written at app start after
sign-in, at most once a day, sooner only when the build changes. A table rather than a `profiles` column: `profiles`
has column-level grants and guard triggers, and this stays server-only.

## Steps (owner)
1. Supabase → SQL Editor → paste the whole of `2026-12-21_funnel_events.sql` → **Run**. Expect "Success".
   - A notice "pg_cron is not installed" means no daily purge job: run `select public.apex_funnel_purge();` once a
     month (it is installed on your project since the location-sharing migration, so this should not show).
2. Check: `select jobname, schedule from cron.job where jobname = 'apex-funnel-purge';` → `23 3 * * *`.

## Reading it
```sql
select * from funnel_weekly limit 20;                    -- by week; source 'all' also has trials_started (RevenueCat)
select * from funnel_offering_failures_weekly limit 20;  -- why plans did not load
select * from app_versions_active;                       -- users by version, 7 / 28 days. 1.1.3+ ONLY
```
`app_versions_active` counts only builds 39 and later; 1.0.24 and 1.1.0–1.1.2 never report (use Play Console for those).

**Tested offline:** `node scripts/ui-migration/test-funnel-sql.mjs` (PGlite) 74/74: server-set user id, hourly
limit, every rejected value and combination, no client reads or direct writes, app-version daily limit, views with
`subscription_events`, purge and cron job, no pg_cron, account deletion, rollback and re-apply.
