# Apply guide: Apex Pro on the server (Part C core; DECISIONS D28)

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-11-22_apex_pro.sql` | `subscription_events` (every RevenueCat event once), `creators`, `referrals`, ordering columns on `apex_entitlements`, the setting `revenuecat_sandbox_grants_pro` (`false`), and `apex_apply_revenuecat_event()` (service role only; the only writer of Pro) | `2026-11-21_cost_guards.sql` (applied 2026-11-21) |
| `migrations/2026-11-22_apex_pro_rollback.sql` | undo (deletes the stored events, referrals and creators: export first) | — |

Tested offline: `node scripts/ui-migration/test-apex-pro-sql.mjs` (49 checks, PGlite) and
`node scripts/ui-migration/test-revenuecat-webhook.mjs` (31 checks, webhook + the same SQL).

## Steps (owner)
1. Supabase → SQL editor → paste the whole `2026-11-22_apex_pro.sql` → Run. Expect "Success. No rows returned".
2. Run the read-only check below and paste the one row.
3. Vercel → Settings → Environment Variables (Production), names only, never paste values here:
   - `REVENUECAT_WEBHOOK_AUTH` = a long random value, written exactly as you will type it in RevenueCat (for example
     `Bearer <40 random characters>`).
   - `SUPABASE_SERVICE_ROLE_KEY` (already set since 2026-11-21).
   - `REVENUECAT_WEBHOOK_SIGNING_SECRET` **only if** RevenueCat's webhook page offers a signing secret. Leave it unset
     otherwise (the Authorization value alone is then the check).
   Redeploy.
4. RevenueCat → Project → Integrations → Webhooks: URL `https://<your Vercel domain>/api/revenuecat-webhook`,
   Authorization header = the same value as `REVENUECAT_WEBHOOK_AUTH`, environment: both. Send a **test event**.
   Expected: RevenueCat shows 200; `select event_type, outcome from public.subscription_events order by id desc limit 1;`
   shows `TEST | unmapped_user` or `stored_only`. A 401 means the Authorization value (or signature) differs.
5. Device tests with licence testers (Part C C8.5) are SANDBOX events. They are stored but do not give Pro unless you
   switch on the test setting, and they never count for a creator:
   `update public.apex_settings set value = 'true' where key = 'revenuecat_sandbox_grants_pro';`
   **Switch it back to `'false'` before the public release.**

## Creator attribution (after the Pro migration; DECISIONS D29)
6. Run `migrations/2026-11-22_creator_attribution.sql` (one function, `attach_referral`; rollback
   `…_creator_attribution_rollback.sql` drops only the function). Tested: `test-creator-attribution-sql.mjs` (24).
7. Add each creator (admin only; nobody else can read or write this table):
   `insert into public.creators (code, handle, platform, user_id) values ('speedhk', '@SpeedHK', 'tiktok', null);`
   `code` is lowercase, 2–32 of `a-z 0-9 _ . -`; it is what fans type and what the Play link's `utm_campaign` carries.
   Set `user_id` to the creator's own Apex account if they have one (blocks self-referral). `active = false` stops new
   attributions; existing ones stay.
8. Check: `select has_function_privilege('anon', 'public.attach_referral(text,text)', 'execute') as anon_false,
   has_function_privilege('authenticated', 'public.attach_referral(text,text)', 'execute') as auth_true;` → `false, true`.

## Read-only check (one row)
```sql
select
  (select count(*) from information_schema.tables where table_schema = 'public'
     and table_name in ('creators', 'referrals', 'subscription_events'))                          as tables_3,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'apex_entitlements'
     and column_name in ('last_event_at', 'last_event_id', 'original_transaction_id'))           as columns_3,
  (select value from public.apex_settings where key = 'revenuecat_sandbox_grants_pro')            as sandbox_false,
  has_function_privilege('authenticated', 'public.apex_apply_revenuecat_event(jsonb)', 'execute') as auth_exec_false,
  has_function_privilege('anon', 'public.apex_apply_revenuecat_event(jsonb)', 'execute')          as anon_exec_false,
  has_table_privilege('authenticated', 'public.subscription_events', 'select')                    as events_read_false,
  (select relrowsecurity from pg_class where oid = 'public.referrals'::regclass)                    as referrals_rls_true;
```
Expected: `3, 3, false, false, false, false, true`.

## Before a rollback
Turn the webhook off in RevenueCat, then export `subscription_events`, `referrals` and `creators` (Table editor →
Export CSV). Then run `2026-11-22_apex_pro_rollback.sql`.

## Release checklist lines
- Release build uses the Google Play RevenueCat key (`goog_…`) in `VITE_REVENUECAT_ANDROID_KEY`, not the Test Store key.
- `revenuecat_sandbox_grants_pro` = `false`.
- `npx cap sync android` run by the owner (the guard blocks it here) after `@revenuecat/purchases-capacitor` was added.
