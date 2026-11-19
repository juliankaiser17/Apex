-- Rollback for 2026-11-19_posts_composer.sql. NOT APPLIED by the app or by Claude.
-- Removes only what that migration added. WARNING: this deletes the data in the new columns and every row of
-- public.post_media (extra photos, alt text, crop, visibility / comment / sharing / location choices). Posts
-- themselves, their first photo (posts.media_url) and captions stay. Switch COMPOSER_EXTRAS off in the app first.

begin;

drop policy if exists post_comments_comment_policy on public.post_comments;
drop policy if exists posts_visibility_friends on public.posts;

drop table if exists public.post_media;

alter table public.posts
  drop constraint if exists posts_visibility_check,
  drop constraint if exists posts_comment_policy_check,
  drop constraint if exists posts_location_precision_check,
  drop constraint if exists posts_location_label_length_check;

alter table public.posts
  drop column if exists visibility,
  drop column if exists comment_policy,
  drop column if exists allow_sharing,
  drop column if exists show_location,
  drop column if exists location_label,
  drop column if exists location_precision,
  drop column if exists location_visible_at;

commit;
