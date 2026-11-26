-- Apex: XP means TOTAL XP everywhere (owner decision 2026-11-26, OQ-28 / DECISIONS D42). The owner applies this.
-- Before: claim_mission_reward stored total XP and set the level from calculate_level_from_xp(), while the app stored
-- XP inside the current level (its own table: 295, 382, … per level). Rows were mixed (level 1 with 1,300 XP; level 3
-- with 198), so the Leaderboard showed a lower total above a higher one.
-- 1. One-time correction: a row whose XP is below the start of its own level on the server table can only be "XP
--    inside the level" → converted to a total with the app's old table; then every level = calculate_level_from_xp(xp).
-- 2. From now on the level always follows the total (trigger), whoever writes xp.
-- Rollback: 2026-11-26_total_xp_rollback.sql (removes the trigger; the corrected numbers stay — they are the truth now).
begin;

create or replace function public.apex_level_floor(p_level integer)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select (array[0, 500, 1200, 2200, 3500, 5200, 7500, 10500, 14500, 20000])[greatest(1, least(coalesce(p_level, 1), 10))]
$$;

-- the app's old "XP needed to leave level l" (utils/mastery.ts getXPRequired: round(250 + 45 * l^1.55))
create or replace function public.apex_old_level_total(p_level integer, p_xp_in_level integer)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select coalesce((select sum(round(250 + 45 * power(l, 1.55)))::int from generate_series(1, greatest(coalesce(p_level, 1), 1) - 1) l), 0)
         + greatest(coalesce(p_xp_in_level, 0), 0)
$$;

-- 1. one-time correction (passes the profile guard the same way claim_mission_reward does)
select set_config('apex.internal_authorized_call', 'true', true);
update public.profiles p
   set xp = public.apex_old_level_total(p.level, p.xp)
 where coalesce(p.level, 1) > 1 and coalesce(p.xp, 0) < public.apex_level_floor(p.level);
update public.profiles
   set level = public.calculate_level_from_xp(coalesce(xp, 0))
 where level is distinct from public.calculate_level_from_xp(coalesce(xp, 0));

-- 2. the level follows the total from now on (runs after apex_profile_guard: trigger names fire in alphabetical order)
create or replace function public.apex_profile_level_from_xp()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.level := public.calculate_level_from_xp(coalesce(new.xp, 0));
  return new;
end
$$;
drop trigger if exists apex_profile_level_from_xp on public.profiles;
create trigger apex_profile_level_from_xp before insert or update of xp, level on public.profiles
  for each row execute function public.apex_profile_level_from_xp();

commit;
