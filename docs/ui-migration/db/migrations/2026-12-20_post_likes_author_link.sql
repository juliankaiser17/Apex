-- Apex: the feed loads again (owner report 2026-12-20, DECISIONS D63). Since 2026-11-26_post_likes.sql the server API
-- (PostgREST) sees two ways from posts to profiles: the author link (posts.user_id) and post_likes, whose primary key
-- (post_id, user_id) points at both tables, so the API treats it as a many-to-many link. The store's feed query asks
-- for `profiles ( … )` without naming a link, the API answers PGRST201 ("more than one relationship was found for
-- 'posts' and 'profiles'") and the feed stays empty, in every app version.
--
-- Fix: post_likes.user_id points at auth.users (id) instead of public.profiles (id). Same ids (profiles.id is the
-- auth user id), same delete-cascade, same rules (RLS policies and the like-count trigger are not touched). auth is
-- not an API schema, so post_likes no longer links posts to profiles and the unnamed `profiles ( … )` has one answer
-- again. Nothing in the app reads profiles through post_likes. post_comments keeps its link to profiles: the comment
-- list reads the author through it, and its primary key is its own id, so the API does not treat it as a second link.
--
-- The owner applies this in the SQL editor. Rollback: 2026-12-20_post_likes_author_link_rollback.sql.
begin;

alter table public.post_likes drop constraint if exists post_likes_user_id_fkey;
alter table public.post_likes
  add constraint post_likes_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade;

commit;

-- the API reads relationships once and keeps them: make it read them again now
notify pgrst, 'reload schema';
