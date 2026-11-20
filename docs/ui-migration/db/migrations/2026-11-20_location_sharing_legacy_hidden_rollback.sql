-- Rollback for 2026-11-20_location_sharing_legacy_hidden.sql. NOT APPLIED by the app or by Claude.
-- Puts the old (phone-blurred) coordinates of those Hidden spots back where everyone can read them, as before.
-- Run it BEFORE 2026-11-20_location_sharing_rollback.sql if you undo both.

begin;

do $$
begin
  if to_regclass('public.apex_legacy_hidden_log') is null then
    raise exception 'legacy_hidden rollback stopped, nothing changed: apex_legacy_hidden_log does not exist.';
  end if;
end $$;

-- The location trigger would keep these Hidden; switch it off for this one statement only.
do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'zz_apex_location_guard' and tgrelid = 'public.garage'::regclass) then
    alter table public.garage disable trigger zz_apex_location_guard;
  end if;
end $$;

update public.garage g
   set latitude = h.lat, longitude = h.lng
  from public.apex_legacy_hidden_log h
 where h.card_id = g.id;

do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'zz_apex_location_guard' and tgrelid = 'public.garage'::regclass) then
    alter table public.garage enable trigger zz_apex_location_guard;
  end if;
end $$;

delete from public.spot_locations s using public.apex_legacy_hidden_log h where s.card_id = h.card_id;
drop table public.apex_legacy_hidden_log;

commit;
