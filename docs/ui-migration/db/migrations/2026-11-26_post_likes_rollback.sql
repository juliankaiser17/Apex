-- Apex: undo 2026-11-26_post_likes.sql (stored likes are deleted; posts.likes_count keeps its last value).
begin;
drop trigger if exists apex_post_likes_count on public.post_likes;
drop function if exists public.apex_post_likes_count();
drop table if exists public.post_likes;
commit;
