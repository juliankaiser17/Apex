-- Undo 2026-12-06_feed_preferences.sql: drops the table (saved feed filters are deleted) and its trigger function.
begin;

drop table if exists public.feed_preferences;
drop function if exists public.apex_feed_prefs_touch();

commit;
