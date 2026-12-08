-- Apex: undo 2026-12-08_profiles_public_columns.sql. Every profile column readable by anon / authenticated again, as
-- before (this RE-EXPOSES coordinates, last sign-in, coins, ...: use only if a screen breaks). Safe at any time.
-- get_my_profile() stays (every current build calls it); it keeps the empty search_path, which is harmless. To restore
-- its 2026-11-22 text exactly, re-run 2026-11-22_get_my_profile.sql.
begin;
revoke select on public.profiles from anon, authenticated;  -- also clears the column grants
grant select on public.profiles to anon, authenticated;
commit;
