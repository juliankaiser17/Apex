-- Apex Update 1: feed filter preferences, one row per user. NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_feed_preferences.md. Undo: 2026-12-06_feed_preferences_rollback.sql.
--
-- Owner-only RLS: a user reads, creates, changes and deletes only their own row; anon has no access.
-- scope / time_window / sort: the feed filter UI is not built yet and names no values, so they are checked only as
-- short lowercase tokens (a-z, 0-9, _; 1-24 chars). Defaults: everyone / 7d / latest.
-- TODO (feed filters phase): replace the token checks with the final value lists.
begin;

create table if not exists public.feed_preferences (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  scope            text not null default 'everyone' check (scope ~ '^[a-z0-9_]{1,24}$'),
  time_window      text not null default '7d'       check (time_window ~ '^[a-z0-9_]{1,24}$'),
  sort             text not null default 'latest'   check (sort ~ '^[a-z0-9_]{1,24}$'),
  verified_only    boolean not null default false,
  crown_takes_only boolean not null default false,
  updated_at       timestamptz not null default now()
);
alter table public.feed_preferences enable row level security;
revoke all on public.feed_preferences from anon, authenticated;
grant select, insert, update, delete on public.feed_preferences to authenticated;

drop policy if exists "apex_feed_prefs_own_select" on public.feed_preferences;
create policy "apex_feed_prefs_own_select" on public.feed_preferences for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "apex_feed_prefs_own_insert" on public.feed_preferences;
create policy "apex_feed_prefs_own_insert" on public.feed_preferences for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "apex_feed_prefs_own_update" on public.feed_preferences;
create policy "apex_feed_prefs_own_update" on public.feed_preferences for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "apex_feed_prefs_own_delete" on public.feed_preferences;
create policy "apex_feed_prefs_own_delete" on public.feed_preferences for delete to authenticated
  using (user_id = auth.uid());

create or replace function public.apex_feed_prefs_touch()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.apex_feed_prefs_touch() from public, anon, authenticated;
drop trigger if exists apex_feed_prefs_touch on public.feed_preferences;
create trigger apex_feed_prefs_touch before insert or update on public.feed_preferences
  for each row execute function public.apex_feed_prefs_touch();

commit;
