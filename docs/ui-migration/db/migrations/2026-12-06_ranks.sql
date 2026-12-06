-- Apex Update 1: rank seasons, rank definitions and the cached rank columns on profiles.
-- NOT APPLIED by the app or by Claude. Apply by hand: docs/ui-migration/db/APPLY_ranks.md.
-- Undo: 2026-12-06_ranks_rollback.sql.
--
-- NOT IN THIS FILE: Rank Points in economy_ledger and award_rank_points() are in 2026-12-06_rank_points.sql (the live
-- economy_ledger_currency_type_check allows only 'xp' / 'coins'; the owner approved widening it, 2026-12-06, in that
-- separate file). Without it nothing writes rank / rank_tier / rank_points; they stay at their defaults.
-- TODO: season reset (end the current season, start the next, reset cached rank) is not built.
--
-- What it adds (additive; one transaction):
--   * rank_seasons: id, name, starts_at, ends_at, is_current (at most one current: partial unique index).
--     Seeds "Season 1" from the moment this is applied to 3 months later, as the current season.
--   * rank_definitions: 8 ranks (Rookie, Spotter, Hunter, Tracker, Ace, Elite, Legend, Apex), tiers 3 -> 2 -> 1
--     (3 is the entry tier of a rank; Apex has tier 1 only), min_points, sort_order (1 = lowest).
--     TODO-tune: every min_points below is a PLACEHOLDER, not a balanced number.
--   * profiles: rank_season_id, rank, rank_tier, rank_points (cached; the ledger will be the source of truth).
--     The profile guard (apex_profile_guard) already keeps every column outside its allowlist unchanged for direct
--     app writes, so the app cannot set its own rank; only security-definer functions / the service role can.
--   Both tables can be read by everyone (anon too: the rank ladder is public); nobody can write them through the API.
begin;

-- 1. Seasons ---------------------------------------------------------------------------------------------------------
create table if not exists public.rank_seasons (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (length(btrim(name)) between 1 and 64),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  constraint rank_seasons_dates_check check (ends_at > starts_at)
);
create unique index if not exists rank_seasons_one_current on public.rank_seasons (is_current) where is_current;
alter table public.rank_seasons enable row level security;
revoke all on public.rank_seasons from anon, authenticated;
grant select on public.rank_seasons to anon, authenticated;
drop policy if exists "apex_rank_seasons_read" on public.rank_seasons;
create policy "apex_rank_seasons_read" on public.rank_seasons for select to anon, authenticated using (true);

insert into public.rank_seasons (name, starts_at, ends_at, is_current)
select 'Season 1', now(), now() + interval '3 months', not exists (select 1 from public.rank_seasons where is_current)
 where not exists (select 1 from public.rank_seasons where name = 'Season 1');

-- 2. Rank ladder -----------------------------------------------------------------------------------------------------
create table if not exists public.rank_definitions (
  rank       text not null check (rank in ('Rookie', 'Spotter', 'Hunter', 'Tracker', 'Ace', 'Elite', 'Legend', 'Apex')),
  tier       smallint not null check (tier between 1 and 3),
  min_points integer not null check (min_points >= 0),
  sort_order integer not null unique,
  primary key (rank, tier),
  constraint rank_definitions_apex_single_tier check (rank <> 'Apex' or tier = 1)
);
comment on table public.rank_definitions is 'TODO-tune: min_points are placeholders (Update 1, 2026-12-06).';
alter table public.rank_definitions enable row level security;
revoke all on public.rank_definitions from anon, authenticated;
grant select on public.rank_definitions to anon, authenticated;
drop policy if exists "apex_rank_definitions_read" on public.rank_definitions;
create policy "apex_rank_definitions_read" on public.rank_definitions for select to anon, authenticated using (true);

-- TODO-tune: placeholder thresholds
insert into public.rank_definitions (rank, tier, min_points, sort_order) values
  ('Rookie',  3,     0,  1), ('Rookie',  2,   100,  2), ('Rookie',  1,   250,  3),
  ('Spotter', 3,   500,  4), ('Spotter', 2,   800,  5), ('Spotter', 1,  1200,  6),
  ('Hunter',  3,  1700,  7), ('Hunter',  2,  2300,  8), ('Hunter',  1,  3000,  9),
  ('Tracker', 3,  3800, 10), ('Tracker', 2,  4700, 11), ('Tracker', 1,  5700, 12),
  ('Ace',     3,  6800, 13), ('Ace',     2,  8000, 14), ('Ace',     1,  9300, 15),
  ('Elite',   3, 10700, 16), ('Elite',   2, 12200, 17), ('Elite',   1, 13800, 18),
  ('Legend',  3, 15500, 19), ('Legend',  2, 17300, 20), ('Legend',  1, 19200, 21),
  ('Apex',    1, 21000, 22)
on conflict (rank, tier) do nothing;

-- The rank for a point total (highest definition whose min_points is reached). For award_rank_points later.
create or replace function public.apex_rank_for_points(p_points integer)
returns table (rank text, tier smallint)
language sql
stable
set search_path = public, pg_temp
as $$
  select d.rank, d.tier from public.rank_definitions d
   where d.min_points <= greatest(coalesce(p_points, 0), 0)
   order by d.sort_order desc limit 1
$$;
grant execute on function public.apex_rank_for_points(integer) to anon, authenticated, service_role;

-- 3. Cached rank on profiles (server-written only; readable like the other public profile columns) -------------------
alter table public.profiles
  add column if not exists rank_season_id uuid references public.rank_seasons (id) on delete set null,
  add column if not exists rank           text,
  add column if not exists rank_tier      smallint,
  add column if not exists rank_points    integer not null default 0;
alter table public.profiles drop constraint if exists profiles_rank_definition_fkey;
alter table public.profiles add constraint profiles_rank_definition_fkey
  foreign key (rank, rank_tier) references public.rank_definitions (rank, tier);
alter table public.profiles drop constraint if exists profiles_rank_points_check;
alter table public.profiles add constraint profiles_rank_points_check check (rank_points >= 0);
-- Public columns. Explicit, so they stay readable if 2026-11-22_profile_columns.sql (column-level SELECT) was applied
-- first; with today's table-level SELECT this changes nothing.
grant select (rank_season_id, rank, rank_tier, rank_points) on public.profiles to anon, authenticated;

commit;
