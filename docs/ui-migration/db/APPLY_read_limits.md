# Apply guide: read / egress controls (review fix 10; DECISIONS D26)

Files: `migrations/2026-11-21_read_limits.sql`, undo `migrations/2026-11-21_read_limits_rollback.sql`.
Needs `2026-11-21_cost_guards.sql` applied first. Tested offline in PGlite (in
`node scripts/ui-migration/test-cost-guards-sql.mjs`). Not run on the live project by Claude.

## What it is (and what it cannot be)
- **Not a request counter.** PostgREST runs every read (GET) in a read-only transaction, and its pre-request hook
  runs inside it, so nothing in the database can count reads (the offline test shows the write failing). Writes are
  limited by the A3 triggers already.
- **Owner switches, checked on every REST request:** pause all signed-out requests (an egress attack pulling card
  photos without an account), block an account, block a network (the network list works only after the client IP
  header is confirmed, `APPLY_cost_guards.md` "Client IP"). A blocked request gets HTTP 403; paused signed-out
  requests get 503. Signed-in users, the service role and server functions are never paused. If the hook itself
  fails, the request goes through.
- **Not covered:** downloads of public bucket files (the hook does not run for Storage). The bill guard for those is
  the Supabase spend cap and the egress alert (`COSTS.md`).

## Apply
1. SQL Editor → paste `2026-11-21_read_limits.sql` → Run → "Success. No rows returned".
2. Test the hook once (it must return one empty row, no error): `select public.apex_pre_request();`
3. Switch it on:
   ```sql
   alter role authenticator set pgrst.db_pre_request = 'public.apex_pre_request';
   notify pgrst, 'reload config';
   ```
4. Open the app (Feed, Profile, Map): everything loads as before.

## Check (read-only; paste the row back)
```sql
select
  (select count(*) from public.apex_read_controls) as c1_one_switch_row_1,
  (select anon_reads from public.apex_read_controls) as c2_signed_out_reads_on_true,
  has_table_privilege('anon', 'public.apex_read_controls', 'SELECT') as c3_anon_reads_switches_false,
  (select coalesce(array_to_string(rolconfig, ','), '') like '%pgrst.db_pre_request=public.apex_pre_request%'
     from pg_roles where rolname = 'authenticator') as c4_hook_on_true_after_step3;
```
Expected: `1, true, false, true`.

## In an incident
- **Egress spike from signed-out traffic** (Supabase → Reports → API / Egress):
  `update public.apex_read_controls set anon_reads = false, updated_at = now();` — signed-out browsing and shared post
  links pause; signed-in users are not affected. Back on: `set anon_reads = true`.
- **One abusive account** (Logs → API logs, look at the user id):
  `update public.apex_read_controls set blocked_users = array_append(blocked_users, '<user id>'), updated_at = now();`
- **One abusive network** (after the client IP header is confirmed):
  `update public.apex_read_controls set blocked_ips = array_append(blocked_ips, '<ip>'), updated_at = now();`
A change applies to the next request (no reload needed).

## Undo
Run `2026-11-21_read_limits_rollback.sql` (switches the hook off first, then removes it).
