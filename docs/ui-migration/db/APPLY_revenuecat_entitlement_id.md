# Apply guide: RevenueCat entitlement id `apex_pro` (2026-12-10). The owner applies; Claude never does.

**Problem (live, read-only 2026-12-10):** `apex_apply_revenuecat_event()` records an event as `not_pro` unless its
`entitlement_ids` contain `pro`. The entitlement in RevenueCat is **`apex_pro`**. So once purchases are switched on,
every purchase, renewal, expiry and refund would be stored but **never turn Pro on or off**. Today nothing is lost:
purchases are off in 1.0.24 (`apex_entitlements`: 1 row, 0 Pro).

| # | File | What | Reversible |
|---|---|---|---|
| 1 | `migrations/2026-12-10_revenuecat_entitlement_id.sql` | changes one literal in the live function: `v_ents ? 'pro'` → `v_ents ? 'apex_pro'`. Re-runs the live definition, so owner, grants, SECURITY DEFINER and search_path stay. Stops with "nothing changed" unless the live body is the saved copy (md5 `49bd0fb0…`, = `2026-11-22_apex_pro.sql`, read live 2026-12-10); says "already applied" on a second run. | yes: `…_rollback.sql` |

**When:** any time, and **before** purchases are switched on (`VITE_MONETIZATION_ENABLED`) and before Update 1's
`entitlement_status.sql` (that file re-creates the function with the same `apex_pro` check; its rollback restores this
fixed version).

## Verify (read-only; expect `true, false`)
```sql
select position($q$v_ents ? 'apex_pro'$q$ in prosrc) > 0 as checks_apex_pro,
       position($q$v_ents ? 'pro'$q$ in prosrc) > 0      as checks_old_pro
  from pg_proc where proname = 'apex_apply_revenuecat_event';
```
Then RevenueCat → Integrations → Webhooks → send a test event: the webhook answers 200 (a `TEST` event is
`stored_only`). The first real sandbox / internal-testing purchase should show `outcome = applied` in
`subscription_events` (with `revenuecat_sandbox_grants_pro` = `true` while testing in sandbox).

## RevenueCat setup this matches (owner, 2026-12-10)
- Entitlement `apex_pro`.
- Offering `default`: Monthly = `apex_pro_monthly:monthly` (no trial), Annual = `apex_pro_annual:annual` (free trial).
- The app reads the offering's packages and checks `PRO_ENTITLEMENT_ID` (`src/features/pro/proEntitlement.ts`).

## Tested (offline, PGlite; no network)
- `node scripts/ui-migration/test-revenuecat-entitlement-sql.mjs` 19/19: the saved copy has the live md5; before the
  fix an `apex_pro` event is `not_pro`; after it, `applied` and Pro; `pro`-only and other-only events stay not Pro;
  owner, grants, SECURITY DEFINER and search_path unchanged; idempotent; rollback and re-apply; stops on an unknown live
  body; every SQL copy of the check uses `PRO_ENTITLEMENT_ID`.
- `node scripts/ui-migration/test-revenuecat-webhook.mjs` 35/35: through the real webhook handler, an event with
  `apex_pro` sets `is_pro = true`; one with only `pro`, or another id, does not.
