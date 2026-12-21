-- Funnel logging and app versions (owner 2026-12-20 / 2026-12-21, DECISIONS D65). NOT APPLIED by the app or by
-- Claude. Apply by hand: docs/ui-migration/db/APPLY_funnel_events.md. Undo: 2026-12-21_funnel_events_rollback.sql.
-- Needs: 2026-11-22_apex_pro.sql (subscription_events, live). Not a protected change.
--
-- Why: today only sign-ups and RevenueCat webhooks are recorded, so there is no way to tell where the 0 trials stop
-- (Play Console 2026-12-19: ~60% of ~180 active users on 1.1.x, 39% on 1.0.24).
--
-- What it adds (the app sends from 1.1.3 / 39 on; older builds send nothing):
--   1. funnel_events: one row per step a signed-in user reaches, from fixed lists. The user id is set by the server
--      (auth.uid()). No device id, IP, location, error text or prices. RLS on, no client reads.
--   2. log_funnel_event(step, source, plan, result, app_build, reason): SECURITY DEFINER, rejects unknown values,
--      keeps at most one row per user per step (and result / reason) per hour.
--   3. app_versions: the latest build, version name and platform per user, written by report_app_version() at most
--      once a day per user (sooner only when the build, version or platform changes).
--   4. Views (server only): funnel_weekly (with trials from subscription_events, period_type TRIAL),
--      funnel_offering_failures_weekly, app_versions_active (users by version, 7 and 28 days; 1.1.3+ only).
--   5. apex_funnel_purge(): deletes funnel rows older than 180 days and app versions not seen for 180 days; run
--      daily by pg_cron when it is installed (it is live since the location-sharing migration).
begin;

do $$
begin
  if to_regclass('public.subscription_events') is null or to_regclass('public.profiles') is null then
    raise exception 'funnel_events migration stopped, nothing changed. Missing: subscription_events (2026-11-22_apex_pro.sql) or profiles';
  end if;
end $$;

-- 1. funnel_events ---------------------------------------------------------------------------------------------------
create table if not exists public.funnel_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  step       text not null check (step in ('trial_seen', 'plans_seen', 'out_of_scans_seen', 'try_tapped', 'purchase_tapped',
                                           'purchase_result', 'offering_loaded', 'offering_failed')),
  source     text not null check (source in ('onboarding', 'plans', 'out_of_scans', 'settings')),
  plan       text check (plan in ('annual', 'monthly')),
  result     text check (result in ('success', 'cancelled', 'pending', 'offline', 'failed', 'trial', 'no_trial')),
  reason     text check (reason in ('no_current_offering', 'timeout', 'sdk_error', 'no_packages', 'not_signed_in', 'billing_disabled')),
  app_build  integer check (app_build between 1 and 100000000),
  created_at timestamptz not null default now(),
  -- which fields each step may carry
  check (case step
    when 'purchase_result' then result in ('success', 'cancelled', 'pending', 'offline', 'failed') and reason is null
    when 'offering_loaded' then result in ('trial', 'no_trial') and reason is null and plan is null
    when 'offering_failed' then reason is not null and result is null and plan is null
    when 'try_tapped' then result is null and reason is null
    when 'purchase_tapped' then result is null and reason is null
    else result is null and reason is null and plan is null
  end)
);
create index if not exists funnel_events_user_step on public.funnel_events (user_id, step, created_at desc);
create index if not exists funnel_events_created_at on public.funnel_events (created_at);
alter table public.funnel_events enable row level security;
revoke all on public.funnel_events from public, anon, authenticated;
grant all on public.funnel_events to service_role;
comment on table public.funnel_events is
  'Purchase funnel steps (D65). Written only by log_funnel_event (user id from auth.uid()); no client reads. Kept 180 days.';

create or replace function public.log_funnel_event(
  p_step text, p_source text, p_plan text default null, p_result text default null, p_app_build integer default null,
  p_reason text default null)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return false; end if;                       -- guests are not logged
  if p_step is null or p_step not in ('trial_seen', 'plans_seen', 'out_of_scans_seen', 'try_tapped', 'purchase_tapped',
                                      'purchase_result', 'offering_loaded', 'offering_failed') then
    raise exception 'log_funnel_event: unknown step' using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('onboarding', 'plans', 'out_of_scans', 'settings') then
    raise exception 'log_funnel_event: unknown source' using errcode = '22023';
  end if;
  if p_plan is not null and p_plan not in ('annual', 'monthly') then
    raise exception 'log_funnel_event: unknown plan' using errcode = '22023';
  end if;
  if p_result is not null and p_result not in ('success', 'cancelled', 'pending', 'offline', 'failed', 'trial', 'no_trial') then
    raise exception 'log_funnel_event: unknown result' using errcode = '22023';
  end if;
  if p_reason is not null and p_reason not in ('no_current_offering', 'timeout', 'sdk_error', 'no_packages', 'not_signed_in', 'billing_disabled') then
    raise exception 'log_funnel_event: unknown reason' using errcode = '22023';
  end if;
  if p_app_build is not null and (p_app_build < 1 or p_app_build > 100000000) then
    raise exception 'log_funnel_event: bad app build' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then return false; end if;

  -- at most one row per user, step, result and reason per hour (a success after a cancel in the same hour is kept)
  perform pg_advisory_xact_lock(hashtext('apex_funnel:' || v_uid::text || ':' || p_step || ':' || coalesce(p_result, '') || ':' || coalesce(p_reason, '')));
  if exists (select 1 from public.funnel_events
              where user_id = v_uid and step = p_step and result is not distinct from p_result and reason is not distinct from p_reason
                and created_at > now() - interval '1 hour') then
    return false;
  end if;
  begin
    insert into public.funnel_events (user_id, step, source, plan, result, reason, app_build)
    values (v_uid, p_step, p_source, p_plan, p_result, p_reason, p_app_build);
  exception when check_violation then
    raise exception 'log_funnel_event: these values do not go with this step' using errcode = '22023';
  end;
  return true;
end $$;

-- 2. app_versions (a table, not a profiles column: profiles has column grants and guard triggers, and this stays
--    server-only) ------------------------------------------------------------------------------------------------------
create table if not exists public.app_versions (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  build        integer check (build between 1 and 100000000),
  version_name text check (version_name ~ '^[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$'),
  platform     text not null check (platform in ('android', 'ios', 'web')),
  last_seen_at timestamptz not null default now()
);
create index if not exists app_versions_last_seen on public.app_versions (last_seen_at);
alter table public.app_versions enable row level security;
revoke all on public.app_versions from public, anon, authenticated;
grant all on public.app_versions to service_role;
comment on table public.app_versions is
  'Latest app build per user (D65), from 1.1.3 / 39 on. Written by report_app_version (user id from auth.uid()). No device id, IP or location.';

create or replace function public.report_app_version(p_build integer, p_version_name text, p_platform text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_row public.app_versions;
begin
  if v_uid is null then return false; end if;
  if p_platform is null or p_platform not in ('android', 'ios', 'web') then
    raise exception 'report_app_version: unknown platform' using errcode = '22023';
  end if;
  if p_build is not null and (p_build < 1 or p_build > 100000000) then
    raise exception 'report_app_version: bad build' using errcode = '22023';
  end if;
  if p_version_name is not null and p_version_name !~ '^[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$' then
    raise exception 'report_app_version: bad version name' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then return false; end if;
  select * into v_row from public.app_versions where user_id = v_uid for update;
  if found and v_row.last_seen_at > now() - interval '1 day'
     and v_row.build is not distinct from p_build and v_row.version_name is not distinct from p_version_name
     and v_row.platform = p_platform then
    return false;                                                   -- seen today, nothing new
  end if;
  insert into public.app_versions (user_id, build, version_name, platform, last_seen_at)
  values (v_uid, p_build, p_version_name, p_platform, now())
  on conflict (user_id) do update
     set build = excluded.build, version_name = excluded.version_name, platform = excluded.platform, last_seen_at = now();
  return true;
end $$;

-- 3. Views (server only) ---------------------------------------------------------------------------------------------
-- Distinct users per week and source who reached each step; the row with source 'all' also has the trials RevenueCat
-- reported that week (subscription_events, period_type TRIAL, INITIAL_PURCHASE), real and sandbox apart.
create or replace view public.funnel_weekly as
with f as (
  select date_trunc('week', created_at)::date as week, source, user_id, step, result
    from public.funnel_events
), agg as (
  select week, coalesce(source, 'all') as source,
         count(distinct user_id) filter (where step = 'offering_loaded') as offering_loaded,
         count(distinct user_id) filter (where step = 'offering_loaded' and result = 'trial') as offering_with_trial,
         count(distinct user_id) filter (where step = 'offering_failed') as offering_failed,
         count(distinct user_id) filter (where step = 'trial_seen') as trial_seen,
         count(distinct user_id) filter (where step = 'plans_seen') as plans_seen,
         count(distinct user_id) filter (where step = 'out_of_scans_seen') as out_of_scans_seen,
         count(distinct user_id) filter (where step = 'try_tapped') as try_tapped,
         count(distinct user_id) filter (where step = 'purchase_tapped') as purchase_tapped,
         count(distinct user_id) filter (where step = 'purchase_result' and result = 'success') as purchase_success,
         count(distinct user_id) filter (where step = 'purchase_result' and result = 'cancelled') as purchase_cancelled,
         count(distinct user_id) filter (where step = 'purchase_result' and result in ('failed', 'offline', 'pending')) as purchase_other
    from f
   group by grouping sets ((week, source), (week))
), trials as (
  select date_trunc('week', event_timestamp)::date as week,
         count(distinct user_id) filter (where not is_sandbox) as trials_started,
         count(distinct user_id) filter (where is_sandbox) as trials_started_sandbox
    from public.subscription_events
   where period_type = 'TRIAL' and event_type = 'INITIAL_PURCHASE'
   group by 1
)
select coalesce(a.week, t.week) as week, coalesce(a.source, 'all') as source,
       coalesce(a.offering_loaded, 0) as offering_loaded, coalesce(a.offering_with_trial, 0) as offering_with_trial,
       coalesce(a.offering_failed, 0) as offering_failed, coalesce(a.trial_seen, 0) as trial_seen,
       coalesce(a.plans_seen, 0) as plans_seen, coalesce(a.out_of_scans_seen, 0) as out_of_scans_seen,
       coalesce(a.try_tapped, 0) as try_tapped, coalesce(a.purchase_tapped, 0) as purchase_tapped,
       coalesce(a.purchase_success, 0) as purchase_success, coalesce(a.purchase_cancelled, 0) as purchase_cancelled,
       coalesce(a.purchase_other, 0) as purchase_other,
       case when coalesce(a.source, 'all') = 'all' then coalesce(t.trials_started, 0) end as trials_started,
       case when coalesce(a.source, 'all') = 'all' then coalesce(t.trials_started_sandbox, 0) end as trials_started_sandbox
  from agg a
  full join trials t on t.week = a.week and a.source = 'all'
 order by 1 desc, (coalesce(a.source, 'all') = 'all') desc, 2;
comment on view public.funnel_weekly is 'D65: purchase funnel by week and source (distinct users). App builds 1.1.3 (39) and later only.';

create or replace view public.funnel_offering_failures_weekly as
select date_trunc('week', created_at)::date as week, reason, source,
       count(distinct user_id) as users, count(*) as events
  from public.funnel_events
 where step = 'offering_failed'
 group by 1, 2, 3
 order by 1 desc, 4 desc;
comment on view public.funnel_offering_failures_weekly is 'D65: why the plans could not load, by week. 1.1.3 (39) and later only.';

create or replace view public.app_versions_active as
select platform, build, version_name,
       count(*) filter (where last_seen_at > now() - interval '7 days') as users_7d,
       count(*) filter (where last_seen_at > now() - interval '28 days') as users_28d
  from public.app_versions
 where last_seen_at > now() - interval '28 days'
 group by 1, 2, 3
 order by 5 desc, 2 desc nulls last;
comment on view public.app_versions_active is
  'D65: active users by app version, last 7 and 28 days. 1.1.3+ ONLY: builds before 39 (1.0.24, 1.1.0-1.1.2) never report, so they are missing here; use Play Console for those.';

revoke all on public.funnel_weekly, public.funnel_offering_failures_weekly, public.app_versions_active from public, anon, authenticated;
grant select on public.funnel_weekly, public.funnel_offering_failures_weekly, public.app_versions_active to service_role;

-- 4. Retention -------------------------------------------------------------------------------------------------------
create or replace function public.apex_funnel_purge()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n1 integer; n2 integer;
begin
  delete from public.funnel_events where created_at < now() - interval '180 days';
  get diagnostics n1 = row_count;
  delete from public.app_versions where last_seen_at < now() - interval '180 days';
  get diagnostics n2 = row_count;
  return n1 + n2;
end $$;

-- grants
revoke all on function public.log_funnel_event(text, text, text, text, integer, text) from public, anon, authenticated;
revoke all on function public.report_app_version(integer, text, text) from public, anon, authenticated;
revoke all on function public.apex_funnel_purge() from public, anon, authenticated;
grant execute on function public.log_funnel_event(text, text, text, text, integer, text) to authenticated, service_role;
grant execute on function public.report_app_version(integer, text, text) to authenticated, service_role;
grant execute on function public.apex_funnel_purge() to service_role;

-- daily at 03:23 UTC when pg_cron is installed (cron.schedule with an existing name replaces that job)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') or to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('apex-funnel-purge', '23 3 * * *', 'select public.apex_funnel_purge()');
  else
    raise notice 'pg_cron is not installed: run "select public.apex_funnel_purge();" by hand once a month (APPLY_funnel_events.md).';
  end if;
end $$;

commit;
