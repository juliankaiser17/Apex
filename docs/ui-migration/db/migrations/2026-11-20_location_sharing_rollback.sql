-- Rollback for 2026-11-20_location_sharing.sql. NOT APPLIED by the app or by Claude.
-- Removes only what that migration added. Before dropping anything it puts the PUBLIC point (never the true one)
-- back into garage.latitude/longitude for Approx. spots, and the label back into posts.location_label, so the app
-- keeps showing what it showed. Hidden spots stay without coordinates. WARNING: the true positions in
-- spot_locations and every user's saved sharing setting (profiles.location_sharing) are deleted. Switch the app's
-- location-sharing wiring off first (see APPLY_location_sharing.md).

begin;

-- 1. Stop the job first, so nothing publishes halfway through.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from cron.job where jobname = 'apex-publish-locations') then
    perform cron.unschedule('apex-publish-locations');
  end if;
end $$;

-- 2. Triggers off, then copy the public values back.
drop trigger if exists zz_apex_location_guard on public.garage;
drop trigger if exists zz_apex_location_guard on public.posts;

do $$
begin
  if to_regclass('public.spot_locations') is not null then
    update public.garage g
       set latitude = s.public_lat, longitude = s.public_lng
      from public.spot_locations s
     where s.card_id = g.id and s.mode = 'approx' and s.public_lat is not null;
  end if;
  if to_regclass('public.post_locations') is not null then
    update public.posts p
       set location_label = l.label, location_visible_at = l.visible_at
      from public.post_locations l
     where l.post_id = p.id and p.show_location;
  end if;
end $$;

-- 3. Drop what the migration created.
drop function if exists public.apex_publish_due_locations();
drop function if exists public.apex_post_location_guard();
drop function if exists public.apex_garage_location_guard();
drop function if exists public.apex_ring_point(double precision, double precision);
drop function if exists public.apex_distance_m(double precision, double precision, double precision, double precision);
drop function if exists public.set_location_sharing(text);
drop table if exists public.post_locations;
drop table if exists public.spot_locations;

alter table public.profiles drop constraint if exists profiles_location_sharing_check;
alter table public.profiles drop column if exists location_sharing;

commit;
