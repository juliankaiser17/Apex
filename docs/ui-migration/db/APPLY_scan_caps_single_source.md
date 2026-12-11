# Apply guide: one source for the scan caps (2026-12-11). The owner applies; Claude never does.

Protected window 8 (owner, 2026-12-11), scan RPC part: `consume_scan_quota` and `get_my_scan_quota`, cap lookup only.

**What it does:**
- The three caps live only in `apex_settings`:

  | Key | Live value |
  |---|---|
  | `scan_cap_free_daily` | 5 |
  | `scan_cap_pro_daily` | 20 |
  | `scan_cap_pro_monthly` | 300 |

- Three functions read those same keys, and none of them contains a cap number any more:
  - `consume_scan_quota` (what the server enforces);
  - `get_my_scan_quota` (the app's "X scans left");
  - `get_app_config` (the numbers in the app's text).
- The `/api/analyze` env cap (`USER_DAILY_SCAN_CAP` / `PRO_DAILY_SCAN_CAP`) stays the ceiling and the kill switch.

| # | File | What | Reversible |
|---|---|---|---|
| 1 | `migrations/2026-12-11_scan_caps_single_source.sql` | Re-creates the three functions. Same names, arguments and grants; refusal codes unchanged. | yes: `…_rollback.sql` puts back the `scan_tiers` / `app_config` bodies exactly. `apex_settings` rows are kept. |

**When:** any time after `scan_tiers` and `app_config`, both of which are live. It does not change today's limits: with 5 / 20 / 300 in `apex_settings`, users see no difference.

The Update 1 build reads the caps from `get_app_config()`. Without this file it falls back to 5 / 20 / 300 in its text.

**It stops, and nothing changes,** unless both of these hold:
- all three keys exist and are whole numbers;
- the live functions are exactly the `scan_tiers` / `app_config` versions. This is checked by md5, so a hand edit is never overwritten.

A second run says "already applied".

## Before (read-only)
```sql
select key, value from public.apex_settings where key like 'scan_cap_%' order by key;
-- expect scan_cap_free_daily 5, scan_cap_pro_daily 20, scan_cap_pro_monthly 300
```

## Steps
1. SQL editor → paste the whole file → Run. Expect "Success".
   - If it says `stopped, nothing changed: …`, paste the message to Claude.
2. Check (read-only). Expect `{"scan_tiers_live": true, "scan_cap_pro_daily": 20, "scan_cap_free_daily": 5, "scan_cap_pro_monthly": 300, "min_supported_version_code": 32}`:
   ```sql
   select public.get_app_config();
   ```

## Changing a cap later (no migration, no app build)
```sql
update public.apex_settings set value = '6', updated_at = now() where key = 'scan_cap_free_daily';
```
The server enforces the new number on the next scan. The app shows it on its next config load (launch or return to the front).

**A missing or non-numeric key never stops scanning:**
- `consume_scan_quota` uses the env cap alone (for Pro: no monthly cap).
- It logs `apex: apex_settings.<key> missing or not a number, using the env cap` (Supabase → Logs → Postgres, severity WARNING).
- `get_my_scan_quota` then returns `cap: null`, and the app keeps its own local count.

## Tested (offline, PGlite; no network)
`npx tsx scripts/ui-migration/test-scan-caps-sql.mjs` 41/41 (2026-12-11):
- **Pre-checks:** missing, non-numeric or negative key → refuses, nothing changed. A hand-edited live body → refuses.
- **Applying:** applies; a second run is a no-op. No 5 / 20 / 300 in any of the three bodies; all three read the same keys. Signature, grants and SECURITY DEFINER unchanged; `apex_settings` stays closed.
- **Seeded caps:** free 6th scan refused, Pro 21st refused.
- **Changing a setting changes both the limit and the text:**
  - free 3 → 4th refused, and "Free: 3 a day" in the app;
  - Pro 4 → 5th refused, "4 scans a day";
  - month 6 → monthly refusal, and the app shows "6 scans a month".
- **Env cap:** still the ceiling (env 2 < setting 5 → 2); the kill switch still works.
- **Missing key:** env cap used, warning raised, the app shows no server number.
- **Rollback:** bodies back exactly, rows kept, rollback twice is fine, re-apply works.

Also still green: `test-update1-foundations-sql.mjs` 200/200, `test-scan-quota.mjs` 39/39, `test-app-config-sql.mjs` 21/21.
