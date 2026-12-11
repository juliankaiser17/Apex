# Apply guide: app config for clients (2026-12-10). The owner applies; Claude never does.

`get_app_config()` lets the app read two settings from `apex_settings` (the table stays closed to clients):

| Key | Seed | Used for |
|---|---|---|
| `min_supported_version_code` | `'32'` (1.0.24, live) | Android builds below it show "Please update Apex" with a Google Play button. Offline / missing function / bad value never block. |
| `scan_tiers_live` | `'false'` | The plans screen lists "20 scans a day (Free: 5 a day)" only when `'true'`. Until then it shows "Pro unlocks more scans and upcoming perks". The app caches the last value it saw (offline: last value, then false). |

| # | File | What | Reversible |
|---|---|---|---|
| 1 | `migrations/2026-12-10_app_config.sql` | seeds the two keys (keeps existing values), creates `get_app_config()` (SECURITY DEFINER, `search_path = ''`, execute for anon + authenticated only). | yes: `…_rollback.sql` (the app then blocks nothing and lists no scan perk) |

**When:** any time before the Update 1 build that reads it reaches users (it only reads; the seed blocks nobody).
Apply order: after `2026-12-10_revenuecat_entitlement_id.sql`. Needs `apex_settings` (cost_guards, live).

## Verify (read-only; expect `{"scan_tiers_live": false, "min_supported_version_code": 32}`)
```sql
select public.get_app_config();
```

## Release day: scan limits on, in ONE step (no app rebuild)
Run `2026-12-06_scan_tiers.sql` with this line added just before its final `commit;`, so both land together or not at all:
```sql
update public.apex_settings set value = 'true', updated_at = now() where key = 'scan_tiers_live';
```
(Only after the `/api/analyze` build that knows `USER_MONTHLY_LIMIT_EXCEEDED` is on Vercel, as in `APPLY_scan_tiers.md`.)
Rolling `scan_tiers` back? Set it to `'false'` in the same step.

## Scan caps for the app (2026-12-11)
`2026-12-11_scan_caps_single_source.sql` (`APPLY_scan_caps_single_source.md`) re-creates `get_app_config()` so it also
returns `scan_cap_free_daily`, `scan_cap_pro_daily` and `scan_cap_pro_monthly` (the keys `consume_scan_quota` enforces).

## Raising the minimum version (later)
Only after the new build is live on Google Play **and most users have it** (Play Console → Statistics → by app version):
```sql
update public.apex_settings set value = '<new versionCode>', updated_at = now() where key = 'min_supported_version_code';
```
Builds below it are blocked at their next launch or return to the app. Lower it again the same way to unblock.

## Tested (offline, PGlite; no network)
`node scripts/ui-migration/test-app-config-sql.mjs` 21/21: seeds `{32, false}`; anon and authenticated can call it,
PUBLIC cannot; `apex_settings` stays closed (no select, no update); only the two keys come back (never
`client_ip_source`); SECURITY DEFINER, empty search_path, stable; the app's parser on the real answer (build 32 not
blocked; no perk until the flip; flip → scan perk; 33 blocks 32); bad values → null / false; re-run keeps the owner's
values; rollback removes only its function and two keys; re-apply.
