-- Apex: undo 2026-11-21_security_fixes_storage_list.sql (puts the public listing policy back exactly as it was).
begin;
drop policy if exists "Public media is readable by everyone." on storage.objects;
create policy "Public media is readable by everyone." on storage.objects
  for select to public
  using (bucket_id = 'social-media');
commit;
