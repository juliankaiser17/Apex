# Apply guide: `record_car_scan` uuid fix (2026-12-06; after B-5)

**Protected window (owner, 2026-12-06: "Yes, option 1"): `record_car_scan` only, one call only.**
**When to apply:** now. B-5 is live (applied 2026-12-06 08:41 UTC), and this is the last thing stopping the scan RPC.

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-06_record_car_scan_uuid_fix.sql` | re-creates `record_car_scan` exactly as it is live, with one change: the card id comes from `gen_random_uuid()` instead of `uuid_generate_v4()`. Same arguments, `SECURITY DEFINER`, `search_path`, owner and grants. Stops with "nothing changed" if the live body is not the saved copy. | B-5 (`2026-11-21_record_car_scan_columns.sql`, live) |
| `migrations/2026-12-06_record_car_scan_uuid_fix_rollback.sql` | undo: puts `uuid_generate_v4()` back (the RPC fails again; the app falls back to its direct garage write as before). Cards, receipts and ledger rows written meanwhile stay. | — |

**Why:** `uuid_generate_v4()` lives only in the `extensions` schema on your database; `record_car_scan` runs with
`search_path = public, pg_temp`, so it cannot find it. Your self-test after B-5 said: "scan RPC fails on its own,
before the location step (B-5): function uuid_generate_v4() does not exist". Same bug and same fix as
`2026-11-26_chat_conversation_fix.sql`. `gen_random_uuid()` is built into Postgres and always found.

**Checked before writing (read-only, 2026-12-06):** the live body equals `docs/ui-migration/db/record_car_scan.sql`
(md5 `d298d6eb…` with line endings normalised), with exactly one `uuid_generate_v4()` call. Column defaults that show
`uuid_generate_v4()` (garage, scan_receipts, …) are not affected: a default is bound when the column is created.

**Tested offline:** `node scripts/ui-migration/test-location-sql.mjs`, section 10 (Supabase-like `extensions` schema):
before the fix the self-test gives your exact message; after it "scan RPC works, its card has no coordinates", XP
counted once, receipt and ledger written, duplicate photo refused; grants / owner / search_path unchanged; a changed
live body stops it; rollback and re-apply work. 85/85.

## Steps (owner)
1. Supabase → SQL Editor → paste the whole of `2026-12-06_record_car_scan_uuid_fix.sql` → **Run**.
   Expect "Success. No rows returned".
   - "record_car_scan_uuid_fix stopped, nothing changed: …" → send me the message.
2. Check (one row). Expect `gen_calls` 1, `v4_calls` 0, `secdef` true, `config` `search_path=public, pg_temp`,
   `auth_can_run` true:
   ```sql
   select (length(p.prosrc) - length(replace(p.prosrc, 'gen_random_uuid()', ''))) / length('gen_random_uuid()') as gen_calls,
          (length(p.prosrc) - length(replace(p.prosrc, 'uuid_generate_v4()', ''))) / length('uuid_generate_v4()') as v4_calls,
          p.prosecdef as secdef, array_to_string(p.proconfig, ',') as config,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_can_run
     from pg_proc p
    where p.oid = to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)');
   ```
3. Run `checks/2026-11-20_location_sharing_selftest.sql`. Expect "APEX SELF-TEST PASSED: 11 checks (…). scan RPC
   works, its card has no coordinates. …" (it is raised as an error on purpose; nothing is saved).
4. Scan one car signed in. Then tell me: I check (read-only) that a scan receipt and a `car_scan` ledger row exist for
   the last 15 minutes and that `rpc/record_car_scan` answers 200.
