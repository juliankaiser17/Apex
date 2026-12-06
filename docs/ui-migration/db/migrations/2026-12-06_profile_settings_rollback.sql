-- Undo 2026-12-06_profile_settings.sql: drops the garage visibility policy, the RPCs and helpers, profile_private
-- (the onboarding answers in it are deleted) and the two profiles columns (everyone's visibility goes back to public).
begin;

drop policy if exists "apex_profile_collection_visible" on public.garage;
drop function if exists public.get_public_profile(uuid);
drop function if exists public.save_profile_settings(text, boolean, text[], text);
drop function if exists public.complete_onboarding(text[], text);
drop function if exists public.apex_card_in_visible_post(uuid);
drop function if exists public.apex_can_see_collection(uuid);
drop function if exists public.apex_is_friend_of_me(uuid);
drop table if exists public.profile_private;
alter table public.profiles drop constraint if exists profiles_profile_visibility_check;
alter table public.profiles drop column if exists profile_visibility, drop column if exists hide_collection_value;

commit;
