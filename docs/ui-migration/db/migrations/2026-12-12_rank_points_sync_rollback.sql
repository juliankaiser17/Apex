-- Undo 2026-12-12_rank_points_sync.sql. NOT APPLIED by the app or by Claude (docs/ui-migration/db/APPLY_rank_points_sync.md).
-- Restores the 2026-12-06 placeholder thresholds and get_public_profile() exactly, drops the sync, the slug helper and
-- rank_point_rules, and removes apex_settings.rank_legacy_before.
-- KEPT on purpose: rank points already awarded (economy_ledger rows with currency 'rank_points' and the cached
-- profiles.rank_points). Removing awarded points is a separate, explicit decision (a negative award per user through
-- award_rank_points). The cached rank / rank_tier are recomputed for the old thresholds.
begin;

drop function if exists public.sync_my_rank_points();
drop function if exists public.apex_rank_model_slug(text, text);
drop table if exists public.rank_point_rules;
delete from public.apex_settings where key = 'rank_legacy_before';

-- placeholder thresholds of 2026-12-06_ranks.sql
update public.rank_definitions d set min_points = v.min_points
  from (values
    ('Rookie', 3, 0), ('Rookie', 2, 100), ('Rookie', 1, 250),
    ('Spotter', 3, 500), ('Spotter', 2, 800), ('Spotter', 1, 1200),
    ('Hunter', 3, 1700), ('Hunter', 2, 2300), ('Hunter', 1, 3000),
    ('Tracker', 3, 3800), ('Tracker', 2, 4700), ('Tracker', 1, 5700),
    ('Ace', 3, 6800), ('Ace', 2, 8000), ('Ace', 1, 9300),
    ('Elite', 3, 10700), ('Elite', 2, 12200), ('Elite', 1, 13800),
    ('Legend', 3, 15500), ('Legend', 2, 17300), ('Legend', 1, 19200),
    ('Apex', 1, 21000)
  ) as v(rank, tier, min_points)
 where d.rank = v.rank and d.tier = v.tier;
comment on table public.rank_definitions is 'TODO-tune: min_points are placeholders (Update 1, 2026-12-06).';

update public.profiles p set rank = r.rank, rank_tier = r.tier
  from public.profiles q cross join lateral public.apex_rank_for_points(q.rank_points) r
 where q.id = p.id and p.rank is not null
   and (p.rank is distinct from r.rank or p.rank_tier is distinct from r.tier);

-- get_public_profile() as in 2026-12-06_profile_settings.sql
create or replace function public.get_public_profile(p_user uuid)
returns jsonb language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select case when p.id is null or public.apex_blocked_with_me(p.id) then null else
    jsonb_build_object(
      'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
      'rank', p.rank, 'rank_tier', p.rank_tier, 'profile_visibility', p.profile_visibility,
      'collection_visible', v.ok)
    || case when v.ok then jsonb_build_object(
      'level', p.level, 'xp', p.xp, 'total_spots', p.total_spots, 'rarest_find', p.rarest_find,
      'hide_collection_value', p.hide_collection_value) else '{}'::jsonb end
  end
    from public.profiles p
    cross join lateral (select public.apex_can_see_collection(p.id) as ok) v
   where p.id = p_user $$;
revoke all on function public.get_public_profile(uuid) from public;
grant execute on function public.get_public_profile(uuid) to anon, authenticated;

commit;
