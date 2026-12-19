-- Apex: undo 2026-12-20_post_likes_author_link.sql (post_likes.user_id points at public.profiles again).
-- Warning: this brings back the second posts-to-profiles link, and with it the empty feed in app versions whose
-- feed query does not name its link.
begin;

alter table public.post_likes drop constraint if exists post_likes_user_id_fkey;
alter table public.post_likes
  add constraint post_likes_user_id_fkey foreign key (user_id) references public.profiles (id) on delete cascade;

commit;

notify pgrst, 'reload schema';
