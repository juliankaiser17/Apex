-- Apex: OPTIONAL (owner decision, SECURITY_AUDIT L5). Stops anyone from LISTING the social-media bucket.
-- Needs 2026-11-21_security_fixes.sql first (it adds "apex_own_media_select", so you can still list and remove your
-- own uploads). Public file URLs keep working: a public bucket serves files by URL without any select policy.
-- Removes one policy (not a table, column or data). Undo: 2026-11-21_security_fixes_storage_list_rollback.sql.
begin;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                  and policyname = 'apex_own_media_select') then
    raise exception 'Apply 2026-11-21_security_fixes.sql first (own-folder select policy missing). Nothing changed.';
  end if;
end;
$$;

drop policy if exists "Public media is readable by everyone." on storage.objects;

commit;
