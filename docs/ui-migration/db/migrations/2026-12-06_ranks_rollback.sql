-- Undo 2026-12-06_ranks.sql: drops the cached rank columns on profiles, apex_rank_for_points(), rank_definitions and
-- rank_seasons. Roll back 2026-12-06_profile_settings.sql (its get_public_profile() reads these columns) and
-- 2026-12-06_rank_points.sql (award_rank_points writes them; its rollback removes the Rank Points entries) first.
begin;

alter table public.profiles drop constraint if exists profiles_rank_definition_fkey;
alter table public.profiles drop constraint if exists profiles_rank_points_check;
alter table public.profiles
  drop column if exists rank_season_id,
  drop column if exists rank,
  drop column if exists rank_tier,
  drop column if exists rank_points;
drop function if exists public.apex_rank_for_points(integer);
drop table if exists public.rank_definitions;
drop table if exists public.rank_seasons;

commit;
