-- Part 0b (D57): Play Integrity monitor counts. The owner applies. Server-only (RLS on, no policies, no anon /
-- authenticated access); /api/analyze writes with the service-role key while INTEGRITY_MODE=monitor.
-- One row per user, day and outcome, with a count. Guests use the zero uuid. Kept 90 days.
-- Rollback: 2026-12-14_integrity_events_rollback.sql.
begin;

create table if not exists public.integrity_events (
  day              date not null default current_date,
  user_id          uuid not null default '00000000-0000-0000-0000-000000000000',
  tier             text not null,      -- TIER_1_CERTIFIED .. TIER_4_TAMPERED, or UNVERIFIED
  reason           text not null,      -- verified / no_token / no_credentials / timeout / hash_mismatch / ...
  app_verdict      text not null default '',
  device_verdicts  text not null default '',
  n                integer not null default 0,
  last_at          timestamptz not null default now(),
  primary key (day, user_id, tier, reason, app_verdict, device_verdicts)
);
create index if not exists integrity_events_user_idx on public.integrity_events (user_id, day);
alter table public.integrity_events enable row level security;
revoke all on public.integrity_events from public, anon, authenticated;
grant all on public.integrity_events to service_role;

create or replace function public.integrity_record_event(
  p_user_id uuid, p_tier text, p_reason text, p_app_verdict text, p_device_verdicts text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.integrity_events (user_id, tier, reason, app_verdict, device_verdicts, n)
  values (coalesce(p_user_id, '00000000-0000-0000-0000-000000000000'), left(coalesce(p_tier, 'UNVERIFIED'), 40),
          left(coalesce(p_reason, ''), 40), left(coalesce(p_app_verdict, ''), 40), left(coalesce(p_device_verdicts, ''), 120), 1)
  on conflict (day, user_id, tier, reason, app_verdict, device_verdicts)
  do update set n = public.integrity_events.n + 1, last_at = now();
  delete from public.integrity_events where day < current_date - 90;
end $$;

revoke all on function public.integrity_record_event(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.integrity_record_event(uuid, text, text, text, text) to service_role;

commit;
