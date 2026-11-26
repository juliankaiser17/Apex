-- Apex: undo the trigger of 2026-11-26_total_xp.sql. The one-time XP / level correction is NOT undone (the old values
-- were inconsistent); export profiles (id, level, xp) before applying the migration if you want them kept.
begin;
drop trigger if exists apex_profile_level_from_xp on public.profiles;
drop function if exists public.apex_profile_level_from_xp();
drop function if exists public.apex_old_level_total(integer, integer);
drop function if exists public.apex_level_floor(integer);
commit;
