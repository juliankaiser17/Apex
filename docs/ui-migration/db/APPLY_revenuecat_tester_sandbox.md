# Apply: sandbox Pro for named testers (D58, 2026-12-14)

**What it does:** Google Play test purchases (license testers) reach RevenueCat as SANDBOX events. Production ignores
them (`ignored_sandbox`) because `revenuecat_sandbox_grants_pro` is `false`. After this migration, sandbox events
also grant Pro for the accounts listed in the new setting `revenuecat_sandbox_tester_ids`.

**What stays the same:**
- The global switch stays `false`.
- Real purchases behave exactly as before.
- Sandbox events never count for creator referrals.

**Seeded tester:** `4d8ec738-31cb-4c38-84ed-471cf2f1d933`. This is the account (Google sign-in, created 2026-12-14
10:41 UTC) that made the test purchases on 14 Dec. **Owner: confirm this is your test account.** Add more accounts as
a comma-separated list.

## Steps
1. In the Supabase SQL editor (project `nxrtnexhyieiszgglhbn`), run
   `migrations/2026-12-14_revenuecat_tester_sandbox.sql`. Expected notice:
   `apex: sandbox events now grant Pro for the accounts in revenuecat_sandbox_tester_ids`.
   It stops with "nothing changed" if the live function isn't the saved copy. Send Claude that message.
2. Verify (expect `true`, `false`, then the id list):
   ```sql
   select public.apex_is_sandbox_tester('4d8ec738-31cb-4c38-84ed-471cf2f1d933') as tester,
          (select value from public.apex_settings where key = 'revenuecat_sandbox_grants_pro') = 'true' as global_switch_on,
          (select value from public.apex_settings where key = 'revenuecat_sandbox_tester_ids') as testers;
   ```
3. On the phone, signed in with that account: make a **new** test purchase. Events already stored are not replayed.
   Pro should switch on within a minute, and Restore should find it.

**Add a tester:**
```sql
update public.apex_settings set value = value || ',<uuid>', updated_at = now() where key = 'revenuecat_sandbox_tester_ids';
```

**Before launch:** empty the list. The global switch is already off.
```sql
update public.apex_settings set value = '', updated_at = now() where key = 'revenuecat_sandbox_tester_ids';
```

**Undo:** `migrations/2026-12-14_revenuecat_tester_sandbox_rollback.sql`.

**Offline test:** `node scripts/ui-migration/test-revenuecat-tester-sql.mjs` (21/21 on 2026-12-14).
