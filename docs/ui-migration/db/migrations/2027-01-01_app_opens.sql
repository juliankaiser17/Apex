-- App opens, daily active users and weekly retention (owner 2027-01-01). NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_app_opens.md. Undo: 2027-01-01_app_opens_rollback.sql.
-- Needs: profiles (live). Not a protected change.
--
-- Why: today nothing records that someone opened the app, so daily active users and retention can only be guessed
-- from sign-in refreshes and scans.
--
-- What it adds (the app sends from the build that carries src/features/funnel/appOpens.ts; older builds send nothing):
--   1. app_opens: one row per app open (cold start after sign-in, or coming back to the foreground) of a signed-in
--      user. The user id is set by the server (auth.uid()). Only the platform, the app build and whether it was a
--      resume. No device id, IP, location. RLS on, no client reads.
--   2. log_app_open(platform, app_build, resumed): SECURITY DEFINER, keeps at most one row per user per 30 minutes.
--   3. Views (server only, days in Asia/Kolkata): app_daily_active, app_weekly_retention (cohort = the week an account
--      was made, week_n = weeks after it, share of the cohort that opened the app in that week).
--   4. apex_app_opens_purge(): deletes rows older than 400 days; daily by pg_cron when it is installed.
begin;

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'app_opens migration stopped, nothing changed. Missing: profiles';
  end if;
end $$;

-- 1. app_opens -------------------------------------------------------------------------------------------------------
create table if not exists public.app_opens (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  opened_at  timestamptz not null default now(),
  platform   text not null check (platform in ('android', 'ios', 'web')),
  app_build  integer check (app_build between 1 and 100000000),
  resumed    boolean not null default false
);
create index if not exists app_opens_user_time on public.app_opens (user_id, opened_at desc);
create index if not exists app_opens_time on public.app_opens (opened_at);
alter table public.app_opens enable row level security;
revoke all on public.app_opens from public, anon, authenticated;
grant all on public.app_opens to service_role;
comment on table public.app_opens is
  'App opens of signed-in users (2027-01-01). Written only by log_app_open (user id from auth.uid()), at most one row per user per 30 minutes; no client reads. Kept 400 days.';

create or replace function public.log_app_open(p_platform text, p_app_build integer default null, p_resumed boolean default false)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return false; end if;                       -- guests are not logged
  if p_platform is null or p_platform not in ('android', 'ios', 'web') then
    raise exception 'log_app_open: unknown platform' using errcode = '22023';
  end if;
  if p_app_build is not null and (p_app_build < 1 or p_app_build > 100000000) then
    raise exception 'log_app_open: bad app build' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then return false; end if;

  perform pg_advisory_xact_lock(hashtext('apex_app_open:' || v_uid::text));
  if exists (select 1 from public.app_opens where user_id = v_uid and opened_at > now() - interval '30 minutes') then
    return false;
  end if;
  insert into public.app_opens (user_id, platform, app_build, resumed)
  values (v_uid, p_platform, p_app_build, coalesce(p_resumed, false));
  return true;
end $$;

-- 2. Views -----------------------------------------------------------------------------------------------------------
create or replace view public.app_daily_active as
select (opened_at at time zone 'Asia/Kolkata')::date as day,
       count(distinct user_id) as users,
       count(distinct user_id) filter (where platform = 'android') as android,
       count(distinct user_id) filter (where platform = 'ios') as ios,
       count(*) as opens
  from public.app_opens
 group by 1
 order by 1 desc;
comment on view public.app_daily_active is 'Users who opened the app each day (IST). Builds with app-open tracking only.';

create or replace view public.app_weekly_retention as
with cohort as (
  select p.id as user_id, date_trunc('week', (p.created_at at time zone 'Asia/Kolkata'))::date as cohort_week
    from public.profiles p
   where p.created_at >= (select min(opened_at) from public.app_opens) - interval '7 days'
), active as (
  select distinct user_id, date_trunc('week', (opened_at at time zone 'Asia/Kolkata'))::date as active_week
    from public.app_opens
)
select c.cohort_week,
       ((a.active_week - c.cohort_week) / 7) as week_n,
       (select count(*) from cohort c2 where c2.cohort_week = c.cohort_week) as cohort_size,
       count(distinct a.user_id) as active_users,
       round(100.0 * count(distinct a.user_id) / nullif((select count(*) from cohort c2 where c2.cohort_week = c.cohort_week), 0), 1) as active_pct
  from cohort c
  join active a on a.user_id = c.user_id and a.active_week >= c.cohort_week
 group by c.cohort_week, a.active_week
 order by c.cohort_week desc, week_n;
comment on view public.app_weekly_retention is
  'Weekly retention: of the accounts made in cohort_week (Mon-Sun, IST), the share that opened the app in week week_n after it (0 = the sign-up week). Only builds with app-open tracking report, so early weeks undercount.';

revoke all on public.app_daily_active, public.app_weekly_retention from public, anon, authenticated;
grant select on public.app_daily_active, public.app_weekly_retention to service_role;

-- 3. Purge -----------------------------------------------------------------------------------------------------------
create or replace function public.apex_app_opens_purge()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  delete from public.app_opens where opened_at < now() - interval '400 days';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.log_app_open(text, integer, boolean) from public, anon, authenticated;
revoke all on function public.apex_app_opens_purge() from public, anon, authenticated;
grant execute on function public.log_app_open(text, integer, boolean) to authenticated, service_role;
grant execute on function public.apex_app_opens_purge() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') or to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('apex-app-opens-purge', '41 3 * * *', 'select public.apex_app_opens_purge()');
  else
    raise notice 'pg_cron is not installed: run select public.apex_app_opens_purge(); once a month';
  end if;
end $$;

commit;
