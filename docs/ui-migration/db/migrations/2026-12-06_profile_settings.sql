-- Apex Update 1: profile visibility, private onboarding answers, complete_onboarding() / save_profile_settings(),
-- get_public_profile(). NOT APPLIED by the app or by Claude. Apply by hand: docs/ui-migration/db/APPLY_profile_settings.md.
-- Undo: 2026-12-06_profile_settings_rollback.sql. Needs: 2026-12-06_ranks.sql, 2026-11-27_moderation.sql (live).
--
-- Owner decisions (2026-12-06, step 2 a / decision 9), with one change explained here:
--   * Visibility is a NEW column profiles.profile_visibility (public | friends | private, default public), NOT
--     default_privacy_level. Checked before building: default_privacy_level is the per-card photo / location privacy
--     (values public_blurred | friends_only | approximate_only | no_hunt_private, src/utils/privacyPipeline.ts), and
--     useApexStore sets it to 'no_hunt_private' whenever hunts are switched off. Reusing it would make every user with
--     hunts off "private" overnight. Flagged in the Update 1 report for the owner.
--   * hide_collection_value (bool, default false) on profiles. The collection value is computed in the app from the
--     cards, so for a PUBLIC profile this flag is honoured by the app; a private / friends-only profile hides the cards
--     themselves (below), so the value cannot be computed by strangers.
--   * interests, spotting_frequency, onboarding_completed_at are PRIVATE. They live in a new own-row table
--     profile_private, not on profiles: every column of profiles is readable by everyone today (checked live: the
--     L6 column-privilege step 2026-11-22_profile_columns.sql is NOT applied), so a column there would be public.
--   * The app writes these only through complete_onboarding() and save_profile_settings() (the profile guard keeps
--     every other column unchanged for direct app writes, including the two new ones).
--   * Private / friends-only profiles hide the collection: a RESTRICTIVE policy on garage lets a stranger see a card
--     only when the owner is public, or friends-only and they are friends, or the card is in a post the viewer can
--     see (so feed posts keep their car). Owner and admins always see it.
--   * get_public_profile(uid): username, display name, avatar and rank always (unless blocked); level, XP, spots,
--     rarest find and the collection-value flag only when the collection is visible to the caller.
--     TODO (Profile tab task, owner 2026-12-06): profiles.level / xp / total_spots / rarest_find stay readable by a
--     direct select on profiles. First switch the app to get_public_profile() for other users, then a column-privilege
--     migration (like 2026-11-22_profile_columns.sql) locks those four. Not done here.
begin;

do $$
begin
  if to_regprocedure('public.apex_blocked_with_me(uuid)') is null or to_regprocedure('public.apex_is_admin()') is null then
    raise exception 'profile_settings stopped, nothing changed: apply 2026-11-27_moderation.sql first';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles'
                  and column_name = 'rank_tier') then
    raise exception 'profile_settings stopped, nothing changed: apply 2026-12-06_ranks.sql first';
  end if;
end $$;

-- 1. Public settings on profiles ---------------------------------------------------------------------------------------
alter table public.profiles
  add column if not exists profile_visibility    text not null default 'public',
  add column if not exists hide_collection_value boolean not null default false;
alter table public.profiles drop constraint if exists profiles_profile_visibility_check;
alter table public.profiles add constraint profiles_profile_visibility_check
  check (profile_visibility in ('public', 'friends', 'private'));
-- Public columns. Explicit, so they stay readable if 2026-11-22_profile_columns.sql (column-level SELECT) was applied
-- first; with today's table-level SELECT this changes nothing.
grant select (profile_visibility, hide_collection_value) on public.profiles to anon, authenticated;

-- 2. Private answers (own row read; written only by the functions below) ----------------------------------------------
create table if not exists public.profile_private (
  user_id                 uuid primary key references public.profiles (id) on delete cascade,
  interests               text[] not null default '{}'
    check (interests <@ array['hunting', 'collecting', 'competing', 'friends', 'crowns']::text[]
           and cardinality(interests) <= 5),
  spotting_frequency      text check (spotting_frequency is null
                                      or spotting_frequency in ('daily', 'few_per_week', 'weekends', 'whenever')),
  onboarding_completed_at timestamptz,
  updated_at              timestamptz not null default now()
);
alter table public.profile_private enable row level security;
revoke all on public.profile_private from anon, authenticated;
grant select on public.profile_private to authenticated;
drop policy if exists "apex_profile_private_own_read" on public.profile_private;
create policy "apex_profile_private_own_read" on public.profile_private
  for select to authenticated using (user_id = auth.uid());

-- 3. Who may see whose collection --------------------------------------------------------------------------------------
-- Accepted friendship with the caller (friend_requests, either direction).
create or replace function public.apex_is_friend_of_me(p_other uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select auth.uid() is not null and p_other is not null and exists (
    select 1 from public.friend_requests f
     where f.status = 'accepted'
       and ((f.sender_id = auth.uid() and f.receiver_id = p_other) or (f.sender_id = p_other and f.receiver_id = auth.uid()))) $$;
revoke all on function public.apex_is_friend_of_me(uuid) from public;
grant execute on function public.apex_is_friend_of_me(uuid) to anon, authenticated;

-- The owner's collection (cards, stats) is visible to the caller. Blocks are handled by their own policies.
create or replace function public.apex_can_see_collection(p_owner uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select p_owner is not null and (
       p_owner = auth.uid()
    or public.apex_is_admin()
    or exists (select 1 from public.profiles p where p.id = p_owner
                 and (p.profile_visibility = 'public'
                      or (p.profile_visibility = 'friends' and public.apex_is_friend_of_me(p_owner))))) $$;
revoke all on function public.apex_can_see_collection(uuid) from public;
grant execute on function public.apex_can_see_collection(uuid) to anon, authenticated;

-- A card stays visible when it is in a post the caller can see (same rules as the posts policies).
create or replace function public.apex_card_in_visible_post(p_card uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select exists (
    select 1 from public.posts p
     where p.car_id = p_card and p.hidden_at is null
       and (p.visibility = 'public' or p.user_id = auth.uid() or public.apex_is_friend_of_me(p.user_id))) $$;
revoke all on function public.apex_card_in_visible_post(uuid) from public;
grant execute on function public.apex_card_in_visible_post(uuid) to anon, authenticated;

drop policy if exists "apex_profile_collection_visible" on public.garage;
create policy "apex_profile_collection_visible" on public.garage as restrictive for select
  using (public.apex_can_see_collection(user_id) or public.apex_card_in_visible_post(id));

-- 4. RPCs the app calls ----------------------------------------------------------------------------------------------
create or replace function public.complete_onboarding(p_interests text[], p_spotting_frequency text)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_me  uuid := auth.uid();
  v_int text[];
  v_at  timestamptz;
begin
  if v_me is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_me) then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_int from unnest(coalesce(p_interests, '{}')) as x;
  if not (v_int <@ array['hunting', 'collecting', 'competing', 'friends', 'crowns']::text[]) then
    raise exception 'invalid_interest' using errcode = '22023';
  end if;
  if p_spotting_frequency is not null and p_spotting_frequency not in ('daily', 'few_per_week', 'weekends', 'whenever') then
    raise exception 'invalid_spotting_frequency' using errcode = '22023';
  end if;
  insert into public.profile_private as pp (user_id, interests, spotting_frequency, onboarding_completed_at, updated_at)
  values (v_me, v_int, p_spotting_frequency, now(), now())
  on conflict (user_id) do update
    set interests = excluded.interests,
        spotting_frequency = excluded.spotting_frequency,
        onboarding_completed_at = coalesce(pp.onboarding_completed_at, excluded.onboarding_completed_at), -- first time only
        updated_at = now()
  returning onboarding_completed_at into v_at;
  return jsonb_build_object('ok', true, 'onboarding_completed_at', v_at);
end $$;
revoke all on function public.complete_onboarding(text[], text) from public, anon;
grant execute on function public.complete_onboarding(text[], text) to authenticated;

-- Every argument is optional: null = leave as it is.
create or replace function public.save_profile_settings(
  p_profile_visibility    text    default null,
  p_hide_collection_value boolean default null,
  p_interests             text[]  default null,
  p_spotting_frequency    text    default null)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_me  uuid := auth.uid();
  v_int text[];
begin
  if v_me is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_me) then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
  if p_profile_visibility is not null and p_profile_visibility not in ('public', 'friends', 'private') then
    raise exception 'invalid_visibility' using errcode = '22023';
  end if;
  if p_spotting_frequency is not null and p_spotting_frequency not in ('daily', 'few_per_week', 'weekends', 'whenever') then
    raise exception 'invalid_spotting_frequency' using errcode = '22023';
  end if;
  if p_interests is not null then
    select coalesce(array_agg(distinct x order by x), '{}') into v_int from unnest(p_interests) as x;
    if not (v_int <@ array['hunting', 'collecting', 'competing', 'friends', 'crowns']::text[]) then
      raise exception 'invalid_interest' using errcode = '22023';
    end if;
  end if;

  if p_profile_visibility is not null or p_hide_collection_value is not null then
    update public.profiles
       set profile_visibility = coalesce(p_profile_visibility, profile_visibility),
           hide_collection_value = coalesce(p_hide_collection_value, hide_collection_value),
           updated_at = timezone('utc'::text, now())
     where id = v_me;
  end if;
  if p_interests is not null or p_spotting_frequency is not null then
    insert into public.profile_private as pp (user_id, interests, spotting_frequency, updated_at)
    values (v_me, coalesce(v_int, '{}'), p_spotting_frequency, now())
    on conflict (user_id) do update
      set interests = coalesce(v_int, pp.interests),
          spotting_frequency = coalesce(p_spotting_frequency, pp.spotting_frequency),
          updated_at = now();
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.save_profile_settings(text, boolean, text[], text) from public, anon;
grant execute on function public.save_profile_settings(text, boolean, text[], text) to authenticated;

-- Someone's profile as the caller may see it. Null when it does not exist or a block stands between the two.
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
