-- Update 1 app config for clients (plan 2026-12-10). NOT applied: the owner applies it (APPLY_app_config.md).
--
-- get_app_config() lets the app read exactly two settings from apex_settings (which stays closed to clients):
--   min_supported_version_code  Android versionCode below which the app shows "Please update Apex". Seeded '32'
--                               (1.0.24, the live build), so nothing is blocked. Raise it only after the new build is
--                               live and most users have it.
--   scan_tiers_live             'true' once the 5 / 20 / 300 scan limits (2026-12-06_scan_tiers.sql) are enforced.
--                               The plans screen only lists the scan perk then. Seeded 'false'; flipped on release
--                               day in the same step as scan_tiers (APPLY_app_config.md), no app rebuild.
-- Any other apex_settings key (e.g. client_ip_source) is never returned.
-- Safe to run twice: seeds use "on conflict do nothing", so a value the owner already changed is kept.

begin;

-- Same definition as 2026-11-21_cost_guards.sql (live); only created here if it were missing.
create table if not exists public.apex_settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);
alter table public.apex_settings enable row level security;
revoke all on public.apex_settings from anon, authenticated;

insert into public.apex_settings (key, value) values
  ('min_supported_version_code', '32'),
  ('scan_tiers_live', 'false')
on conflict (key) do nothing;

create or replace function public.get_app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'min_supported_version_code',
      (select case when s.value ~ '^[0-9]{1,9}$' then s.value::int end
         from public.apex_settings s where s.key = 'min_supported_version_code'),
    'scan_tiers_live',
      coalesce((select s.value = 'true' from public.apex_settings s where s.key = 'scan_tiers_live'), false)
  )
$$;

revoke all on function public.get_app_config() from public;
grant execute on function public.get_app_config() to anon, authenticated;

commit;
