-- Haiku scanner + saved specs (branch scan/haiku-specs). NOT APPLIED by the app or by Claude. The owner applies it:
-- docs/ui-migration/db/APPLY_claude_scan.md. Undo: 2026-12-22_claude_scan_rollback.sql.
-- Needs: 2026-12-21_carnet_outside.sql (apex_norm_make, apex_outside_rarity, garage.in_catalogue).
--
--   1. claude_usage: money reserved / spent on Claude per UTC day, with a daily and a total limit, shared by every
--      server instance. A call that does not fit is refused before it is made.
--   2. outside_specs: one row of estimated specs per car (make, model, first year), written once, used by everyone.
--   3. claude_answers: what Haiku named for a photo of a car outside the catalogue. No user, photo or location.
--   4. my_outside_specs(): the signed-in player's own cards that have saved specs (after an app restart).
--   5. PROTECTED EDIT: record_car_scan rates a not_in_catalogue card by the server's claude_answers row, with the same
--      rule as CarNET's outside cards. Patched in place; stops with "nothing changed" if the live text differs.
begin;

do $$
begin
  if to_regprocedure('public.apex_outside_rarity(text,text,text)') is null
     or to_regprocedure('public.apex_norm_make(text)') is null then
    raise exception 'claude_scan migration stopped, nothing changed: apply 2026-12-21_carnet_outside.sql first';
  end if;
end $$;

-- 1. Money ------------------------------------------------------------------------------------------------------------
-- micro_usd: millionths of a dollar. Reserved at the highest possible price before a call, corrected after it.
create table if not exists public.claude_usage (
  day        date primary key,
  micro_usd  bigint not null default 0 check (micro_usd >= 0),
  scans      integer not null default 0,
  specs      integer not null default 0
);
alter table public.claude_usage enable row level security;
revoke all on public.claude_usage from public, anon, authenticated;
grant all on public.claude_usage to service_role;

create or replace function public.claude_reserve(p_kind text, p_micro bigint, p_daily_micro bigint, p_total_micro bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_day   date := (clock_timestamp() at time zone 'utc')::date;
  v_today bigint;
  v_total bigint;
begin
  if p_kind not in ('scan', 'specs') or p_micro is null or p_micro <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;
  -- one reservation at a time, so parallel scans cannot pass the limits together
  perform pg_advisory_xact_lock(hashtext('claude_usage'));
  insert into public.claude_usage (day) values (v_day) on conflict (day) do nothing;
  select micro_usd into v_today from public.claude_usage where day = v_day;
  select sum(micro_usd) into v_total from public.claude_usage;
  if v_today + p_micro > coalesce(p_daily_micro, 0) then
    return jsonb_build_object('ok', false, 'reason', 'daily_limit');
  end if;
  if v_total + p_micro > coalesce(p_total_micro, 0) then
    return jsonb_build_object('ok', false, 'reason', 'total_limit');
  end if;
  update public.claude_usage
     set micro_usd = micro_usd + p_micro,
         scans = scans + (p_kind = 'scan')::integer,
         specs = specs + (p_kind = 'specs')::integer
   where day = v_day;
  return jsonb_build_object('ok', true, 'day', v_day);
end $$;

-- Replaces a reservation by the real cost.
create or replace function public.claude_settle(p_day date, p_reserved bigint, p_actual bigint)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.claude_usage
     set micro_usd = greatest(0, micro_usd - greatest(0, coalesce(p_reserved, 0)) + greatest(0, coalesce(p_actual, 0)))
   where day = p_day;
$$;

-- 2. Specs ------------------------------------------------------------------------------------------------------------
create table if not exists public.outside_specs (
  id                      bigint generated always as identity primary key,
  make_key                text not null,
  model_key               text not null,
  year_from               integer not null,
  make                    text not null,
  model                   text not null,
  generation              text,
  version                 text,                    -- the engine version the numbers are for
  engine                  text,
  horsepower              integer check (horsepower between 1 and 3000),
  torque_nm               integer check (torque_nm between 1 and 15000),
  top_speed_kmh           integer check (top_speed_kmh between 20 and 600),
  zero_to_hundred_seconds numeric(4,1) check (zero_to_hundred_seconds between 1 and 99),
  kerb_weight_kg          integer check (kerb_weight_kg between 200 and 10000),
  production_years        text,
  origin_country          text,
  body_style              text,
  source                  text not null,           -- the model that wrote them, or 'owner' after a correction by hand
  created_at              timestamptz not null default now(),
  unique (make_key, model_key, year_from)
);
alter table public.outside_specs enable row level security;
revoke all on public.outside_specs from public, anon, authenticated;
grant all on public.outside_specs to service_role;

-- The same car can come back with a first year one off ("2013-" / "2014-"): the nearest within a year counts.
create or replace function public.outside_specs_find(p_make text, p_model text, p_year integer)
returns setof public.outside_specs language sql stable security definer set search_path = public, pg_temp as $$
  select s.* from public.outside_specs s
   where s.make_key = public.apex_norm_make(p_make) and s.model_key = public.apex_norm_name(p_model)
     and abs(s.year_from - p_year) <= 1
   order by abs(s.year_from - p_year), s.year_from
   limit 1
$$;

create or replace function public.outside_specs_get(p_make text, p_model text, p_year integer)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select to_jsonb(s) from public.outside_specs_find(p_make, p_model, p_year) s
$$;

-- First writer wins; returns the row everyone uses.
create or replace function public.outside_specs_save(p_make text, p_model text, p_generation text, p_year integer, p_specs jsonb, p_source text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.apex_norm_make(p_make) = '' or public.apex_norm_name(p_model) = '' or p_year not between 1880 and 2100 then
    return null;
  end if;
  insert into public.outside_specs (make_key, model_key, year_from, make, model, generation, version, engine, horsepower,
    torque_nm, top_speed_kmh, zero_to_hundred_seconds, kerb_weight_kg, production_years, origin_country, body_style, source)
  values (public.apex_norm_make(p_make), public.apex_norm_name(p_model), p_year, left(p_make, 80), left(p_model, 80),
    left(p_generation, 80), left(p_specs ->> 'version', 120), left(p_specs ->> 'engine', 120),
    (p_specs ->> 'horsepower')::integer, (p_specs ->> 'torque_nm')::integer, (p_specs ->> 'top_speed_kmh')::integer,
    (p_specs ->> 'zero_to_hundred_seconds')::numeric, (p_specs ->> 'kerb_weight_kg')::integer,
    left(p_specs ->> 'production_years', 30), left(p_specs ->> 'origin_country', 60), left(p_specs ->> 'body_style', 30),
    left(p_source, 60))
  on conflict (make_key, model_key, year_from) do nothing;
  return public.outside_specs_get(p_make, p_model, p_year);
end $$;

-- 3. Answers for cars outside the catalogue ---------------------------------------------------------------------------
create table if not exists public.claude_answers (
  image_sha256 text primary key check (image_sha256 ~ '^[0-9a-f]{64}$'),
  make         text not null,
  model        text not null,
  generation   text,
  years        text,
  confidence   text not null check (confidence in ('high', 'medium')),
  created_at   timestamptz not null default now()
);
create index if not exists claude_answers_created_at_idx on public.claude_answers (created_at);
alter table public.claude_answers enable row level security;
revoke all on public.claude_answers from public, anon, authenticated;
grant all on public.claude_answers to service_role;

-- Keeps the answer (180 days) and returns the card's rarity; record_car_scan takes the same one from the row.
create or replace function public.claude_record_outside(
  p_image_sha256 text, p_make text, p_model text, p_generation text, p_years text, p_confidence text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_image_sha256 is null or p_image_sha256 !~ '^[0-9a-f]{64}$' then return null; end if;
  if public.apex_norm_make(p_make) in ('', 'other') or public.apex_norm_name(p_model) in ('', 'other') then return null; end if;
  insert into public.claude_answers (image_sha256, make, model, generation, years, confidence)
  values (p_image_sha256, left(p_make, 80), left(p_model, 80), left(p_generation, 80), left(p_years, 20), p_confidence)
  on conflict (image_sha256) do update
     set make = excluded.make, model = excluded.model, generation = excluded.generation, years = excluded.years,
         confidence = excluded.confidence, created_at = now();
  delete from public.claude_answers where created_at < now() - interval '180 days';
  return public.apex_outside_rarity(left(p_make, 80), left(p_model, 80), left(p_years, 20));
end $$;

-- 4. The player's own cards with saved specs --------------------------------------------------------------------------
create or replace function public.my_outside_specs()
returns table (card_id uuid, version text, engine text, horsepower integer, torque_nm integer, top_speed_kmh integer,
               zero_to_hundred_seconds numeric, kerb_weight_kg integer, production_years text, origin_country text, body_style text)
language sql stable security definer set search_path = public, pg_temp as $$
  select g.id, s.version, s.engine, s.horsepower, s.torque_nm, s.top_speed_kmh, s.zero_to_hundred_seconds,
         s.kerb_weight_kg, s.production_years, s.origin_country, s.body_style
    from public.garage g
    cross join lateral public.outside_specs_find(g.make, g.model, substring(g.year_estimate from '\d{4}')::integer) s
   where g.user_id = auth.uid() and g.year_estimate ~ '\d{4}'
   limit 1000
$$;

revoke all on function public.claude_reserve(text, bigint, bigint, bigint) from public, anon, authenticated;
revoke all on function public.claude_settle(date, bigint, bigint) from public, anon, authenticated;
revoke all on function public.outside_specs_find(text, text, integer) from public, anon, authenticated;
revoke all on function public.outside_specs_get(text, text, integer) from public, anon, authenticated;
revoke all on function public.outside_specs_save(text, text, text, integer, jsonb, text) from public, anon, authenticated;
revoke all on function public.claude_record_outside(text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.my_outside_specs() from public, anon;
grant execute on function public.claude_reserve(text, bigint, bigint, bigint) to service_role;
grant execute on function public.claude_settle(date, bigint, bigint) to service_role;
grant execute on function public.outside_specs_find(text, text, integer) to service_role;
grant execute on function public.outside_specs_get(text, text, integer) to service_role;
grant execute on function public.outside_specs_save(text, text, text, integer, jsonb, text) to service_role;
grant execute on function public.claude_record_outside(text, text, text, text, text, text) to service_role;
grant execute on function public.my_outside_specs() to authenticated;

-- 5. PROTECTED EDIT: record_car_scan, new branch 4b2 -------------------------------------------------------------------
do $do$
declare
  v_def  text;
  v_decl constant text := '  v_outside_rarity TEXT; -- window 10 (D59)';
  v_4c   constant text := '  -- 4c. Window 10 (D64)';
begin
  select replace(pg_get_functiondef(to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)')), E'\r', '')
    into v_def;
  if v_def is null then
    raise exception 'claude_scan migration stopped, nothing changed: record_car_scan with the expected arguments does not exist';
  end if;
  if strpos(v_def, 'v_claude_rarity') > 0 then return; end if;   -- already patched
  if array_length(string_to_array(v_def, v_decl), 1) is distinct from 2
     or array_length(string_to_array(v_def, v_4c), 1) is distinct from 2 then
    raise exception 'claude_scan migration stopped, nothing changed: the live record_car_scan is not the window 10 version. Send Claude this message.';
  end if;
  v_def := replace(v_def, v_decl, v_decl || E'\n  v_claude_rarity TEXT; -- Haiku scanner');
  v_def := replace(v_def, v_4c, $new$  -- 4b2. Haiku scanner: the server's own answer for this photo of a car outside the catalogue. Same checks and the
  --      same rarity rule as 4b; a CarNET row wins. The card's source stays 'ai_guess' (4c).
  IF v_outside_rarity IS NULL AND p_scanner_status = 'not_in_catalogue' AND p_image_hash ~ '^[0-9a-f]{64}$' THEN
    SELECT public.apex_outside_rarity(a.make, a.model, a.years) INTO v_claude_rarity
      FROM claude_answers a
     WHERE a.image_sha256 = p_image_hash
       AND public.apex_norm_make(a.make) = public.apex_norm_make(p_make);
    IF v_claude_rarity IS NOT NULL THEN
      v_global_rarity := v_claude_rarity;
      v_global_base_xp := calculate_scan_xp(v_global_rarity, 1.0);
      v_global_score := get_baseline_score_from_tier(v_global_rarity);
      v_global_prior := get_global_baseline_prevalence(v_global_rarity);
    END IF;
  END IF;

$new$ || v_4c);
  execute v_def;
end $do$;

commit;
