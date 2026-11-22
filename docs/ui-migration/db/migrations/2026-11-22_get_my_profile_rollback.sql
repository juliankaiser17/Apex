-- Apex: undo 2026-11-22_get_my_profile.sql. Only after rolling back 2026-11-22_profile_columns.sql and only when no
-- installed app build calls get_my_profile() (window 3 builds do: they would fail to load their own profile).
begin;
drop function if exists public.get_my_profile();
commit;
