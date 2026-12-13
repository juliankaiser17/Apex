-- Apex pre-release security 2/3: the app cannot write a card's rarity, XP or date. NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_prerelease_security.md. Undo: 2026-12-13_garage_insert_guard_rollback.sql.
-- Needs (live since 2026-11-28): 2026-11-28_card_corrections.sql (apex_garage_reward_lock).
--
-- Why (security audit 2026-12-13, finding B1, owner: "write them"):
--   The app saves cards with a direct `garage` upsert after record_car_scan. The reward lock (2026-11-28) keeps make,
--   model, rarity and XP on UPDATE, but a NEW card id goes through INSERT, which nothing checks: a modified app can
--   create a "mythic" card with any car, any XP and any date. That fakes cards in feed / profiles, satisfies mission
--   checks (claim_mission_reward reads garage) and, with a date before rank_legacy_before, earns legacy rank points
--   (sync_my_rank_points: up to 50 cards x 10 RP, once).
--
-- How cards are written today (useApexStore.ts, protected, unchanged):
--   * record_car_scan (security definer, runs as its owner) inserts the card with the server's rarity / XP and writes
--     its scan_receipt. The app's upsert that follows hits the existing row, so it is an UPDATE (reward lock).
--   * Only when record_car_scan failed or was skipped (offline, error, refused) does the app's upsert INSERT a new id.
--     77 of 192 cards have no receipt (written before the scan RPC worked, or by this fallback); 2 in the last 7 days.
--
-- What it does (one transaction; stops with "nothing changed" if anything is unexpected):
--   1. apex_garage_insert_guard: BEFORE INSERT on garage, for direct app writes only (roles anon / authenticated;
--      security-definer functions such as record_car_scan and the service role are not touched). A new card written by
--      the app is saved as rarity 'common', xp_earned / xp_awarded 0, scanned_at clamped to [now - 1 day, now].
--      Make, model, photo and the rest are kept (they cannot be checked here). An upsert on a card that already exists
--      is left to the UPDATE path, like the location trigger does.
--   2. apex_garage_reward_lock (UPDATE) also keeps scanned_at, so a fallback card cannot be back-dated afterwards.
-- Silent on purpose, like the reward lock: the app's save still succeeds; a value it may not set just does not stick.
-- Not changed: record_car_scan, the scan path, missions (horsepower / body style are still the app's; see the audit).
begin;

do $$
declare
  v_lock_lf_md5 constant text := '1fe54c1310e5f3bf9be4f1cc72404c42';  -- apex_garage_reward_lock of 2026-11-28 (CR removed)
  v_src text;
  v_col text;
begin
  if to_regclass('public.garage') is null then
    raise exception 'garage_insert_guard stopped, nothing changed: public.garage is missing';
  end if;
  foreach v_col in array array['id', 'user_id', 'rarity', 'xp_earned', 'xp_awarded', 'scanned_at'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'garage' and column_name = v_col) then
      raise exception 'garage_insert_guard stopped, nothing changed: garage.% is missing', v_col;
    end if;
  end loop;
  select p.prosrc into v_src from pg_proc p where p.oid = to_regprocedure('public.apex_garage_reward_lock()');
  if v_src is null then
    raise exception 'garage_insert_guard stopped, nothing changed: apply 2026-11-28_card_corrections.sql first';
  end if;
  if md5(replace(v_src, chr(13), '')) <> v_lock_lf_md5 and position('scanned_at' in v_src) = 0 then
    raise exception 'garage_insert_guard stopped, nothing changed: apex_garage_reward_lock is not the 2026-11-28 version';
  end if;
end $$;

-- 1. New cards written by the app ------------------------------------------------------------------------------------
create or replace function public.apex_garage_insert_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  -- Only direct calls from the app (PostgREST roles). Security-definer functions run as their owner and the service
  -- role is its own role, so record_car_scan, corrections and admin tools are not affected.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  -- An upsert on an existing card runs this INSERT trigger on the proposed row first; the UPDATE path (reward lock)
  -- decides what sticks there.
  if exists (select 1 from public.garage g where g.id = new.id) then
    return new;
  end if;
  new.rarity := 'common';
  new.xp_earned := 0;
  new.xp_awarded := 0;
  new.scanned_at := least(greatest(coalesce(new.scanned_at, now()), now() - interval '1 day'), now());
  return new;
end $$;
revoke all on function public.apex_garage_insert_guard() from public, anon, authenticated;
drop trigger if exists aa_apex_garage_insert_guard on public.garage;
create trigger aa_apex_garage_insert_guard
  before insert on public.garage
  for each row execute function public.apex_garage_insert_guard();

-- 2. The reward lock also keeps the card's date ----------------------------------------------------------------------
create or replace function public.apex_garage_reward_lock()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_old  jsonb := to_jsonb(old);
  v_keep jsonb;
begin
  -- Only direct calls from the app (PostgREST roles). Security-definer functions run as their owner and the service
  -- role is its own role, so record_car_scan, moderation and admin tools are not affected.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  select coalesce(jsonb_object_agg(k, v_old -> k), '{}'::jsonb) into v_keep
    from unnest(array['make', 'model', 'rarity', 'xp_earned', 'xp_awarded', 'scanned_at']) k
   where v_old ? k;
  new := jsonb_populate_record(new, v_keep);
  return new;
end $$;
revoke all on function public.apex_garage_reward_lock() from public, anon, authenticated;

comment on function public.apex_garage_insert_guard() is
  'Pre-release security 2026-12-13: a card the app inserts itself (no record_car_scan) is common, 0 XP, dated now.';

commit;
