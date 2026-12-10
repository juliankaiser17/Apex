-- Rollback for 2026-12-10_app_config.sql. The app treats a missing get_app_config() as "nothing to block" and
-- "scan limits not live", so this is safe at any time. apex_settings itself (cost_guards) is kept.
begin;
drop function if exists public.get_app_config();
delete from public.apex_settings where key in ('min_supported_version_code', 'scan_tiers_live');
commit;
