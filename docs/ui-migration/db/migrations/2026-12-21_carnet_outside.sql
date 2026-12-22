-- Window 10 (D59, DECISIONS D64): CarNET cards for cars outside the Apex catalogue. NOT APPLIED by the app or by
-- Claude. Apply by hand: docs/ui-migration/db/APPLY_carnet_outside.md. Undo: 2026-12-21_carnet_outside_rollback.sql.
-- Needs: 2026-12-14_carnet_budget.sql (window 9, carnet_answers) and the live record_car_scan with the 2026-12-06
-- uuid fix. Rules approved by the owner on 2026-12-20 (proposals/PROTECTED_WINDOW_10.md, "Owner answers" and
-- "Final rarities under the 2026-12-20 rules").
--
-- What it adds (server only: RLS on, no policies, no grants to anon / authenticated):
--   1. make_rarity_tiers (113 makes) and model_rarity_overrides (13 approved rows + 1 spelling row, see below).
--   2. apex_norm_name / apex_norm_make: the same normalisation as normName / normMake in src/api/carnet/carnetMapping.ts.
--   3. apex_outside_rarity(make, model, years): override (final, no bump) > derive_authoritative_rarity if not common,
--      + classic bump > make tier + classic bump > common. Bump: +1 if the generation ended before 1995, +2 if before
--      1975; a generation still built ("2018-") gets none. Capped at legendary (mythic stays catalogue-only).
--   4. carnet_answers keeps outside answers too (mapped_canonical_id null), written by carnet_record_outside, which
--      /api/analyze calls only after the make check; it returns the card's rarity.
--   5. carnet_count_path also counts 'outside' (a subset of 'fallback': CarNET's outside answer was used).
--   6. carnet_unmapped_weekly: outside answers whose make is not in make_rarity_tiers, by week (they get common).
--   6b. garage.recognition_source ('carnet' | 'pipeline' | 'ai_guess') and garage.in_catalogue, written only by
--      record_car_scan (owner, 2026-12-21: the card back still says CarNET after a restart). The app cannot set or
--      change them (trigger apex_garage_source_lock); old cards keep null (unknown).
--   7. PROTECTED (guard-lift window, owner OK 2026-12-21): record_car_scan gets one branch (4b) that takes the rarity of
--      a server-confirmed outside answer for this photo, and saves the card's recognition source (4c, written with the
--      card). Everything else in record_car_scan is the live text, unchanged.
--
-- Self-check (step 8, before commit): the approved final-rarities table is computed with the live
-- derive_authoritative_rarity. If any row differs, the migration stops with "nothing changed". The live text of
-- derive_authoritative_rarity is not in the repository; the PGlite test uses a stand-in.
begin;

-- 0. Stop with a clear message, nothing changed, if what this needs is missing.
do $$
declare
  missing text := '';
begin
  if to_regclass('public.carnet_answers') is null then missing := missing || ' carnet_answers (2026-12-14_carnet_budget.sql)'; end if;
  if to_regprocedure('public.derive_authoritative_rarity(text,text,text,double precision)') is null then
    missing := missing || ' function derive_authoritative_rarity(text,text,text,double precision)';
  end if;
  if to_regprocedure('public.carnet_count_path(text,integer)') is null then missing := missing || ' function carnet_count_path'; end if;
  if to_regclass('public.garage') is null then missing := missing || ' table garage'; end if;
  if missing <> '' then
    raise exception 'carnet_outside migration stopped, nothing changed. Missing:%', missing;
  end if;
end $$;

-- 1. Normalisation (= normName / normMake in carnetMapping.ts) ------------------------------------------------------
create or replace function public.apex_norm_name(p text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(p, '')),
      'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőřśšşșťțùúûüūůűųýÿžźż',
      'aaaaaaaaacccddeeeeeeeeiiiiiilnnnooooooooorsssssttuuuuuuuuyyzzz'),
    '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function public.apex_norm_make(p text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case n when 'mercedes' then 'mercedes benz' when 'mercedes amg' then 'mercedes benz'
                when 'vw' then 'volkswagen' when 'rolls' then 'rolls royce' else n end
    from (select public.apex_norm_name(p) as n) s
$$;

-- CarNET "years": '1961-1968', '2018-', '2016 - Now', '1968–1976'. First year, last year (null = still built).
create or replace function public.apex_years_first(p text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select (regexp_match(coalesce(p, ''), '(\d{4})'))[1]::integer
$$;

create or replace function public.apex_years_last(p text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case
    when m[2] is not null then m[2]::integer                                  -- '1961-1968'
    when m[1] is null then null                                               -- no year at all
    when coalesce(p, '') ~* '(now|present|[-–—]\s*$)' then null               -- '2018-', '2016 - Now': still built
    else m[1]::integer                                                        -- a single year: that year
  end
  from (select regexp_match(coalesce(p, ''), '(\d{4})(?:\D+(\d{4}))?') as m) s
$$;

-- 2. Seed tables ----------------------------------------------------------------------------------------------------
create table if not exists public.make_rarity_tiers (
  make       text primary key check (make = public.apex_norm_make(make) and make <> ''),
  rarity     text not null check (rarity in ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  updated_at timestamptz not null default now()
);
alter table public.make_rarity_tiers enable row level security;
revoke all on public.make_rarity_tiers from public, anon, authenticated;
grant all on public.make_rarity_tiers to service_role;

create table if not exists public.model_rarity_overrides (
  id         bigint generated always as identity primary key,
  make       text not null check (make = public.apex_norm_make(make) and make <> ''),
  model      text not null check (model = public.apex_norm_name(model) and model <> ''),
  year_from  integer check (year_from between 1885 and 2100),
  year_to    integer check (year_to between 1885 and 2100),
  rarity     text not null check (rarity in ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  note       text,
  updated_at timestamptz not null default now(),
  check (year_from is null or year_to is null or year_from <= year_to),
  unique (make, model, year_from, year_to)
);
-- one "any years" row per make + model (a plain unique would let nulls repeat)
create unique index if not exists model_rarity_overrides_any_years
  on public.model_rarity_overrides (make, model) where year_from is null and year_to is null;
alter table public.model_rarity_overrides enable row level security;
revoke all on public.model_rarity_overrides from public, anon, authenticated;
grant all on public.model_rarity_overrides to service_role;

insert into public.make_rarity_tiers (make, rarity)
select public.apex_norm_make(m), t from (values
  -- common (mass market)
  ('Toyota','common'),('Honda','common'),('Nissan','common'),('Hyundai','common'),('Kia','common'),('Suzuki','common'),
  ('Maruti','common'),('Maruti Suzuki','common'),('Tata','common'),('Mahindra','common'),('Renault','common'),
  ('Dacia','common'),('Peugeot','common'),('Citroën','common'),('Opel','common'),('Vauxhall','common'),('Ford','common'),
  ('Chevrolet','common'),('Volkswagen','common'),('Škoda','common'),('SEAT','common'),('Fiat','common'),('Mazda','common'),
  ('Mitsubishi','common'),('Subaru','common'),('MG','common'),('BYD','common'),('Chery','common'),('Geely','common'),
  ('Haval','common'),('Great Wall','common'),('Dodge','common'),('Chrysler','common'),('Jeep','common'),('Ram','common'),
  ('Buick','common'),('GMC','common'),('Isuzu','common'),('Daihatsu','common'),('Proton','common'),('Perodua','common'),
  ('Lada','common'),('Datsun','common'),('Tesla','common'),('smart','common'),('Hindustan','common'),('Premier','common'),
  ('SsangYong','common'),('Changan','common'),('Force','common'),('GAZ','common'),('UAZ','common'),('Trabant','common'),
  ('ZAZ','common'),
  -- uncommon (premium)
  ('Mercedes-Benz','uncommon'),('BMW','uncommon'),('Audi','uncommon'),('Lexus','uncommon'),('Volvo','uncommon'),
  ('Jaguar','uncommon'),('Land Rover','uncommon'),('Infiniti','uncommon'),('Acura','uncommon'),('Genesis','uncommon'),
  ('Cadillac','uncommon'),('Lincoln','uncommon'),('Alfa Romeo','uncommon'),('DS','uncommon'),('Polestar','uncommon'),
  ('MINI','uncommon'),('Cupra','uncommon'),('Lancia','uncommon'),('Abarth','uncommon'),('Saab','uncommon'),
  ('Hummer','uncommon'),('Rivian','uncommon'),('NIO','uncommon'),('Zeekr','uncommon'),('Hongqi','uncommon'),
  -- rare (sports, luxury; supercar makes since R5, 2026-12-20)
  ('Porsche','rare'),('Maserati','rare'),('Aston Martin','rare'),('Bentley','rare'),('Lotus','rare'),('Alpine','rare'),
  ('Morgan','rare'),('TVR','rare'),('Caterham','rare'),('Ariel','rare'),('Lucid','rare'),('AC','rare'),('Shelby','rare'),
  ('Maybach','rare'),('Ferrari','rare'),('Lamborghini','rare'),('McLaren','rare'),
  -- epic
  ('Rolls-Royce','epic'),('De Tomaso','epic'),('Noble','epic'),('Spyker','epic'),('Ascari','epic'),('Bizzarrini','epic'),
  -- legendary (hypercar)
  ('Bugatti','legendary'),('Koenigsegg','legendary'),('Pagani','legendary'),('Rimac','legendary'),('Hennessey','legendary'),
  ('SSC','legendary'),('Gordon Murray','legendary'),('Czinger','legendary'),('Zenvo','legendary'),('Aspark','legendary'),
  ('W Motors','legendary')
) as v(m, t)
on conflict (make) do nothing;

-- Overrides are final: no classic bump on top. A row with years applies only when CarNET's generation lies inside
-- them (first year from..to and last year <= to; a generation still built is outside a closed window).
insert into public.model_rarity_overrides (make, model, year_from, year_to, rarity, note)
select public.apex_norm_make(mk), public.apex_norm_name(md), yf, yt, r, n from (values
  ('Mitsubishi', 'Lancer Evolution', null::int, null::int, 'rare', 'R4'),
  ('Volkswagen', 'Golf GTI', null, null, 'uncommon', 'R4'),
  ('Honda', 'S2000', null, null, 'rare', 'R4'),
  ('Mazda', 'RX-7', null, null, 'rare', 'R4'),
  ('Ford', 'GT40', null, null, 'legendary', 'R4: the server rule "ford gt" does not match GT40'),
  ('Toyota', '2000GT', null, null, 'legendary', 'R4'),
  ('Mercedes-Benz', '300 SL', null, null, 'legendary', 'R4'),
  ('Citroën', 'DS', null, null, 'rare', 'R4 (R2: the strict 1975 cut-off stays)'),
  ('Lamborghini', 'Countach', null, null, 'legendary', 'R4'),
  ('Lamborghini', 'Miura', null, null, 'legendary', 'R4'),
  ('Nissan', 'Skyline GT-R', 1989, 2002, 'epic', 'R4: R32-R34'),
  ('Nissan', 'GT-R', 1989, 2002, 'epic', 'spelling row for the R32-R34 Skyline GT-R (the R35 from 2007 is outside the window)'),
  ('Toyota', 'Supra', 1993, 2002, 'epic', 'R4: A80'),
  ('Honda', 'NSX', 1990, 2005, 'epic', 'R4: first generation')
) as v(mk, md, yf, yt, r, n)
where not exists (
  select 1 from public.model_rarity_overrides o
   where o.make = public.apex_norm_make(v.mk) and o.model = public.apex_norm_name(v.md)
     and o.year_from is not distinct from v.yf and o.year_to is not distinct from v.yt);

-- 3. The rule -------------------------------------------------------------------------------------------------------
create or replace function public.apex_tier_index(p text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select array_position(array['common','uncommon','rare','epic','legendary','mythic'], lower(coalesce(p, '')))
$$;

create or replace function public.apex_outside_rarity(p_make text, p_model text, p_years text)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  tiers constant text[] := array['common','uncommon','rare','epic','legendary'];
  v_make  text := public.apex_norm_make(p_make);
  v_model text := public.apex_norm_name(p_model);
  v_first integer := public.apex_years_first(p_years);
  v_last  integer := public.apex_years_last(p_years);
  v_bump  integer := 0;
  v_over  text;
  v_rule  text;
  v_tier  text;
begin
  if v_make = '' or v_make = 'other' then return 'common'; end if;
  if v_first is not null and v_last is not null then
    v_bump := case when v_last < 1975 then 2 when v_last < 1995 then 1 else 0 end;
  end if;

  -- 1. override: final, no bump (an "any years" row, or a window the generation lies inside)
  select o.rarity into v_over
    from public.model_rarity_overrides o
   where o.make = v_make and o.model = v_model
     and ((o.year_from is null and o.year_to is null)
          or (v_first is not null
              and v_first >= coalesce(o.year_from, -1) and v_first <= coalesce(o.year_to, 9999)
              and coalesce(v_last, 9999) <= coalesce(o.year_to, 9999)))
   order by (o.year_from is null and o.year_to is null)   -- a matching window wins over "any years"
   limit 1;
  if v_over is not null then return v_over; end if;

  -- 2. today's server model rule, when it says more than common (+ bump)
  begin
    v_rule := lower(public.derive_authoritative_rarity(btrim(coalesce(p_make, '')), btrim(coalesce(p_model, '')),
                                                       coalesce(v_first::text, 'Unknown'), 1.0::double precision));
  exception when others then
    v_rule := null;
  end;
  if public.apex_tier_index(v_rule) > 1 then
    return tiers[least(5, public.apex_tier_index(v_rule) + v_bump)];
  end if;

  -- 3. make tier (+ bump); 4. an unknown make is common (and shows in carnet_unmapped_weekly)
  select t.rarity into v_tier from public.make_rarity_tiers t where t.make = v_make;
  if v_tier is null then return 'common'; end if;
  return tiers[least(5, public.apex_tier_index(v_tier) + v_bump)];
end $$;

-- 4. Outside answers in carnet_answers ------------------------------------------------------------------------------
alter table public.carnet_answers alter column mapped_canonical_id drop not null;
comment on column public.carnet_answers.mapped_canonical_id is
  'Registry id of a catalogue answer; null = an outside answer (window 10), written by carnet_record_outside after the make check.';

-- Window 9's writer, unchanged except that an empty canonical id is stored as null.
create or replace function public.carnet_record_answer(
  p_image_sha256 text, p_make text, p_model text, p_generation text, p_years text, p_probability numeric, p_canonical_id text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_image_sha256 is null or p_image_sha256 !~ '^[0-9a-f]{64}$' then return; end if;
  insert into public.carnet_answers (image_sha256, carnet_make, carnet_model, carnet_generation, carnet_years, probability, mapped_canonical_id)
  values (p_image_sha256, left(coalesce(p_make, ''), 80), left(coalesce(p_model, ''), 80), left(p_generation, 80), left(p_years, 20),
          least(1, greatest(0, coalesce(p_probability, 0))), nullif(left(coalesce(p_canonical_id, ''), 120), ''))
  on conflict (image_sha256) do update
     set carnet_make = excluded.carnet_make, carnet_model = excluded.carnet_model, carnet_generation = excluded.carnet_generation,
         carnet_years = excluded.carnet_years, probability = excluded.probability,
         mapped_canonical_id = excluded.mapped_canonical_id, created_at = now();
  delete from public.carnet_answers where created_at < now() - interval '180 days';
end $$;

-- /api/analyze, after the make check: keeps the outside answer for this photo and returns the card's rarity.
-- Null for a bad hash or an empty make / model (the server then keeps the pipeline's answer).
create or replace function public.carnet_record_outside(
  p_image_sha256 text, p_make text, p_model text, p_generation text, p_years text, p_probability numeric)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_image_sha256 is null or p_image_sha256 !~ '^[0-9a-f]{64}$' then return null; end if;
  if public.apex_norm_make(p_make) in ('', 'other') or public.apex_norm_name(p_model) in ('', 'other') then return null; end if;
  perform public.carnet_record_answer(p_image_sha256, p_make, p_model, p_generation, p_years, p_probability, null);
  return public.apex_outside_rarity(left(p_make, 80), left(p_model, 80), left(p_years, 20));
end $$;

-- 5. Path counts: 'outside' added (a subset of 'fallback') ----------------------------------------------------------
create or replace function public.carnet_count_path(p_path text, p_reset_utc_hour integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_day date := public.carnet_day(p_reset_utc_hour);
begin
  if p_path is null or p_path not in ('carnet', 'fallback', 'gated', 'quota_exhausted', 'busy', 'timeout', 'error', 'outside') then
    return;
  end if;
  insert into public.carnet_usage (day) values (v_day) on conflict (day) do nothing;
  update public.carnet_usage
     set by_path = jsonb_set(by_path, array[p_path], to_jsonb(coalesce((by_path ->> p_path)::integer, 0) + 1))
   where day = v_day;
end $$;

-- 6. Weekly review: outside answers whose make has no tier (they were rated common) ----------------------------------
create or replace view public.carnet_unmapped_weekly as
select date_trunc('week', a.created_at)::date as week,
       public.apex_norm_make(a.carnet_make) as make,
       count(*)::integer as answers,
       min(a.carnet_make) as example_make,
       string_agg(distinct a.carnet_model, ', ') as models
  from public.carnet_answers a
 where a.mapped_canonical_id is null
   and not exists (select 1 from public.make_rarity_tiers t where t.make = public.apex_norm_make(a.carnet_make))
 group by 1, 2
 order by 1 desc, 3 desc;
revoke all on public.carnet_unmapped_weekly from public, anon, authenticated;
grant select on public.carnet_unmapped_weekly to service_role;

-- grants: server only
revoke all on function public.apex_norm_name(text) from public, anon, authenticated;
revoke all on function public.apex_norm_make(text) from public, anon, authenticated;
revoke all on function public.apex_years_first(text) from public, anon, authenticated;
revoke all on function public.apex_years_last(text) from public, anon, authenticated;
revoke all on function public.apex_tier_index(text) from public, anon, authenticated;
revoke all on function public.apex_outside_rarity(text, text, text) from public, anon, authenticated;
revoke all on function public.carnet_record_outside(text, text, text, text, text, numeric) from public, anon, authenticated;
revoke all on function public.carnet_record_answer(text, text, text, text, text, numeric, text) from public, anon, authenticated;
revoke all on function public.carnet_count_path(text, integer) from public, anon, authenticated;
grant execute on function public.apex_norm_name(text) to service_role;
grant execute on function public.apex_norm_make(text) to service_role;
grant execute on function public.apex_years_first(text) to service_role;
grant execute on function public.apex_years_last(text) to service_role;
grant execute on function public.apex_tier_index(text) to service_role;
grant execute on function public.apex_outside_rarity(text, text, text) to service_role;
grant execute on function public.carnet_record_outside(text, text, text, text, text, numeric) to service_role;
grant execute on function public.carnet_record_answer(text, text, text, text, text, numeric, text) to service_role;
grant execute on function public.carnet_count_path(text, integer) to service_role;

-- 6b. The card's recognition source, saved on the server ------------------------------------------------------------
--     carnet   = the server holds a CarNET answer for this photo that it confirmed (outside: make check in
--                /api/analyze; catalogue: the same canonical id as the card);
--     ai_guess = a car outside the catalogue without such an answer (the AI's guess);
--     pipeline = every other card. in_catalogue = false for a car outside the catalogue. Null = before this migration.
alter table public.garage add column if not exists recognition_source text;
alter table public.garage add column if not exists in_catalogue boolean;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'garage_recognition_source_check') then
    alter table public.garage add constraint garage_recognition_source_check
      check (recognition_source is null or recognition_source in ('carnet', 'pipeline', 'ai_guess'));
  end if;
end $$;
comment on column public.garage.recognition_source is
  'Window 10 (D64): carnet | pipeline | ai_guess. Set only by record_car_scan from the server''s own carnet_answers row; never by the app.';
comment on column public.garage.in_catalogue is
  'Window 10 (D64): false for a car outside the Apex catalogue. Set only by record_car_scan.';

-- Direct app writes (anon / authenticated) can neither set nor change them. record_car_scan (security definer) and the
-- service role are not affected, like the reward lock.
create or replace function public.apex_garage_source_lock()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.recognition_source := null;
    new.in_catalogue := null;
  else
    new.recognition_source := old.recognition_source;
    new.in_catalogue := old.in_catalogue;
  end if;
  return new;
end $$;
revoke all on function public.apex_garage_source_lock() from public, anon, authenticated;
drop trigger if exists ab_apex_garage_source_lock on public.garage;
create trigger ab_apex_garage_source_lock
  before insert or update on public.garage
  for each row execute function public.apex_garage_source_lock();

-- 7. PROTECTED EDIT (guard-lift window; owner OK 2026-12-21): record_car_scan, branches 4b and 4c ------------------
--    The live body must be the saved copy with the 2026-12-06 uuid fix (or this file's version, on a re-run; or its
--    first draft of 2026-12-21, without 4c).
do $$
declare
  v_src text;
begin
  select replace(p.prosrc, E'\r', '') into v_src
    from pg_proc p where p.oid = to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)');
  if v_src is null then
    raise exception 'carnet_outside migration stopped, nothing changed: record_car_scan with the expected arguments does not exist';
  end if;
  if not (md5(replace(v_src, 'gen_random_uuid()', 'uuid_generate_v4()')) = 'd298d6ebc5d57618bab7226875c6f1d8' and strpos(v_src, 'gen_random_uuid()') > 0)
     and md5(v_src) not in ('80a8185d2e532d7dca2743cc4dfffd94', 'baa12ddfb7a1e05c01cc127897b767aa') then
    raise exception 'carnet_outside migration stopped, nothing changed: the live record_car_scan is not the saved copy with the uuid fix. Send Claude this message.';
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.record_car_scan(p_make text, p_model text, p_year_estimate text, p_color text, p_image_url text, p_city text DEFAULT 'Local Area'::text, p_country text DEFAULT 'Global'::text, p_latitude double precision DEFAULT NULL::double precision, p_longitude double precision DEFAULT NULL::double precision, p_horsepower integer DEFAULT 0, p_top_speed_kmh integer DEFAULT 0, p_caption text DEFAULT NULL::text, p_image_hash text DEFAULT NULL::text, p_canonical_vehicle_id text DEFAULT NULL::text, p_geography_bucket text DEFAULT NULL::text, p_scanner_status text DEFAULT 'identified'::text, p_ai_confidence double precision DEFAULT 0.95, p_local_rarity_enabled boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id UUID;
  v_global_rarity TEXT;
  v_global_base_xp INTEGER;
  v_global_score INTEGER;
  v_global_prior NUMERIC;
  v_local_tier TEXT;
  v_local_score INTEGER;
  v_confidence_state TEXT := 'LOCAL_UNKNOWN';
  v_confidence_weight NUMERIC := 0.0;
  v_local_modifier NUMERIC := 1.0;
  v_local_bonus_xp INTEGER := 0;
  v_xp_earned INTEGER;
  v_old_xp INTEGER;
  v_new_xp INTEGER;
  v_new_level INTEGER;
  v_card_id UUID;
  v_card_number TEXT;
  v_last_scan_time TIMESTAMP WITH TIME ZONE;
  v_daily_scans INTEGER;
  v_daily_reset TIMESTAMP WITH TIME ZONE;
  v_duplicate_count INTEGER;
  v_user_row profiles%ROWTYPE;
  v_canonical_id TEXT;
  v_geo_bucket TEXT;
  v_coarse_area TEXT;
  v_dedupe_key TEXT;
  v_is_eligible_contribution BOOLEAN := false;
  v_user_prior_spots INTEGER := 0;
  v_user_cumulative_mass NUMERIC := 0.0;
  v_contributor_diminishing_factor NUMERIC := 1.0;
  v_contribution_weight NUMERIC := 1.0;
  v_is_first_contributor_sighting BOOLEAN := false;
  v_current_agg vehicle_local_rarity_aggregates%ROWTYPE;
  v_bucket_total_mass NUMERIC := 0.0;
  v_bucket_contributors INTEGER := 0;
  v_new_obs_count NUMERIC := 0.0;
  v_new_user_count INTEGER := 0;
  v_local_prevalence NUMERIC;
  v_prev_ratio NUMERIC;
  v_log_ratio NUMERIC;
  v_raw_local_score INTEGER;
  v_tier_delta INTEGER;
  v_decision_reason TEXT := 'Universal rarity applied';
  v_outside_rarity TEXT; -- window 10 (D59)
  v_recognition_source TEXT; -- window 10 (D64)
  v_in_catalogue BOOLEAN; -- window 10 (D64)
BEGIN
  -- 1. Verify User Authentication
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required: User must be signed in to record a scan.';
  END IF;

  -- 2. Lock User Row for Concurrency Protection
  SELECT * INTO v_user_row 
  FROM profiles 
  WHERE id = v_user_id 
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found for ID %', v_user_id;
  END IF;

  -- 3. Canonical Identifiers & Geography Setup
  v_canonical_id := COALESCE(
    p_canonical_vehicle_id, 
    lower(regexp_replace(trim(p_make || '-' || p_model), '[^a-zA-Z0-9]+', '-', 'g'))
  );
  v_geo_bucket := COALESCE(p_geography_bucket, 'global');
  v_coarse_area := COALESCE(p_city, 'Global Region');

  -- 4. Authoritative Universal Rarity & Baseline XP
  v_global_rarity := derive_authoritative_rarity(p_make, p_model, p_year_estimate, p_ai_confidence);
  v_global_base_xp := calculate_scan_xp(v_global_rarity, 1.0);
  v_global_score := get_baseline_score_from_tier(v_global_rarity);
  v_global_prior := get_global_baseline_prevalence(v_global_rarity);

  -- 4b. Window 10 (D59): a CarNET answer for a car outside the catalogue that the server confirmed for this photo
  --     (/api/analyze wrote it with carnet_record_outside after its make check). Its rarity replaces the rule above;
  --     XP, rank and the receipt follow from it as for any card. Only the photo hash and the make come from the phone,
  --     and both must match the server's row; the make, model and years rated are the server's.
  IF p_scanner_status = 'not_in_catalogue' AND p_image_hash ~ '^[0-9a-f]{64}$' THEN
    SELECT public.apex_outside_rarity(a.carnet_make, a.carnet_model, a.carnet_years) INTO v_outside_rarity
      FROM carnet_answers a
     WHERE a.image_sha256 = p_image_hash
       AND a.mapped_canonical_id IS NULL
       AND public.apex_norm_make(a.carnet_make) = public.apex_norm_make(p_make);
    IF v_outside_rarity IS NOT NULL THEN
      v_global_rarity := v_outside_rarity;
      v_global_base_xp := calculate_scan_xp(v_global_rarity, 1.0);
      v_global_score := get_baseline_score_from_tier(v_global_rarity);
      v_global_prior := get_global_baseline_prevalence(v_global_rarity);
    END IF;
  END IF;

  -- 4c. Window 10 (D64): the card's recognition source, from the server's own rows only (saved with the card).
  IF v_outside_rarity IS NOT NULL THEN
    v_recognition_source := 'carnet';
    v_in_catalogue := false;
  ELSIF p_scanner_status = 'not_in_catalogue' THEN
    v_recognition_source := 'ai_guess';
    v_in_catalogue := false;
  ELSIF p_image_hash ~ '^[0-9a-f]{64}$' AND EXISTS (
          SELECT 1 FROM carnet_answers a
           WHERE a.image_sha256 = p_image_hash
             AND a.mapped_canonical_id IS NOT NULL
             AND lower(a.mapped_canonical_id) = lower(v_canonical_id)) THEN
    v_recognition_source := 'carnet';
    v_in_catalogue := true;
  ELSE
    v_recognition_source := 'pipeline';
    v_in_catalogue := true;
  END IF;

  -- 5. Anti-Abuse Rate Limiter & Duplicate Check
  IF p_image_hash IS NOT NULL AND length(p_image_hash) > 8 THEN
    SELECT COUNT(*) INTO v_duplicate_count
    FROM garage
    WHERE user_id = v_user_id 
      AND image_hash = p_image_hash
      AND scanned_at > (now() - INTERVAL '24 hours');

    IF v_duplicate_count > 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'duplicate', true,
        'message', 'Duplicate scan detected within 24 hours. Zero XP awarded.',
        'rarity', v_global_rarity,
        'xp_earned', 0
      );
    END IF;
  END IF;

  -- 6. Local Rarity Processing (Gated by eligibility & feature flag)
  IF p_local_rarity_enabled AND v_geo_bucket <> 'global' AND p_scanner_status IN ('identified', 'probable') AND p_ai_confidence >= 0.70 THEN
    v_is_eligible_contribution := true;

    -- Query existing aggregate record
    SELECT * INTO v_current_agg
    FROM vehicle_local_rarity_aggregates
    WHERE geography_bucket_id = v_geo_bucket 
      AND canonical_vehicle_id = v_canonical_id
    FOR UPDATE;

    -- Query total bucket observations and active contributors
    SELECT 
      COALESCE(SUM(weighted_observation_count), 0),
      COALESCE(SUM(unique_contributor_count), 0)
    INTO v_bucket_total_mass, v_bucket_contributors
    FROM vehicle_local_rarity_aggregates
    WHERE geography_bucket_id = v_geo_bucket;

    -- Query user's prior sightings in this bucket
    SELECT 
      COUNT(*),
      COALESCE(SUM(contribution_weight), 0.0)
    INTO v_user_prior_spots, v_user_cumulative_mass
    FROM sighting_contributions
    WHERE user_id = v_user_id
      AND geography_bucket_id = v_geo_bucket
      AND canonical_vehicle_id = v_canonical_id;

    -- Compute contributor diminishing weight
    IF v_user_cumulative_mass >= 3.0 THEN
      v_contribution_weight := 0.0;
      v_is_first_contributor_sighting := false;
    ELSE
      v_contributor_diminishing_factor := 1.0 / sqrt(v_user_prior_spots + 1);
      v_contribution_weight := LEAST(v_contributor_diminishing_factor, 3.0 - v_user_cumulative_mass);
      v_is_first_contributor_sighting := (v_user_prior_spots = 0);
    END IF;

    -- Evaluate Statistical Confidence Gating (N >= 15 AND K >= 3)
    IF v_bucket_total_mass < 15.0 OR v_bucket_contributors < 3 THEN
      v_confidence_state := 'LOCAL_UNKNOWN';
      v_confidence_weight := 0.0;
    ELSIF v_bucket_total_mass < 50.0 OR v_bucket_contributors < 6 THEN
      v_confidence_state := 'LOCAL_EMERGING';
      v_confidence_weight := 0.25;
    ELSIF v_bucket_total_mass < 150.0 OR v_bucket_contributors < 12 THEN
      v_confidence_state := 'LOCAL_ESTABLISHED';
      v_confidence_weight := 0.55;
    ELSE
      v_confidence_state := 'LOCAL_HIGH_CONFIDENCE';
      v_confidence_weight := 1.0;
    END IF;

    -- Apply Bayesian Shrinkage Prevalence
    v_new_obs_count := COALESCE(v_current_agg.weighted_observation_count, 0) + v_contribution_weight;
    v_local_prevalence := (v_new_obs_count + (10.0 * v_global_prior)) / (v_bucket_total_mass + v_contribution_weight + 10.0);

    -- Compute Log Prevalence Ratio
    v_prev_ratio := v_local_prevalence / v_global_prior;
    v_prev_ratio := GREATEST(0.02, LEAST(50.0, v_prev_ratio));
    v_log_ratio := ln(v_prev_ratio);

    -- Calculate Raw Local Score
    v_raw_local_score := round(v_global_score - (15.0 * v_log_ratio));
    v_raw_local_score := GREATEST(10, LEAST(98, v_raw_local_score));

    -- Blend with Universal Baseline
    v_local_score := round((v_global_score * (1.0 - v_confidence_weight)) + (v_raw_local_score * v_confidence_weight));
    v_local_score := GREATEST(10, LEAST(98, v_local_score));
    v_local_tier := get_tier_from_rarity_score(v_local_score);

    -- Compute Bounded XP Modifier
    v_tier_delta := get_tier_rank(v_local_tier) - get_tier_rank(v_global_rarity);
    IF v_tier_delta > 0 THEN
      v_local_modifier := 1.0 + LEAST(0.50, v_tier_delta * 0.15 * v_confidence_weight);
    ELSE
      v_local_modifier := GREATEST(0.90, 1.0 - (abs(v_tier_delta) * 0.05 * v_confidence_weight));
    END IF;

    -- Record Audit Contribution
    v_dedupe_key := v_user_id::text || '_' || v_canonical_id || '_' || v_geo_bucket || '_' || to_char(now(), 'YYYYMMDD_HH24MI');
    INSERT INTO sighting_contributions (
      user_id, canonical_vehicle_id, geography_bucket_id, image_hash,
      contribution_weight, dedupe_key, scanner_status, ai_confidence, model_version
    ) VALUES (
      v_user_id, v_canonical_id, v_geo_bucket, p_image_hash,
      v_contribution_weight, v_dedupe_key, p_scanner_status, p_ai_confidence, 2
    ) ON CONFLICT DO NOTHING;

    -- Update or Insert Aggregate Record
    INSERT INTO vehicle_local_rarity_aggregates (
      geography_bucket_id, coarse_area_name, canonical_vehicle_id, make, model_family,
      weighted_observation_count, unique_contributor_count, active_sighting_days,
      bucket_total_mass, local_prevalence, local_rarity_score, local_rarity_tier,
      confidence_state, confidence_score, model_version, last_sighting_at, updated_at
    ) VALUES (
      v_geo_bucket, v_coarse_area, v_canonical_id, p_make, p_model,
      v_contribution_weight, CASE WHEN v_is_first_contributor_sighting THEN 1 ELSE 0 END, 1,
      v_contribution_weight, v_local_prevalence, v_local_score, v_local_tier,
      v_confidence_state, v_confidence_weight, 2, timezone('utc'::text, now()), timezone('utc'::text, now())
    )
    ON CONFLICT (geography_bucket_id, canonical_vehicle_id) DO UPDATE SET
      weighted_observation_count = vehicle_local_rarity_aggregates.weighted_observation_count + EXCLUDED.weighted_observation_count,
      unique_contributor_count = vehicle_local_rarity_aggregates.unique_contributor_count + EXCLUDED.unique_contributor_count,
      bucket_total_mass = vehicle_local_rarity_aggregates.bucket_total_mass + EXCLUDED.weighted_observation_count,
      local_prevalence = EXCLUDED.local_prevalence,
      local_rarity_score = EXCLUDED.local_rarity_score,
      local_rarity_tier = EXCLUDED.local_rarity_tier,
      confidence_state = EXCLUDED.confidence_state,
      confidence_score = EXCLUDED.confidence_score,
      model_version = 2,
      last_sighting_at = EXCLUDED.last_sighting_at,
      updated_at = EXCLUDED.updated_at;

  ELSE
    -- Universal Rarity Fallback
    v_local_tier := v_global_rarity;
    v_local_score := v_global_score;
    v_confidence_state := 'LOCAL_UNKNOWN';
    v_confidence_weight := 0.0;
    v_local_modifier := 1.0;
  END IF;

  -- 7. Calculate Final Authoritative XP
  v_xp_earned := GREATEST(10, LEAST(2000, round(v_global_base_xp * v_local_modifier)));
  v_local_bonus_xp := GREATEST(0, v_xp_earned - v_global_base_xp);

  -- 8. Mint Collectible into Garage
  v_card_id := gen_random_uuid();
  v_card_number := 'APX-' || upper(substring(v_card_id::text, 1, 4)) || '-' || lpad((floor(random() * 9000 + 1000))::text, 4, '0');

  INSERT INTO garage (
    id, user_id, make, model, year_estimate, color, rarity,
    card_number, image_url, horsepower, top_speed_kmh, city,
    country, latitude, longitude, xp_awarded, caption, image_hash,
    recognition_source, in_catalogue
  ) VALUES (
    v_card_id, v_user_id, p_make, p_model, p_year_estimate, p_color, v_local_tier,
    v_card_number, p_image_url, p_horsepower, p_top_speed_kmh, p_city,
    p_country, p_latitude, p_longitude, v_xp_earned, p_caption, p_image_hash,
    v_recognition_source, v_in_catalogue
  );

  -- 9. Update Profile Stats Authoritatively
  v_old_xp := v_user_row.xp;
  v_new_xp := v_old_xp + v_xp_earned;
  v_new_level := calculate_level_from_xp(v_new_xp);

  PERFORM set_config('apex.internal_authorized_call', 'true', true);

  UPDATE profiles SET
    xp = v_new_xp,
    level = v_new_level,
    total_spots = total_spots + 1,
    rarest_find = CASE 
      WHEN get_tier_rank(v_local_tier) > get_tier_rank(COALESCE(rarest_find, 'common')) THEN v_local_tier 
      ELSE COALESCE(rarest_find, v_local_tier) 
    END,
    updated_at = timezone('utc'::text, now())
  WHERE id = v_user_id;

  PERFORM set_config('apex.internal_authorized_call', 'false', true);

  -- 10. Write Audit Receipts & Economy Ledger
  INSERT INTO scan_receipts (
    user_id, card_id, make, model, rarity, xp_earned,
    client_ip, ai_confidence, image_hash
  ) VALUES (
    v_user_id, v_card_id, p_make, p_model, v_local_tier, v_xp_earned,
    'client_rpc', p_ai_confidence, p_image_hash
  );

  INSERT INTO economy_ledger (
    user_id, currency_type, amount, reason, reference_id, balance_after
  ) VALUES (
    v_user_id, 'xp', v_xp_earned, 'car_scan', v_card_id, v_new_xp
  );

  RETURN jsonb_build_object(
    'success', true,
    'card_id', v_card_id,
    'card_number', v_card_number,
    'rarity', v_local_tier,
    'global_rarity', v_global_rarity,
    'rarity_score', v_local_score,
    'xp_earned', v_xp_earned,
    'local_bonus_xp', v_local_bonus_xp,
    'local_modifier', v_local_modifier,
    'confidence_state', v_confidence_state,
    'coarse_area', v_coarse_area,
    'new_xp', v_new_xp,
    'new_level', v_new_level
  );
END;
$function$;

-- 8. Self-check: the approved final rarities (2026-12-20) with the live derive_authoritative_rarity. Any difference
--    stops the migration, nothing changed.
do $$
declare
  c record;
  got text;
  bad text := '';
begin
  for c in select * from (values
    ('Ferrari', 'California', '2014-2017', 'rare'),
    ('Ferrari', '308', '1975-1985', 'epic'),
    ('Lamborghini', 'Countach', '1974-1978', 'legendary'),
    ('BMW', 'M3', '1986-1991', 'epic'),
    ('BMW', '3 Series', '1982-1994', 'rare'),
    ('Citroën', 'DS', '1968-1976', 'rare'),
    ('Mercedes-Benz', '300 SL', '1954-1963', 'legendary'),
    ('Mitsubishi', 'Lancer Evolution', '2003-2005', 'rare'),
    ('Volkswagen', 'Golf GTI', '2020-', 'uncommon'),
    ('Volvo', 'XC60', '2017-', 'uncommon'),
    ('Lamborghini', 'Urus', '2018-', 'rare'),
    ('Toyota', 'Supra', '1993-1996', 'epic')
  ) as v(make, model, years, want)
  loop
    got := public.apex_outside_rarity(c.make, c.model, c.years);
    if got is distinct from c.want then bad := bad || format(' %s %s (%s): %s, approved %s;', c.make, c.model, c.years, got, c.want); end if;
  end loop;
  if bad <> '' then
    raise exception 'carnet_outside migration stopped, nothing changed: the live derive_authoritative_rarity gives other rarities than the approved table:% Send Claude this message.', bad;
  end if;
end $$;

commit;
