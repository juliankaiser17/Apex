-- OPTIONAL, owner decision (DECISIONS D20). NOT APPLIED by the app or by Claude. Run only AFTER
-- 2026-11-20_location_sharing.sql. Undo: 2026-11-20_location_sharing_legacy_hidden_rollback.sql.
--
-- Why: until now the app's direct garage upsert (src/store/useApexStore.ts, protected) sent the spot's coordinates
-- even when the user picked Hidden on the post-a-spot screen; the scan RPC itself got none. So some Hidden spots
-- from before the migration may show a (phone-blurred, 1.5-2.2 km) point to everyone. D19 C keeps old spots as
-- they are; this file is the one exception, for spots their owner marked Hidden.
--
-- What it does: for garage rows whose specs say privacyLevel = 'no_hunt_private' and that still have coordinates,
-- it moves those coordinates into the owner-only spot_locations table (mode 'hidden') and clears
-- garage.latitude/longitude. Nothing is deleted: the coordinates are also kept in apex_legacy_hidden_log so the
-- rollback can put them back. Check first how many rows it touches: check query 8 in APPLY_location_sharing.md.

begin;

do $$
begin
  if to_regclass('public.spot_locations') is null then
    raise exception 'legacy_hidden stopped, nothing changed: run 2026-11-20_location_sharing.sql first.';
  end if;
end $$;

create table if not exists public.apex_legacy_hidden_log (
  card_id  uuid primary key,
  lat      double precision not null,
  lng      double precision not null,
  moved_at timestamptz not null default now()
);
alter table public.apex_legacy_hidden_log enable row level security;
revoke all on public.apex_legacy_hidden_log from public, anon, authenticated;   -- no policy: nobody but the owner of the database reads it

with legacy as (
  select g.id, g.user_id, g.latitude, g.longitude
    from public.garage g
   where to_jsonb(g) #>> '{specs,privacyLevel}' = 'no_hunt_private'
     and g.latitude is not null and g.longitude is not null
     and g.latitude between -90 and 90 and g.longitude between -180 and 180
     and not exists (select 1 from public.spot_locations s where s.card_id = g.id)
), logged as (
  insert into public.apex_legacy_hidden_log (card_id, lat, lng)
  select id, latitude, longitude from legacy
  on conflict (card_id) do nothing
  returning card_id
)
insert into public.spot_locations (card_id, user_id, lat, lng, mode, captured_at, publish_at)
select l.id, l.user_id, l.latitude, l.longitude, 'hidden', now(), now()
  from legacy l
on conflict (card_id) do nothing;

-- The garage trigger sees the hidden spot_locations row and clears the public columns.
update public.garage g
   set latitude = null, longitude = null
  from public.apex_legacy_hidden_log h
 where h.card_id = g.id and g.latitude is not null;

commit;
