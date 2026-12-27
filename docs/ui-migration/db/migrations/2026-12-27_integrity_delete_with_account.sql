-- Deleting an account also deletes its Play Integrity records (owner 2026-12-27). NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_integrity_delete.md. Undo: 2026-12-27_integrity_delete_with_account_rollback.sql.
-- Needs: 2026-12-14_integrity_events.sql (live). Not a protected change: integrity_record_event and the scan RPCs stay as is.
--
-- Why: integrity_events has no link to profiles, so its rows stayed for up to about 90 days after the account was gone.
-- Why a trigger and not a foreign key: guest scans are stored under the zero uuid, which has no profile.
-- profiles.id references auth.users without a cascade, so every account deletion deletes the profile row first.
begin;

do $$
begin
  if to_regclass('public.integrity_events') is null or to_regclass('public.profiles') is null then
    raise exception 'integrity delete migration stopped, nothing changed. Missing: integrity_events (2026-12-14_integrity_events.sql) or profiles';
  end if;
end $$;

create or replace function public.apex_delete_integrity_events()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.integrity_events
  where user_id = old.id and user_id <> '00000000-0000-0000-0000-000000000000';
  return null;
end $$;
revoke all on function public.apex_delete_integrity_events() from public, anon, authenticated;

drop trigger if exists apex_delete_integrity_events on public.profiles;
create trigger apex_delete_integrity_events
  after delete on public.profiles
  for each row execute function public.apex_delete_integrity_events();

-- Records left by accounts deleted before this change (none on 2026-12-27). Guest counts stay.
delete from public.integrity_events i
where i.user_id <> '00000000-0000-0000-0000-000000000000'
  and not exists (select 1 from public.profiles p where p.id = i.user_id)
  and not exists (select 1 from auth.users u where u.id = i.user_id);

commit;
