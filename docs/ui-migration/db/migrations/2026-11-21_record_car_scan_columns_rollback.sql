-- Rollback for 2026-11-21_record_car_scan_columns.sql. NOT APPLIED by the app or by Claude.
-- Removes only what that migration added. WARNING: deletes the values in garage.image_hash, xp_awarded and caption
-- (written only by the scan RPC since the migration); cards, their XP (xp_earned) and everything else stay. After
-- this the scan RPC fails again on every call (B-5), and scans are saved by the app's direct upsert as before.

begin;

drop trigger if exists apex_garage_xp_compat on public.garage;
drop function if exists public.apex_garage_xp_compat();
drop index if exists public.garage_user_image_hash_idx;

alter table public.garage
  drop column if exists image_hash,
  drop column if exists xp_awarded,
  drop column if exists caption;

commit;
