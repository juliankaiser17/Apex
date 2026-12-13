-- Undo 2026-12-13_location_grid.sql. NOT APPLIED by the app or by Claude (docs/ui-migration/db/APPLY_prerelease_security.md).
-- Restores apex_ring_point exactly as in 2026-11-20_location_sharing.sql (random point 0.8-2.5 km away) and drops
-- apex_grid_point. New spots get ring points again.
-- KEPT on purpose: points already moved to a grid centre stay there. Re-randomising them would show a second, different
-- point for the same spot (two points narrow the true place). If you really want ring points back for them, that is a
-- separate, explicit step.
begin;

create or replace function public.apex_ring_point(p_lat double precision, p_lng double precision,
                                                  out lat double precision, out lng double precision)
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  r_min constant double precision := 800;
  r_max constant double precision := 2500;
  earth constant double precision := 6371008.8;
  d     double precision := sqrt(r_min * r_min + random() * (r_max * r_max - r_min * r_min));
  brg   double precision := random() * 2 * pi();
  phi1  double precision := radians(p_lat);
  lam1  double precision := radians(p_lng);
  delta double precision := d / earth;
  phi2  double precision;
  lam2  double precision;
begin
  phi2 := asin(sin(phi1) * cos(delta) + cos(phi1) * sin(delta) * cos(brg));
  lam2 := lam1 + atan2(sin(brg) * sin(delta) * cos(phi1), cos(delta) - sin(phi1) * sin(phi2));
  lat := round(degrees(phi2)::numeric, 6)::double precision;
  lng := round((mod((degrees(lam2) + 540)::numeric, 360) - 180), 6)::double precision;
end $$;

revoke all on function public.apex_ring_point(double precision, double precision) from public, anon, authenticated;
grant execute on function public.apex_ring_point(double precision, double precision) to service_role;
comment on function public.apex_ring_point(double precision, double precision) is null;

drop function if exists public.apex_grid_point(double precision, double precision);

commit;
