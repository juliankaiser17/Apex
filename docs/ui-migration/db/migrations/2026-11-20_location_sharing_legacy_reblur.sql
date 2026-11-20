-- OPTIONAL, owner decision (DECISIONS D20, OPEN_QUESTIONS B-15). NOT APPLIED by the app or by Claude.
-- Run only AFTER 2026-11-20_location_sharing.sql (and, if you use it, after ..._legacy_hidden.sql).
-- Undo: 2026-11-20_location_sharing_legacy_reblur_rollback.sql.
--
-- Why: spots from before the migration were blurred on the phone by applySpatialOffset (src/utils/privacyPipeline.ts),
-- whose offset is computed from the true coordinates themselves. Anyone who knows that public code can turn a stored
-- point back into a short list of 5-16 places, one of them within a few metres of the true spot (checked offline on
-- 2026-11-20, 5 of 5 test positions recovered to 2-6 m in about 0.2 s each). So "leave existing spots as they are"
-- (D19 C) leaves every old spot reversible.
--
-- What it does: every garage row that still shows coordinates and has no spot_locations row (= from before the
-- migration) gets a NEW public point, 800 m - 2.5 km from its current point in a random direction, picked once by the
-- server (not reversible: the randomness is not in any code). The current point is kept in the owner-only
-- spot_locations row (as the best position known for that spot) and in apex_legacy_reblur_log for the rollback.
-- Nothing is deleted. Pins of old spots move by 0.8-2.5 km once. Shown at once (these spots are old).

begin;

do $$
begin
  if to_regclass('public.spot_locations') is null then
    raise exception 'legacy_reblur stopped, nothing changed: run 2026-11-20_location_sharing.sql first.';
  end if;
end $$;

create table if not exists public.apex_legacy_reblur_log (
  card_id  uuid primary key,
  lat      double precision not null,
  lng      double precision not null,
  moved_at timestamptz not null default now()
);
alter table public.apex_legacy_reblur_log enable row level security;
revoke all on public.apex_legacy_reblur_log from public, anon, authenticated;   -- no policy: database owner only

with legacy as (
  select g.id, g.user_id, g.latitude, g.longitude
    from public.garage g
   where g.latitude is not null and g.longitude is not null
     and g.latitude between -90 and 90 and g.longitude between -180 and 180
     and not (g.latitude = 0 and g.longitude = 0)
     and not exists (select 1 from public.spot_locations s where s.card_id = g.id)
), logged as (
  insert into public.apex_legacy_reblur_log (card_id, lat, lng)
  select id, latitude, longitude from legacy
  on conflict (card_id) do nothing
  returning card_id
)
insert into public.spot_locations (card_id, user_id, lat, lng, mode, captured_at, public_lat, public_lng, publish_at, published_at)
select l.id, l.user_id, l.latitude, l.longitude, 'approx', now(), r.lat, r.lng, now(), now()
  from legacy l
  cross join lateral public.apex_ring_point(l.latitude, l.longitude) r
on conflict (card_id) do nothing;

-- The garage trigger now finds a published spot_locations row and writes its new public point.
update public.garage g
   set latitude = s.public_lat, longitude = s.public_lng
  from public.apex_legacy_reblur_log h
  join public.spot_locations s on s.card_id = h.card_id
 where h.card_id = g.id;

commit;
