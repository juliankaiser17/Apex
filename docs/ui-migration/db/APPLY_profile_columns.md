> **SUPERSEDED 2026-12-08 (L6 step 2):** never apply `2026-11-22_profile_columns.sql` (it now refuses to run). Use `APPLY_profiles_public_columns.md`. The L1 section below still applies.

# Apply guide: L1 account deletion + L6 private profile columns (SECURITY_AUDIT L1, L6; DECISIONS D30)

## L1 — account deletion (no migration)
1. Deploy to Vercel (the new `api/account/delete.js`; needs `SUPABASE_SERVICE_ROLE_KEY`, set since 2026-11-21).
   The endpoint now deletes the user's files in `social-media/<user id>/`, then calls `delete_user_account()` with the
   user's session, checks that the profile and the sign-in account are gone, and answers 200 only then.
   It also answers the app's CORS preflight (before, the app's call never reached it).
2. The new Settings screen shows "Could not delete your account…" and keeps the user signed in when the server fails.
   The old screens still use the protected store (signs out either way; its own `delete_user_account()` call still
   deletes the data, but not the files).
3. Still yours (read-only, no code): Supabase → Authentication → Users — 13 sign-in accounts with an email and no
   profile (SECURITY_AUDIT §5). Decide whether they are leftovers of deleted accounts and delete them there.
4. Tested offline: `node scripts/ui-migration/test-account-delete.mjs` (23) and the e2e test "account deletion (L1)".
   Not tested against the live project: Supabase Storage's real `list` / `remove` answers (the fake follows the
   documented shape: folders have `id: null`).

## L6 — two steps, in this order
| Step | File | When |
|---|---|---|
| 1 | `migrations/2026-11-22_get_my_profile.sql` | any time; **before** releasing the window 3 app build |
| 2 | `migrations/2026-11-22_profile_columns.sql` | after the window 3 build is released **and** older builds are no longer in use (Play Console → Statistics → app versions; or an in-app update prompt) |

Rollbacks: `…_profile_columns_rollback.sql` (everything readable again; safe at any time),
`…_get_my_profile_rollback.sql` (only when no installed build calls it). Tested: `test-profile-columns-sql.mjs` (28).

Before step 2, check that no view or screen outside the app reads a private column of another user:
```sql
select dependent.relname as view_name
  from pg_depend d
  join pg_rewrite r on r.oid = d.objid
  join pg_class dependent on dependent.oid = r.ev_class
  join pg_class source on source.oid = d.refobjid
 where source.relname = 'profiles' and dependent.relname <> 'profiles'
 group by 1;
```
Paste the list. A view that selects `coins`, `last_scan_at`, `last_login_at`, … and is read by the app with the anon
or user key stops working after step 2 (security-definer functions are not affected).

Read-only check after step 2 (expect `false, false, true, true`):
```sql
select has_column_privilege('authenticated', 'public.profiles', 'last_login_at', 'select') as last_login_false,
       has_column_privilege('anon', 'public.profiles', 'coins', 'select')                 as coins_false,
       has_column_privilege('anon', 'public.profiles', 'username', 'select')              as username_true,
       has_function_privilege('authenticated', 'public.get_my_profile()', 'execute')      as own_row_true;
```
