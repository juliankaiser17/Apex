-- Apex: make record_car_scan work again (OPEN_QUESTIONS B-5, confirmed live 2026-11-20). NOT APPLIED by the app or
-- by Claude. Apply by hand in the Supabase SQL editor: docs/ui-migration/db/APPLY_record_car_scan_columns.md.
-- Undo: 2026-11-21_record_car_scan_columns_rollback.sql.
--
-- The scan RPC uses three garage columns your table does not have (image_hash in its duplicate check; xp_awarded,
-- caption, image_hash in its insert), so every call fails with 42703 and every scan is saved only by the app's
-- direct garage upsert (no server XP, no scan receipt, no ledger entry, no server duplicate check).
-- Fix without editing the RPC (it is protected, and its text is the reference in db/record_car_scan.sql): add the
-- three columns, nullable, no default. Plus one small compatibility trigger: the app reads xp_earned, the RPC writes
-- xp_awarded, so a row the RPC creates gets xp_earned = xp_awarded when xp_earned is empty.
-- Additive only: three new nullable columns, one index, one trigger and its function. One transaction.
-- Requires: 2026-11-20_location_sharing.sql (applied 2026-11-20); its trigger keeps handling coordinates.

begin;

-- 0. Stop with a clear message, nothing changed, if anything else the RPC needs is missing, or if its garage insert
--    would hit a NOT NULL column it does not fill.
do $$
declare
  missing text := '';
  c record;
  fills constant text[] := array['id','user_id','make','model','year_estimate','color','rarity','card_number','image_url',
    'horsepower','top_speed_kmh','city','country','latitude','longitude','xp_awarded','caption','image_hash'];
begin
  for c in
    select * from (values
      ('profiles','xp'), ('profiles','level'), ('profiles','total_spots'), ('profiles','rarest_find'), ('profiles','updated_at'),
      ('garage','scanned_at'),
      ('scan_receipts','user_id'), ('scan_receipts','card_id'), ('scan_receipts','make'), ('scan_receipts','model'),
      ('scan_receipts','rarity'), ('scan_receipts','xp_earned'), ('scan_receipts','client_ip'), ('scan_receipts','ai_confidence'),
      ('scan_receipts','image_hash'),
      ('economy_ledger','user_id'), ('economy_ledger','currency_type'), ('economy_ledger','amount'), ('economy_ledger','reason'),
      ('economy_ledger','reference_id'), ('economy_ledger','balance_after')
    ) as t(tbl, col)
  loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = c.tbl and column_name = c.col) then
      missing := missing || ' ' || c.tbl || '.' || c.col;
    end if;
  end loop;
  for c in
    select p.proname from (values ('record_car_scan'), ('derive_authoritative_rarity'), ('calculate_scan_xp'),
      ('get_baseline_score_from_tier'), ('get_global_baseline_prevalence'), ('calculate_level_from_xp'),
      ('get_tier_rank'), ('get_tier_from_rarity_score'), ('uuid_generate_v4')) as p(proname)
  loop
    if not exists (select 1 from pg_proc where proname = c.proname) then
      missing := missing || ' function ' || c.proname;
    end if;
  end loop;
  for c in
    select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'garage' and is_nullable = 'NO' and column_default is null
       and is_identity = 'NO' and is_generated = 'NEVER' and not (column_name = any (fills))
  loop
    missing := missing || ' garage.' || c.column_name || ' (NOT NULL, no default, not filled by the RPC)';
  end loop;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'garage'
                  and column_name = 'scanned_at' and column_default is not null) then
    missing := missing || ' garage.scanned_at default (the duplicate check needs the insert time)';
  end if;
  if to_regclass('public.spot_locations') is null then
    missing := missing || ' location_sharing migration (spot_locations)';
  end if;
  if missing <> '' then
    raise exception 'record_car_scan_columns migration stopped, nothing changed. Missing or blocking:%', missing;
  end if;
end $$;

-- 1. The three columns the RPC uses. Nullable, no default: existing rows and the app's upsert are unchanged.
alter table public.garage
  add column if not exists image_hash text,
  add column if not exists xp_awarded integer,
  add column if not exists caption    text;

-- The RPC's duplicate check: user + hash within 24 hours.
create index if not exists garage_user_image_hash_idx on public.garage (user_id, image_hash, scanned_at) where image_hash is not null;

-- 2. xp_earned (what the app reads) from xp_awarded (what the RPC writes), only when xp_earned is empty.
create or replace function public.apex_garage_xp_compat()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if NEW.xp_earned is null and NEW.xp_awarded is not null then
    NEW.xp_earned := NEW.xp_awarded;
  end if;
  return NEW;
end $$;

revoke all on function public.apex_garage_xp_compat() from public, anon, authenticated;

drop trigger if exists apex_garage_xp_compat on public.garage;
create trigger apex_garage_xp_compat
  before insert or update on public.garage
  for each row execute function public.apex_garage_xp_compat();

commit;
