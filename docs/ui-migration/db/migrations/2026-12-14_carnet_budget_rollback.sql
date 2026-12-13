-- Rollback of 2026-12-14_carnet_budget.sql. Removes the CarNET tables and functions (usage counts and kept answers
-- are lost). With the tables gone /api/analyze can no longer take a slot, so it never calls CarNET (every scan uses
-- the current pipeline) even if CARNET_ENABLED=true.
begin;
drop function if exists public.carnet_record_answer(text, text, text, text, text, numeric, text);
drop function if exists public.carnet_count_path(text, integer);
drop function if exists public.carnet_take_slot(integer, integer, integer, integer);
drop function if exists public.carnet_day(integer);
drop table if exists public.carnet_answers;
drop table if exists public.carnet_usage;
commit;
