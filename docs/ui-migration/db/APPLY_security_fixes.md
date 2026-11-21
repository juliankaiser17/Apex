# Apply guide: data-leak fixes from the A4 audit (SECURITY_AUDIT L0, L2, L5, L8; DECISIONS D25)

Files in `migrations/`:
| File | What | Needs |
|---|---|---|
| `2026-11-21_security_fixes.sql` | L0 metadata stripped from new card photos; L2 only the receiver accepts a friend request; L8 chat-membership check answers only about the caller; L5 part 1 you can list your own uploads | nothing |
| `2026-11-21_security_fixes_storage_list.sql` (optional) | L5: nobody can list the whole `social-media` bucket any more (file URLs keep working) | the main file |
| `2026-11-21_security_fixes_legacy_exif.sql` (optional) | L0: strips metadata from the 13 card photos already stored. Not reversible (no copy of the metadata is kept) | the main file |
| `…_rollback.sql`, `…_storage_list_rollback.sql` | undo | — |

Tested offline in PGlite: `node scripts/ui-migration/test-security-fixes-sql.mjs` (all cases pass; the count grows
with each review fix, DECISIONS D26). Not run on the live project by Claude. **Use the version from the latest
commit:** the review fixes changed these files before they were ever applied.

## Apply
1. SQL Editor → paste `2026-11-21_security_fixes.sql` → Run → "Success. No rows returned".
2. If you agree (recommended): paste `2026-11-21_security_fixes_storage_list.sql` → Run.
3. If you agree (recommended; the cards are your own accounts' cards): paste `2026-11-21_security_fixes_legacy_exif.sql` → Run.

## Check (read-only; paste the row back)
```sql
select
  (select count(*) from pg_trigger where tgname in ('aa_apex_garage_image_guard', 'aa_apex_friend_request_guard')) as c1_triggers_2,
  (select count(*) from pg_policies where schemaname = 'storage' and policyname = 'apex_own_media_select') as c2_own_list_policy_1,
  (select count(*) from pg_policies where schemaname = 'storage' and policyname = 'Public media is readable by everyone.') as c3_public_list_policy_0_if_step2,
  (select pg_get_functiondef('public.is_conversation_member'::regproc) like '%auth.uid()%') as c4_member_check_hardened_true,
  (select count(*) filter (where position('RXhpZg' in substr(image_url, 24, 64)) > 0
                              or position('V4aWYA' in substr(image_url, 24, 64)) > 0
                              or position('FeGlmA' in substr(image_url, 24, 64)) > 0) from public.garage) as c5_cards_with_exif_0_if_step3,
  has_function_privilege('anon', 'public.apex_strip_jpeg_metadata(bytea)', 'EXECUTE') as c6_anon_runs_parser_false,
  has_function_privilege('authenticated', 'public.apex_strip_jpeg_metadata(bytea)', 'EXECUTE') as c7_user_runs_parser_false;
```
Expected: `2, 1, 0 (1 if you skipped step 2), true, 0 (2 if you skipped step 3), false, false`.

## After applying, in the app
Nothing changes for normal use: chats, friend requests (accept by the receiver), uploads and removing your own
uploads work as before. A sender trying to accept their own request gets an error (no screen does this).

## Undo
Optional files first (`…_storage_list_rollback.sql`), then `2026-11-21_security_fixes_rollback.sql`. The metadata
removed by step 3 cannot be put back.
