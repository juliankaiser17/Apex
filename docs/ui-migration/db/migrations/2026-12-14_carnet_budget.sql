-- Window 9 (D57): CarNET free-plan budget, usage view and answers for the "Wrong car?" review. The owner applies.
-- Server-only: RLS on, no policies, anon/authenticated have no access; /api/analyze calls the functions with the
-- service-role key. Nothing in the app reads these tables. Rollback: 2026-12-14_carnet_budget_rollback.sql.
begin;

-- One row per CarNET day (the UTC day shifted by CARNET_RESET_UTC_HOUR).
create table if not exists public.carnet_usage (
  day        date primary key,
  used       integer not null default 0,            -- CarNET requests made (slots taken)
  last_slot  timestamptz,                           -- time of the latest reserved request
  by_path    jsonb not null default '{}'::jsonb     -- scans per path: carnet / fallback / gated / quota_exhausted / ...
);
alter table public.carnet_usage enable row level security;
revoke all on public.carnet_usage from public, anon, authenticated;
grant all on public.carnet_usage to service_role;

-- CarNET's answer per photo (SHA-256 of the bytes sent). No user, no photo, no location. Kept 180 days.
create table if not exists public.carnet_answers (
  image_sha256        text primary key check (image_sha256 ~ '^[0-9a-f]{64}$'),
  carnet_make         text not null,
  carnet_model        text not null,
  carnet_generation   text,
  carnet_years        text,
  probability         numeric(5,4) not null,
  mapped_canonical_id text not null,
  created_at          timestamptz not null default now()
);
create index if not exists carnet_answers_created_at_idx on public.carnet_answers (created_at);
alter table public.carnet_answers enable row level security;
revoke all on public.carnet_answers from public, anon, authenticated;
grant all on public.carnet_answers to service_role;

create or replace function public.carnet_day(p_reset_utc_hour integer)
returns date language sql stable set search_path = public, pg_temp as $$
  select ((clock_timestamp() at time zone 'utc') - make_interval(hours => least(23, greatest(0, coalesce(p_reset_utc_hour, 0)))))::date
$$;

-- Reserves one CarNET request: under the daily limit and at least p_spacing_ms after the previous one.
-- Returns {ok:true, wait_ms, used} or {ok:false, reason:'quota_exhausted'|'busy'}. Row-locked, so concurrent
-- server instances queue correctly. A request that would wait longer than p_max_wait_ms is not reserved.
create or replace function public.carnet_take_slot(
  p_daily_limit integer, p_reset_utc_hour integer, p_max_wait_ms integer, p_spacing_ms integer default 1100)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_day  date := public.carnet_day(p_reset_utc_hour);
  v_now  timestamptz := clock_timestamp();
  v_row  public.carnet_usage;
  v_slot timestamptz;
  v_wait integer;
begin
  insert into public.carnet_usage (day) values (v_day) on conflict (day) do nothing;
  select * into v_row from public.carnet_usage where day = v_day for update;
  if v_row.used >= greatest(0, coalesce(p_daily_limit, 0)) then
    return jsonb_build_object('ok', false, 'reason', 'quota_exhausted', 'used', v_row.used);
  end if;
  v_slot := greatest(v_now, coalesce(v_row.last_slot + make_interval(secs => greatest(1000, coalesce(p_spacing_ms, 1100)) / 1000.0), v_now));
  v_wait := ceil(extract(epoch from (v_slot - v_now)) * 1000)::integer;
  if v_wait > greatest(0, coalesce(p_max_wait_ms, 0)) then
    return jsonb_build_object('ok', false, 'reason', 'busy', 'wait_ms', v_wait);
  end if;
  update public.carnet_usage set used = used + 1, last_slot = v_slot where day = v_day;
  return jsonb_build_object('ok', true, 'wait_ms', greatest(0, v_wait), 'used', v_row.used + 1);
end $$;

create or replace function public.carnet_count_path(p_path text, p_reset_utc_hour integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_day date := public.carnet_day(p_reset_utc_hour);
begin
  if p_path is null or p_path not in ('carnet', 'fallback', 'gated', 'quota_exhausted', 'busy', 'timeout', 'error') then
    return;
  end if;
  insert into public.carnet_usage (day) values (v_day) on conflict (day) do nothing;
  update public.carnet_usage
     set by_path = jsonb_set(by_path, array[p_path], to_jsonb(coalesce((by_path ->> p_path)::integer, 0) + 1))
   where day = v_day;
end $$;

create or replace function public.carnet_record_answer(
  p_image_sha256 text, p_make text, p_model text, p_generation text, p_years text, p_probability numeric, p_canonical_id text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_image_sha256 is null or p_image_sha256 !~ '^[0-9a-f]{64}$' then return; end if;
  insert into public.carnet_answers (image_sha256, carnet_make, carnet_model, carnet_generation, carnet_years, probability, mapped_canonical_id)
  values (p_image_sha256, left(coalesce(p_make, ''), 80), left(coalesce(p_model, ''), 80), left(p_generation, 80), left(p_years, 20),
          least(1, greatest(0, coalesce(p_probability, 0))), left(coalesce(p_canonical_id, ''), 120))
  on conflict (image_sha256) do update
     set carnet_make = excluded.carnet_make, carnet_model = excluded.carnet_model, carnet_generation = excluded.carnet_generation,
         carnet_years = excluded.carnet_years, probability = excluded.probability,
         mapped_canonical_id = excluded.mapped_canonical_id, created_at = now();
  delete from public.carnet_answers where created_at < now() - interval '180 days';
end $$;

revoke all on function public.carnet_day(integer) from public, anon, authenticated;
revoke all on function public.carnet_take_slot(integer, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.carnet_count_path(text, integer) from public, anon, authenticated;
revoke all on function public.carnet_record_answer(text, text, text, text, text, numeric, text) from public, anon, authenticated;
grant execute on function public.carnet_day(integer) to service_role;
grant execute on function public.carnet_take_slot(integer, integer, integer, integer) to service_role;
grant execute on function public.carnet_count_path(text, integer) to service_role;
grant execute on function public.carnet_record_answer(text, text, text, text, text, numeric, text) to service_role;

commit;
