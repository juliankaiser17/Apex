# Apply guide: scan tiers in `consume_scan_quota` (Update 1, step 2 e)

**Protected window (owner, 2026-12-06): `consume_scan_quota` only, limit logic only.** Same name, arguments and grants.
One new refusal code, `USER_MONTHLY_LIMIT_EXCEEDED` (owner, 2026-12-06); `/api/analyze` learns it in protected window 7.
`record_car_scan` is not touched. No device id.

## When to apply (owner, 2026-12-06)
**Not with the other Update 1 files.** Apply `scan_tiers` **with the Update 1 app release**, because it changes live
limits: Free drops to **5 scans a day** (today the Vercel env cap `USER_DAILY_SCAN_CAP`, default 10), Pro to 20 a day + 300 a month.
Also only **after** the `/api/analyze` build from protected window 7 is deployed on Vercel: an older build answers the
new monthly code with 503 "Scanner busy". Everything else in Update 1 can go in whenever you approve it.

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-06_scan_tiers.sql` | `apex_scan_usage.month` / `month_used`; settings `scan_cap_free_daily` 5, `scan_cap_pro_daily` 20, `scan_cap_pro_monthly` 300; `apex_setting_int()`; `consume_scan_quota` with tier limits (Pro via `is_pro()`), returning `remaining` (today), `used_month`, `month_cap`, `remaining_month`, `scope`; `get_my_scan_quota()` for the app (read only) | `2026-12-06_entitlement_status.sql` |
| `migrations/2026-12-06_scan_tiers_rollback.sql` | undo: restores the `cost_guards` version of `consume_scan_quota`, drops the rest (today's counts kept) | — |

Tested offline: `node scripts/ui-migration/test-update1-foundations-sql.mjs` (section "Scan tiers").

## How the caps combine
- Daily cap = **smaller of** the env cap `/api/analyze` passes (`USER_DAILY_SCAN_CAP` default 10, `PRO_DAILY_SCAN_CAP`
  default 30) and the tier setting (5 / 20). The env kill switch (`0`) still stops everyone.
- Pro also: 300 per UTC calendar month. Free scans are counted in the month too, only Pro is limited by it.
- Per-IP, guest per-IP, guest pool and global budget checks are unchanged. A refused scan counts nowhere.
- Change a tier cap without a migration: `update public.apex_settings set value = '6' where key = 'scan_cap_free_daily';`
- **Applied 2026-12-10 (16:12 UTC).** Next: `2026-12-11_scan_caps_single_source.sql` (`APPLY_scan_caps_single_source.md`)
  removes the 5 / 20 / 300 fallbacks from these functions so `apex_settings` is the only source, and `get_app_config()`
  returns the caps to the app.

## Steps (owner)
1. Apply `entitlement_status` first (it can be live for weeks before this). Then SQL editor → paste the whole file → Run.
2. Read-only check:
   ```sql
   select key, value from public.apex_settings where key like 'scan_cap_%' order by key;
   select pg_get_function_identity_arguments('public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)'::regprocedure);
   select has_function_privilege('authenticated', 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)', 'execute') as auth_false,
          has_function_privilege('authenticated', 'public.get_my_scan_quota()', 'execute') as auth_true;
   ```

## Known limits / TODO
- Monthly refusal: code `USER_MONTHLY_LIMIT_EXCEEDED`, `scope: "month"`, `cap` = 300, `resets_at` = 1st of next month
  (UTC). `/api/analyze` (window 7) answers 429 "You have reached your monthly scan limit of 300 scans. Limit resets on
  the 1st." The daily refusal keeps `USER_DAILY_LIMIT_EXCEEDED` (`scope: "day"`).
- **TODO (scanner phase):** do not count failed / uncertain scans. Today a scan counts when the AI call is allowed.
- `get_my_scan_quota()` uses the tier settings; it cannot see a lower env cap set on Vercel.
