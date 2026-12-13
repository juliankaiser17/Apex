-- Rollback of 2026-12-14_local_rarity_private.sql: puts back the live state of 2026-12-13 exactly
-- (public read policy, qual true, role PUBLIC; every table privilege for anon and authenticated; no table comment).
-- Writes stay blocked for clients by RLS (there is no write policy), as before.
begin;

grant all on public.vehicle_local_rarity_aggregates to anon, authenticated, service_role;
drop policy if exists "Aggregates are viewable by everyone." on public.vehicle_local_rarity_aggregates;
create policy "Aggregates are viewable by everyone." on public.vehicle_local_rarity_aggregates
  for select using (true);
comment on table public.vehicle_local_rarity_aggregates is null;

commit;
