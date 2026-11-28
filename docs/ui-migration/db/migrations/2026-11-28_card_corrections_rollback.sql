-- Undo 2026-11-28_card_corrections.sql. Removes the correction tables and their data (every user correction and log row),
-- the functions, the garage reward lock and the daily purge job. The private bucket and any files in it are KEPT
-- (Storage files can only be removed through the Storage API; empty the bucket from the dashboard first if wanted).
-- Cards themselves (garage) are untouched: they show the AI identity again.
begin;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('apex_purge_old_corrections');
  end if;
exception when others then null;  -- no such job: nothing to undo
end $$;

drop trigger if exists aa_apex_garage_reward_lock on public.garage;
drop function if exists public.apex_garage_reward_lock();
drop function if exists public.apex_card_correction(uuid, uuid, text, text, text, text, text, boolean, text);
drop function if exists public.apex_expired_correction_photos(integer);
drop function if exists public.apex_clear_correction_photo(text);
drop function if exists public.apex_purge_old_corrections();
drop function if exists public.apex_is_adult(uuid);
drop function if exists public.apex_is_profane(text);
drop table if exists public.scan_corrections;
drop table if exists public.card_identity;

do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "apex_correction_photos_admin_read" on storage.objects';
  end if;
end $$;

commit;
