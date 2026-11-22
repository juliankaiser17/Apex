-- Apex: L6 step 1 — get_my_profile() (SECURITY_AUDIT L6; DECISIONS D30). Additive, safe to apply at any time.
-- A signed-in user's own full profile row (zero rows for anon). Apply this BEFORE releasing the app build from
-- protected-change window 3, which reads its own profile through it. Step 2 (2026-11-22_profile_columns.sql) then
-- hides the private columns from everyone else, once older app builds are no longer in use.
begin;
create or replace function public.get_my_profile()
returns setof public.profiles
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.* from public.profiles p where p.id = auth.uid()
$$;
revoke all on function public.get_my_profile() from public, anon;
grant execute on function public.get_my_profile() to authenticated;
commit;
