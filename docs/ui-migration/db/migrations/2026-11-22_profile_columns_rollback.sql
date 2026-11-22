-- Apex: undo 2026-11-22_profile_columns.sql: every profile column readable again, as before (get_my_profile() stays).
begin;
revoke select on public.profiles from anon, authenticated;  -- also clears the column grants
grant select on public.profiles to anon, authenticated;
commit;
