# Apply guide: subscription status on `apex_entitlements` + `is_pro()` (Update 1, step 2 b)

**When to apply (owner, 2026-12-06):** whenever you approve it. Only `scan_tiers` waits for the Update 1 app release (see `APPLY_scan_tiers.md`).

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-06_entitlement_status.sql` | `apex_entitlements` gets `status`, `plan` (generated), `base_plan_id`, `offer_id`, `purchase_token` (unique when set), `trial_ends_at`, `current_period_ends_at`, `auto_renewing`, `source`; existing rows back-filled; `is_pro(uid)`; `apex_pro_active()` answers through `is_pro()`; `apex_apply_revenuecat_event()` also writes the new columns; setting `pro_trial_offer_id` = `trial-7d` | `2026-11-21_cost_guards.sql`, `2026-11-22_apex_pro.sql` (both live, checked read-only 2026-12-06), `2026-12-10_revenuecat_entitlement_id.sql` (entitlement `apex_pro`; apply it first) |
| `migrations/2026-12-06_entitlement_status_rollback.sql` | undo: restores both functions exactly as before, drops `is_pro()` and the columns. Pro users stay Pro (`is_pro` / `pro_expires_at` are kept up to date). Roll back `scan_tiers` first. | — |

Tested offline: `node scripts/ui-migration/test-update1-foundations-sql.mjs` (PGlite; section "Entitlements").

Order for all of Update 1 (production, owner 2026-12-06): **entitlement_status → ranks → rank_points → profile_settings →
block_gaps → feed_preferences** whenever you approve them; **scan_tiers last, with the Update 1 app release** (it changes
live limits: Free drops to 5 scans a day) and after the `/api/analyze` build from protected window 7 is on Vercel.
Roll back in the reverse order (scan_tiers first). Both orders tested offline.

## Steps (owner)
1. Supabase → SQL editor → paste the whole file → Run. Expect "Success. No rows returned".
2. Read-only check (paste the row):
   ```sql
   select count(*) as rows, count(*) filter (where status in ('active','in_trial','grace')) as pro_rows,
          count(*) filter (where is_pro and pro_expires_at > now()) as pro_before,
          has_function_privilege('anon', 'public.is_pro(uuid)', 'execute') as anon_false,
          has_function_privilege('authenticated', 'public.apex_apply_revenuecat_event(jsonb)', 'execute') as auth_false
     from public.apex_entitlements;
   ```
   `pro_rows` must equal `pro_before`.
3. No app or Vercel change is needed: the webhook keeps calling the same function.

## Status mapping (RevenueCat event → status)
| Event | status | Pro |
|---|---|---|
| INITIAL_PURCHASE / RENEWAL / UNCANCELLATION / SUBSCRIPTION_EXTENDED / NON_RENEWING_PURCHASE, `period_type` TRIAL | `in_trial` | yes |
| same, other period types | `active` | yes |
| CANCELLATION (auto-renew off) | unchanged, `auto_renewing = false` | until period end |
| CANCELLATION with negative price (refund) | `canceled` | no, at once |
| BILLING_ISSUE, grace end in the future | `grace` | until grace end |
| BILLING_ISSUE, no grace left | `on_hold` | no |
| EXPIRATION | `expired` | no |
| TRANSFER | new account takes the old status; old → `expired` | moves |

`is_pro(uid)` = status is `active` / `in_trial` / `grace` **and** `pro_expires_at > now()`.

## Known limits
- RevenueCat's webhook does not name the Play **offer**: a TRIAL period sets `offer_id` from `apex_settings.pro_trial_offer_id`.
- RevenueCat's webhook does not carry the Play **purchase token**: `purchase_token` stays empty.
- `product_id` is now stored without the base plan (`apex_pro`, base plan in `base_plan_id`); the raw value stays in
  `subscription_events.product_id`. The app does not read `product_id`.
