-- Apex: likes are saved (owner report 2026-11-26, DECISIONS D41). Until now a like changed only the phone: there was
-- no likes table, so after a restart the like and its count were gone. Additive: one table, one trigger function.
-- The owner applies this in the SQL editor. Rollback: 2026-11-26_post_likes_rollback.sql.
begin;

create table if not exists public.post_likes (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_likes_user on public.post_likes (user_id);
alter table public.post_likes enable row level security;
revoke all on public.post_likes from anon, authenticated;
grant select, insert, delete on public.post_likes to authenticated;

-- read: likes on posts you can see (the posts table's own rules decide, e.g. friends-only)
drop policy if exists "apex_post_likes_read" on public.post_likes;
create policy "apex_post_likes_read" on public.post_likes for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
-- like: only as yourself, only a post you can see
drop policy if exists "apex_post_likes_insert" on public.post_likes;
create policy "apex_post_likes_insert" on public.post_likes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = post_id));
-- unlike: only your own like
drop policy if exists "apex_post_likes_delete" on public.post_likes;
create policy "apex_post_likes_delete" on public.post_likes for delete to authenticated
  using (user_id = auth.uid());

-- posts.likes_count follows the table (people cannot update other people's posts, so a trigger does it)
create or replace function public.apex_post_likes_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.posts set likes_count = coalesce(likes_count, 0) + 1 where id = new.post_id;
    return new;
  else
    update public.posts set likes_count = greatest(coalesce(likes_count, 0) - 1, 0) where id = old.post_id;
    return old;
  end if;
end
$$;
revoke all on function public.apex_post_likes_count() from public, anon, authenticated;
drop trigger if exists apex_post_likes_count on public.post_likes;
create trigger apex_post_likes_count after insert or delete on public.post_likes
  for each row execute function public.apex_post_likes_count();

-- the counts on screen were never real: start from zero (no like was ever stored)
update public.posts set likes_count = 0 where likes_count is distinct from 0;

commit;
