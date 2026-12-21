-- Undo 2026-12-21_funnel_events.sql (D65). NOT APPLIED by Claude. One transaction. Deletes every funnel row and app
-- version (nothing else reads them). Apps that still call the two functions get "function does not exist", which
-- they ignore (fire-and-forget).
begin;

do $$
begin
  if to_regprocedure('cron.unschedule(text)') is not null then
    if exists (select 1 from cron.job where jobname = 'apex-funnel-purge') then
      perform cron.unschedule('apex-funnel-purge');
    end if;
  end if;
end $$;

drop view if exists public.app_versions_active;
drop view if exists public.funnel_offering_failures_weekly;
drop view if exists public.funnel_weekly;
drop function if exists public.apex_funnel_purge();
drop function if exists public.report_app_version(integer, text, text);
drop function if exists public.log_funnel_event(text, text, text, text, integer, text);
drop table if exists public.app_versions;
drop table if exists public.funnel_events;

commit;
