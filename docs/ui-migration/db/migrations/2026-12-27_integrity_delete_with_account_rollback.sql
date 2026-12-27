-- Rollback of 2026-12-27_integrity_delete_with_account.sql. Records already deleted do not come back.
-- After this, a deleted account's records stay for up to about 90 days again.
begin;
drop trigger if exists apex_delete_integrity_events on public.profiles;
drop function if exists public.apex_delete_integrity_events();
commit;
