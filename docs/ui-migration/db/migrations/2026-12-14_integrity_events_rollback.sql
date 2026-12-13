-- Rollback of 2026-12-14_integrity_events.sql (the counts are lost). With the table gone, the server's monitor
-- write fails quietly; scans are not affected.
begin;
drop function if exists public.integrity_record_event(uuid, text, text, text, text);
drop table if exists public.integrity_events;
commit;
