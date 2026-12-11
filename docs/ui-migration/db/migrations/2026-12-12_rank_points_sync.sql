-- Apex Update 1: rank points for spots, through one sync function. NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_rank_points_sync.md. Undo: 2026-12-12_rank_points_sync_rollback.sql.
-- Needs (all live since 2026-12-10): 2026-12-06_ranks.sql, 2026-12-06_rank_points.sql, 2026-12-06_profile_settings.sql.
--
-- Owner decisions (2026-12-11, Profile + ranks plan):
--   * Award path: a sync function the app calls (on open, on resume, after each scan). No change to record_car_scan
--     or anything else in the scan path: it only READS scan_receipts / garage and writes through award_rank_points().
--   * Rarity comes from scan_receipts.rarity (decided by the server when the card is minted), never from the app.
--   * Old spots count once: the first sync awards every past receipt.
--   * Same make + model on the same UTC day: the first 3 score, the 4th and later 0 (deterministic order:
--     created_at, then card id).
--   * Pre-B-5 cards (garage cards with no scan_receipt, written by the app's direct fallback before the scan RPC
--     worked): one-time flat 10 RP each (common rate, never their client-set rarity), at most 50 per user, key
--     legacy:<card id>. Only cards with scanned_at before apex_settings.rank_legacy_before (set once, when this file is
--     first applied, to the first receipt's time), so a card written by the fallback later never counts.
--     The cap is counted on the ledger, so deleting legacy cards never lets more in. Worst case: 500 RP once.
--   * Thresholds replace the TODO placeholders. Tunable in rank_definitions; review after ~3 weeks of Season 1.
--
-- What it does (one transaction; stops with "nothing changed" if anything is unexpected):
--   1. rank_point_rules (key, value, label, sort_order): every number the sync uses, readable by everyone, so the app's
--      "How to earn" shows the same numbers the server pays.
--   2. rank_definitions: new thresholds; cached profiles.rank / rank_tier recomputed for profiles that have one.
--   3. apex_settings.rank_legacy_before (kept on re-apply).
--   4. apex_rank_model_slug(make, model): the same slug record_car_scan uses for its canonical id.
--   5. sync_my_rank_points(): the caller only (auth.uid()); awards missing spot: / first_model: / legacy: keys through
--      award_rank_points(); returns rank, points, season and what was awarded. Granted to authenticated only.
--   6. get_public_profile(): adds rank_points (already a public column). Everything else unchanged.
begin;

do $$
declare
  v_old constant text := 'cba71fc5df8b0c30f23dbb05cd031ab6';  -- get_public_profile as in 2026-12-06_profile_settings.sql
  v_new constant text := 'fb7f75065b939a742c93834d7388cfb8';
  v_md5 text;
  v_col text;
begin
  if to_regprocedure('public.award_rank_points(uuid,integer,text,text)') is null
     or to_regprocedure('public.apex_rank_for_points(integer)') is null
     or to_regclass('public.rank_definitions') is null or to_regclass('public.rank_seasons') is null
     or to_regclass('public.apex_settings') is null or to_regclass('public.scan_receipts') is null
     or to_regprocedure('public.get_public_profile(uuid)') is null then
    raise exception 'rank_points_sync stopped, nothing changed: apply ranks, rank_points and profile_settings first';
  end if;
  foreach v_col in array array['user_id', 'card_id', 'make', 'model', 'rarity', 'created_at'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'scan_receipts' and column_name = v_col) then
      raise exception 'rank_points_sync stopped, nothing changed: scan_receipts.% is missing', v_col;
    end if;
  end loop;
  foreach v_col in array array['id', 'user_id', 'scanned_at'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'garage' and column_name = v_col) then
      raise exception 'rank_points_sync stopped, nothing changed: garage.% is missing', v_col;
    end if;
  end loop;
  if (select count(*) from public.rank_seasons where is_current) <> 1 then
    raise exception 'rank_points_sync stopped, nothing changed: there must be exactly one current season';
  end if;
  select md5(replace(prosrc, E'\r', '')) into v_md5 from pg_proc where oid = 'public.get_public_profile(uuid)'::regprocedure;
  if v_md5 not in (v_old, v_new) then
    raise exception 'rank_points_sync stopped, nothing changed: get_public_profile is not the expected version (md5 %)', v_md5;
  end if;
end $$;

-- 1. The rules -----------------------------------------------------------------------------------------------------
create table if not exists public.rank_point_rules (
  key        text primary key check (key ~ '^[a-z_]{1,40}$'),
  value      integer not null check (value between 0 and 10000),
  label      text not null check (length(btrim(label)) between 1 and 80),
  sort_order integer not null
);
comment on table public.rank_point_rules is 'Rank points per event and the sync limits (Update 1, 2026-12-12). Tunable.';
alter table public.rank_point_rules enable row level security;
revoke all on public.rank_point_rules from anon, authenticated;
grant select on public.rank_point_rules to anon, authenticated;
drop policy if exists "apex_rank_point_rules_read" on public.rank_point_rules;
create policy "apex_rank_point_rules_read" on public.rank_point_rules for select to anon, authenticated using (true);

insert into public.rank_point_rules (key, value, label, sort_order) values
  ('spot_common',        10, 'Common spot',                                  1),
  ('spot_uncommon',      15, 'Uncommon spot',                                2),
  ('spot_rare',          25, 'Rare spot',                                    3),
  ('spot_epic',          50, 'Epic spot',                                    4),
  ('spot_legendary',    120, 'Legendary spot',                               5),
  ('spot_mythic',       300, 'Mythic spot',                                  6),
  ('first_model',        20, 'First of a model in your collection',          7),
  ('same_model_per_day',  3, 'Spots of one model per day that score',        8),
  ('legacy_card',        10, 'Card from before ranked scans (one time)',     9),
  ('legacy_card_cap',    50, 'Most cards from before ranked scans',         10)
on conflict (key) do nothing;

-- 2. Thresholds (replace the 2026-12-06 placeholders) -----------------------------------------------------------------
update public.rank_definitions d set min_points = v.min_points
  from (values
    ('Rookie', 3, 0), ('Rookie', 2, 100), ('Rookie', 1, 250),
    ('Spotter', 3, 450), ('Spotter', 2, 700), ('Spotter', 1, 1000),
    ('Hunter', 3, 1400), ('Hunter', 2, 1900), ('Hunter', 1, 2500),
    ('Tracker', 3, 3200), ('Tracker', 2, 4000), ('Tracker', 1, 5000),
    ('Ace', 3, 6200), ('Ace', 2, 7600), ('Ace', 1, 9200),
    ('Elite', 3, 11000), ('Elite', 2, 13000), ('Elite', 1, 15500),
    ('Legend', 3, 18500), ('Legend', 2, 22000), ('Legend', 1, 26000),
    ('Apex', 1, 30000)
  ) as v(rank, tier, min_points)
 where d.rank = v.rank and d.tier = v.tier;
comment on table public.rank_definitions is
  'Thresholds set 2026-12-12 (rank_points_sync). Tunable; review after ~3 weeks of Season 1 data.';

update public.profiles p set rank = r.rank, rank_tier = r.tier
  from public.profiles q cross join lateral public.apex_rank_for_points(q.rank_points) r
 where q.id = p.id and p.rank is not null
   and (p.rank is distinct from r.rank or p.rank_tier is distinct from r.tier);

-- 3. Legacy cut-off: set once, the first receipt's time (or now if none) -------------------------------------------
insert into public.apex_settings (key, value)
select 'rank_legacy_before', coalesce((select min(created_at) from public.scan_receipts), now())::text
on conflict (key) do nothing;

-- 4. Model slug (the same expression record_car_scan uses for its canonical id) -------------------------------------
create or replace function public.apex_rank_model_slug(p_make text, p_model text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select left(lower(regexp_replace(trim(coalesce(p_make, '') || '-' || coalesce(p_model, '')), '[^a-zA-Z0-9]+', '-', 'g')), 100)
$$;
revoke all on function public.apex_rank_model_slug(text, text) from public;

-- 5. The sync ------------------------------------------------------------------------------------------------------
create or replace function public.sync_my_rank_points()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_user       uuid := auth.uid();
  v_rules      jsonb;
  v_per_day    integer;
  v_first      integer;
  v_legacy     integer;
  v_cap        integer;
  v_before     timestamptz;
  v_old_rank   text;
  v_old_tier   smallint;
  v_left       integer;
  v_points     integer;
  v_res        jsonb;
  v_awarded    jsonb := '[]'::jsonb;
  v_prof       record;
  r            record;
begin
  if v_user is null then
    raise exception 'sync_my_rank_points: sign in first' using errcode = '42501';
  end if;

  -- one sync at a time per user (open and resume can overlap)
  select rank, rank_tier into v_old_rank, v_old_tier from public.profiles where id = v_user for update;
  if not found then
    raise exception 'sync_my_rank_points: profile not found' using errcode = 'P0002';
  end if;

  select jsonb_object_agg(key, value) into v_rules from public.rank_point_rules;
  v_per_day := (v_rules ->> 'same_model_per_day')::integer;
  v_first   := (v_rules ->> 'first_model')::integer;
  v_legacy  := (v_rules ->> 'legacy_card')::integer;
  v_cap     := (v_rules ->> 'legacy_card_cap')::integer;
  if v_per_day is null or v_first is null or v_legacy is null or v_cap is null or (v_rules ->> 'spot_common') is null then
    raise exception 'sync_my_rank_points: rank_point_rules is incomplete' using errcode = '22023';
  end if;
  select value::timestamptz into v_before from public.apex_settings where key = 'rank_legacy_before';

  -- spots: every receipt of this user, in a fixed order
  for r in
    select x.card_key, x.rarity, x.slug, x.n_day, x.first_of_model
      from (select rc.card_id::text as card_key,
                   lower(coalesce(nullif(btrim(rc.rarity), ''), 'common')) as rarity,
                   public.apex_rank_model_slug(rc.make, rc.model) as slug,
                   row_number() over (partition by public.apex_rank_model_slug(rc.make, rc.model),
                                                   (rc.created_at at time zone 'utc')::date
                                      order by rc.created_at, rc.card_id::text) as n_day,
                   row_number() over (partition by public.apex_rank_model_slug(rc.make, rc.model)
                                      order by rc.created_at, rc.card_id::text) = 1 as first_of_model,
                   rc.created_at
              from public.scan_receipts rc
             where rc.user_id = v_user and rc.card_id is not null) x
     order by x.created_at, x.card_key
  loop
    if r.n_day <= v_per_day and not exists (
         select 1 from public.economy_ledger l where l.user_id = v_user and l.currency_type = 'rank_points'
            and l.idempotency_key = 'spot:' || r.card_key) then
      v_points := coalesce((v_rules ->> ('spot_' || r.rarity))::integer, (v_rules ->> 'spot_common')::integer);
      if v_points > 0 then
        v_res := public.award_rank_points(v_user, v_points, 'spot', 'spot:' || r.card_key);
        if v_res ->> 'status' = 'awarded' then
          v_awarded := v_awarded || jsonb_build_object('card_id', r.card_key, 'reason', 'spot', 'points', v_points);
        end if;
      end if;
    end if;
    if r.first_of_model and r.slug <> '' and v_first > 0 and not exists (
         select 1 from public.economy_ledger l where l.user_id = v_user and l.currency_type = 'rank_points'
            and l.idempotency_key = 'first_model:' || r.slug) then
      v_res := public.award_rank_points(v_user, v_first, 'first_model', 'first_model:' || r.slug);
      if v_res ->> 'status' = 'awarded' then
        v_awarded := v_awarded || jsonb_build_object('card_id', r.card_key, 'reason', 'first_model', 'points', v_first);
      end if;
    end if;
  end loop;

  -- pre-B-5 cards: no receipt, scanned before the cut-off, at most legacy_card_cap per user (counted on the ledger)
  if v_before is not null and v_legacy > 0 then
    select v_cap - count(*) into v_left from public.economy_ledger l
     where l.user_id = v_user and l.currency_type = 'rank_points' and l.idempotency_key like 'legacy:%';
    if v_left > 0 then
      for r in
        select g.id::text as card_key
          from public.garage g
         where g.user_id = v_user and g.scanned_at < v_before
           and not exists (select 1 from public.scan_receipts rc where rc.card_id::text = g.id::text)
           and not exists (select 1 from public.economy_ledger l where l.user_id = v_user
                             and l.currency_type = 'rank_points' and l.idempotency_key = 'legacy:' || g.id::text)
         order by g.scanned_at, g.id
         limit v_left
      loop
        v_res := public.award_rank_points(v_user, v_legacy, 'legacy_card', 'legacy:' || r.card_key);
        if v_res ->> 'status' = 'awarded' then
          v_awarded := v_awarded || jsonb_build_object('card_id', r.card_key, 'reason', 'legacy_card', 'points', v_legacy);
        end if;
      end loop;
    end if;
  end if;

  select p.rank_points, p.rank, p.rank_tier into v_prof from public.profiles p where p.id = v_user;
  return jsonb_build_object(
    'rank_points', coalesce(v_prof.rank_points, 0),
    'rank', v_prof.rank,
    'rank_tier', v_prof.rank_tier,
    'rank_changed', (v_prof.rank is distinct from v_old_rank or v_prof.rank_tier is distinct from v_old_tier),
    'awarded', v_awarded,
    'season', (select jsonb_build_object('id', s.id, 'name', s.name, 'starts_at', s.starts_at, 'ends_at', s.ends_at)
                 from public.rank_seasons s where s.is_current));
end
$$;
revoke all on function public.sync_my_rank_points() from public, anon;
grant execute on function public.sync_my_rank_points() to authenticated;

-- 6. get_public_profile(): + rank_points (body otherwise as in 2026-12-06_profile_settings.sql) -----------------------
create or replace function public.get_public_profile(p_user uuid)
returns jsonb language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select case when p.id is null or public.apex_blocked_with_me(p.id) then null else
    jsonb_build_object(
      'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
      'rank', p.rank, 'rank_tier', p.rank_tier, 'rank_points', p.rank_points, 'profile_visibility', p.profile_visibility,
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
