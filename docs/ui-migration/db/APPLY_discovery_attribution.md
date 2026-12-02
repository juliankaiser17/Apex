# Apply guide: Onboarding Discovery Attribution

| File | Purpose | Dependencies |
|---|---|---|
| `migrations/2026-12-02_discovery_attribution.sql` | Adds `public.user_discovery_sources` (own-row read RLS) and `public.record_discovery_source(text)` RPC validating the 10 allowed discovery sources (first attribution per user wins) | `public.profiles` |
| `migrations/2026-12-02_discovery_attribution_rollback.sql` | Drops `record_discovery_source(text)` and `apex_discovery_own_read` policy; preserves collected `user_discovery_sources` rows inert | — |

Offline PGlite test suite: `node scripts/ui-migration/test-discovery-attribution-sql.mjs`.

## Owner Steps

1. Open Supabase → SQL Editor, paste `docs/ui-migration/db/migrations/2026-12-02_discovery_attribution.sql`, and click **Run**. Expect `Success. No rows returned`.
2. Verify privileges and RLS with the read-only query below.
3. Note: The app handles pre-migration servers gracefully (persists selection locally and syncs idempotently once signed in and the RPC exists). Does **not** alter `profiles`, `referrals`, `attach_referral()`, or any existing subscription/monetization tables.

## Read-only verification

```sql
select
  to_regclass('public.user_discovery_sources') is not null                             as table_exists,
  (select relrowsecurity from pg_class where oid = 'public.user_discovery_sources'::regclass) as rls_enabled,
  has_table_privilege('anon', 'public.user_discovery_sources', 'select')               as anon_select_false,
  has_table_privilege('authenticated', 'public.user_discovery_sources', 'insert')      as auth_insert_false,
  has_table_privilege('authenticated', 'public.user_discovery_sources', 'select')      as auth_select_true,
  has_function_privilege('anon', 'public.record_discovery_source(text)', 'execute')    as anon_exec_false,
  has_function_privilege('authenticated', 'public.record_discovery_source(text)', 'execute') as auth_exec_true;
```

Expected result: `true, true, false, false, true, false, true`.
