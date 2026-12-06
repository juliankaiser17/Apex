# Apply guide: scan tiers in `consume_scan_quota` (Update 1, step 2 e)

**Protected window (owner, 2026-12-06): `consume_scan_quota` only, limit logic only.** Same name, arguments, grants
and refusal codes, so `/api/analyze` and `useApexStore.ts` are unchanged. `record_car_scan` is not touched. No device id.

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

## Steps (owner)
1. Apply `entitlement_status` first. Then SQL editor → paste the whole file → Run.
2. Read-only check:
   ```sql
   select key, value from public.apex_settings where key like 'scan_cap_%' order by key;
   select pg_get_function_identity_arguments('public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)'::regprocedure);
   select has_function_privilege('authenticated', 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)', 'execute') as auth_false,
          has_function_privilege('authenticated', 'public.get_my_scan_quota()', 'execute') as auth_true;
   ```

## Known limits / TODO
- Monthly refusal uses the existing code `USER_DAILY_LIMIT_EXCEEDED` (with `scope: "month"`, `resets_at` = 1st of next
  month), because `/api/analyze` answers 503 "Scanner busy" for any code it does not know. Its message text still says
  "daily … resets tomorrow" for this case. **TODO** for the next `/api/analyze` protected window: read `scope`.
- **TODO (scanner phase):** do not count failed / uncertain scans. Today a scan counts when the AI call is allowed.
- `get_my_scan_quota()` uses the tier settings; it cannot see a lower env cap set on Vercel.
