# Applying the post composer migration (work queue item 7, DECISIONS D16)

Files: `migrations/2026-11-19_posts_composer.sql` (apply) and `migrations/2026-11-19_posts_composer_rollback.sql`
(undo). Written against `posts_columns.txt` (2026-11-19). Nothing in the app applies them.

**What the app writes to:** table `public.posts` (as today) and, once `COMPOSER_EXTRAS` is on, the new table
`public.post_media`. Media files: storage bucket `social-media`, path `<user id>/...` (as the old composer).

## Steps
1. Supabase dashboard → your project → **SQL Editor** → **New query**.
2. Optional but wise: run the read-only checks below first and save the output (a "before" picture).
3. Paste the whole of `2026-11-19_posts_composer.sql` and press **Run**. It runs in one transaction: either all
   of it is applied or nothing is.
   - If it stops with `posts_composer migration stopped, nothing changed. Missing: …`, a table or column it relies
     on has another name in your database. Nothing was changed; send me the message.
4. Run the read-only checks below and compare with the expected results.
5. Tell me it is applied. I switch `COMPOSER_EXTRAS` on in the app (until then the extra controls are hidden and
   the app writes only the columns it writes today).

**Undo:** paste and run `2026-11-19_posts_composer_rollback.sql`. It deletes the data in the new columns and in
`post_media` (posts, captions and their first photo stay). Switch `COMPOSER_EXTRAS` off first.

## Read-only checks (run after applying)
```sql
-- 1. posts has 7 new columns with these defaults: visibility 'public', comment_policy 'everyone',
--    allow_sharing true, show_location false; location_label / location_precision / location_visible_at null.
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'posts'
order by ordinal_position;

-- 2. post_media exists with 9 columns.
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'post_media'
order by ordinal_position;

-- 3. Policies: post_media_select / _insert / _update / _delete (PERMISSIVE), posts_visibility_friends and
--    post_comments_comment_policy (RESTRICTIVE), next to your existing policies, which are unchanged.
select tablename, policyname, permissive, cmd, roles
from pg_policies
where schemaname = 'public' and tablename in ('posts', 'post_media', 'post_comments')
order by tablename, policyname;

-- 4. Row-level security switched on? post_media must be true. If posts or post_comments show false, the two
--    restrictive policies have no effect there (the migration does not switch RLS on for existing tables).
select relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace and relname in ('posts', 'post_media', 'post_comments');

-- 5. Every existing post kept today's behaviour: one line, public / everyone / true / false, with your post count.
select visibility, comment_policy, allow_sharing, show_location, count(*)
from public.posts
group by 1, 2, 3, 4;

-- 6. The four new check constraints.
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.posts'::regclass and conname like 'posts\_%\_check' escape '\';
```
