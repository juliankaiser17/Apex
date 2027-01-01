-- Undo 2027-01-01_app_opens.sql: removes the app-open rows, the views, the functions and the cron job.
begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('apex-app-opens-purge') where exists (select 1 from cron.job where jobname = 'apex-app-opens-purge');
  end if;
end $$;
drop view if exists public.app_weekly_retention;
drop view if exists public.app_daily_active;
drop function if exists public.log_app_open(text, integer, boolean);
drop function if exists public.apex_app_opens_purge();
drop table if exists public.app_opens;
commit;
