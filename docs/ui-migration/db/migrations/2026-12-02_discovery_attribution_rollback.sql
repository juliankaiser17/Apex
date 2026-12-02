-- Rollback for 2026-12-02_discovery_attribution.sql.
-- Removes the RPC function, RLS read policy, and authenticated grant; preserves collected user_discovery_sources rows inert.
begin;
drop function if exists public.record_discovery_source(text);
drop policy if exists "apex_discovery_own_read" on public.user_discovery_sources;
revoke select on public.user_discovery_sources from anon, authenticated;
commit;
