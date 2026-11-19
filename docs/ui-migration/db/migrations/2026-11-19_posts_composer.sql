-- Apex: post composer extras (UI migration work queue item 7; DECISIONS D16). NOT APPLIED by the app or by Claude.
-- Apply by hand in the Supabase SQL editor (steps in docs/ui-migration/db/APPLY_posts_composer.md).
--
-- Written against the live `public.posts` columns in docs/ui-migration/db/posts_columns.txt (2026-11-19):
--   id, user_id, car_id, caption, likes_count, comments_count, created_at, media_type, media_url, thumbnail_url,
--   updated_at.
--
-- Additive only:
--   * new columns on public.posts with defaults that equal today's behaviour (every existing row stays public,
--     commentable by everyone, shareable, without a location);
--   * a new table public.post_media for up to 10 photos / videos per post (alt text and crop per item);
--   * new RLS policies for the new things only. Existing posts / post_comments policies are not touched; the two
--     new policies on those tables are RESTRICTIVE and only bite on the new non-default values
--     ("friends" visibility, "friends" / "nobody" comments), which no existing row has.
-- No renames, no drops, no type or default changes on existing columns. One transaction: all or nothing.
--
-- The app writes to: public.posts (as today) and, with COMPOSER_EXTRAS on, public.post_media.
-- Media files go to the existing storage bucket `social-media` under `<user id>/...` (as the old composer).

begin;

-- 0. Stop with a clear message if a table or column this migration relies on is not there.
do $$
declare
  missing text := '';
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'user_id') then
    missing := missing || ' posts.user_id';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'friend_requests' and column_name = 'sender_id') then
    missing := missing || ' friend_requests.sender_id';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'friend_requests' and column_name = 'receiver_id') then
    missing := missing || ' friend_requests.receiver_id';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'friend_requests' and column_name = 'status') then
    missing := missing || ' friend_requests.status';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'post_comments' and column_name = 'post_id') then
    missing := missing || ' post_comments.post_id';
  end if;
  if missing <> '' then
    raise exception 'posts_composer migration stopped, nothing changed. Missing:%', missing;
  end if;
end $$;

-- 1. New post options. NOT NULL with a constant default is a metadata-only change (no table rewrite).
alter table public.posts
  add column if not exists visibility          text        not null default 'public',
  add column if not exists comment_policy      text        not null default 'everyone',
  add column if not exists allow_sharing       boolean     not null default true,
  add column if not exists show_location       boolean     not null default false,
  add column if not exists location_label      text,
  add column if not exists location_precision  text,
  add column if not exists location_visible_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'posts_visibility_check' and conrelid = 'public.posts'::regclass) then
    alter table public.posts add constraint posts_visibility_check check (visibility in ('public', 'friends'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'posts_comment_policy_check' and conrelid = 'public.posts'::regclass) then
    alter table public.posts add constraint posts_comment_policy_check check (comment_policy in ('everyone', 'friends', 'nobody'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'posts_location_precision_check' and conrelid = 'public.posts'::regclass) then
    alter table public.posts add constraint posts_location_precision_check check (location_precision is null or location_precision in ('exact', 'approx'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'posts_location_label_length_check' and conrelid = 'public.posts'::regclass) then
    alter table public.posts add constraint posts_location_label_length_check check (location_label is null or char_length(location_label) <= 80);
  end if;
end $$;

-- 2. Up to 10 photos / videos per post, with alt text and crop. The first item is also written to
--    posts.media_url / thumbnail_url, so the current feed keeps working without reading this table.
create table if not exists public.post_media (
  id            uuid        primary key default uuid_generate_v4(),
  post_id       uuid        not null references public.posts (id) on delete cascade,
  item_index    smallint    not null check (item_index between 0 and 9),
  media_type    text        not null default 'image' check (media_type in ('image', 'video')),
  media_url     text        not null,
  thumbnail_url text,
  alt_text      text        check (alt_text is null or char_length(alt_text) <= 300),
  aspect        text        not null default 'original' check (aspect in ('1:1', '4:5', '16:9', 'original')),
  created_at    timestamptz not null default timezone('utc'::text, now()),
  unique (post_id, item_index)
);
create index if not exists post_media_post_id_idx on public.post_media (post_id);

alter table public.post_media enable row level security;
grant select on public.post_media to anon, authenticated;
grant insert, update, delete on public.post_media to authenticated;

-- Read: whoever can read the post (the sub-select runs under the posts policies, so this follows them).
drop policy if exists post_media_select on public.post_media;
create policy post_media_select on public.post_media
  for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_media.post_id));

-- Write: only the post's author.
drop policy if exists post_media_insert on public.post_media;
create policy post_media_insert on public.post_media
  for insert to authenticated
  with check (exists (select 1 from public.posts p where p.id = post_media.post_id and p.user_id = auth.uid()));

drop policy if exists post_media_update on public.post_media;
create policy post_media_update on public.post_media
  for update to authenticated
  using (exists (select 1 from public.posts p where p.id = post_media.post_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.posts p where p.id = post_media.post_id and p.user_id = auth.uid()));

drop policy if exists post_media_delete on public.post_media;
create policy post_media_delete on public.post_media
  for delete to authenticated
  using (exists (select 1 from public.posts p where p.id = post_media.post_id and p.user_id = auth.uid()));

-- 3. "Friends" visibility, enforced on the server. RESTRICTIVE: it narrows what the existing (unchanged) posts
--    SELECT policies allow; rows with visibility 'public' (all existing rows) pass exactly as today.
--    Only has an effect if RLS is enabled on public.posts (check with query 4 in the APPLY guide; this
--    migration does not switch it on, because that would change today's behaviour).
drop policy if exists posts_visibility_friends on public.posts;
create policy posts_visibility_friends on public.posts
  as restrictive
  for select to anon, authenticated
  using (
    visibility = 'public'
    or user_id = auth.uid()
    or exists (
      select 1 from public.friend_requests f
      where f.status = 'accepted'
        and ((f.sender_id = auth.uid() and f.receiver_id = posts.user_id)
          or (f.receiver_id = auth.uid() and f.sender_id = posts.user_id))
    )
  );

-- 4. "Who can comment", enforced on the server. RESTRICTIVE on INSERT only; posts with comment_policy
--    'everyone' (all existing rows) pass exactly as today. The author can always comment on their own post.
drop policy if exists post_comments_comment_policy on public.post_comments;
create policy post_comments_comment_policy on public.post_comments
  as restrictive
  for insert to authenticated
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_comments.post_id
        and (
          p.user_id = auth.uid()
          or p.comment_policy = 'everyone'
          or (p.comment_policy = 'friends' and exists (
                select 1 from public.friend_requests f
                where f.status = 'accepted'
                  and ((f.sender_id = auth.uid() and f.receiver_id = p.user_id)
                    or (f.receiver_id = auth.uid() and f.sender_id = p.user_id))))
        )
    )
  );

commit;
