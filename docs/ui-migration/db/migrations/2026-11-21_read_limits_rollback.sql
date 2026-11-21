-- Apex: undo 2026-11-21_read_limits.sql (review fix 10). Switches the hook off first, then removes the function and
-- the switches row (settings only, no user data).
begin;
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
drop function if exists public.apex_pre_request();
drop table if exists public.apex_read_controls;
commit;
