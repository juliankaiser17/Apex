-- Apex: reports and blocks that really work (legal sprint A2, docs/legal/PROGRAM_LOG.md).
-- Until now every Report button saved only on the phone (localStorage) while telling the user "our moderation team
-- has received your report", and Block only hid things on that phone. The live tables `reports` and `user_blocks`
-- existed with 0 rows. This makes both server-side:
--   * submit_report(): the only way to report (checks the target, de-duplicates, auto-hides at N reporters,
--     child-safety reports hide at once); direct inserts into `reports` are closed;
--   * block_user() / unblock_user() / get_my_blocks(): a block also ends friendship / follows / pending requests;
--   * RESTRICTIVE policies: across a block nobody sees the other's posts, comments, cards or messages, and nobody
--     can message, comment on, friend-request or follow the other; get_or_create_direct_conversation refuses;
--   * hidden_at on posts / comments / cards: hidden rows are seen only by their owner and by admins (apex_admins,
--     filled by the owner; the admin queue itself is 2026-11-27_moderation_admin.sql).
-- Additive: columns, one small table, functions, policies. No data deleted. One transaction.
-- The owner applies this in the SQL editor. Rollback: 2026-11-27_moderation_rollback.sql.
begin;

-- 1. Admins (filled by the owner: insert into public.apex_admins (user_id) values ('<your user id>');) -------------
create table if not exists public.apex_admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.apex_admins enable row level security;
revoke all on public.apex_admins from anon, authenticated;

create or replace function public.apex_is_admin()
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select auth.uid() is not null and exists (select 1 from public.apex_admins a where a.user_id = auth.uid()) $$;
revoke all on function public.apex_is_admin() from public;
grant execute on function public.apex_is_admin() to anon, authenticated;

-- 2. Blocks: one helper that answers only about the caller ---------------------------------------------------------
create or replace function public.apex_blocked_with_me(p_other uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select auth.uid() is not null and p_other is not null and p_other <> auth.uid() and exists (
    select 1 from public.user_blocks b
     where (b.blocker_id = auth.uid() and b.blocked_id = p_other)
        or (b.blocker_id = p_other and b.blocked_id = auth.uid())) $$;
revoke all on function public.apex_blocked_with_me(uuid) from public;
grant execute on function public.apex_blocked_with_me(uuid) to anon, authenticated;

-- the author of a post / the other members of a chat, read past RLS (a policy cannot see rows hidden from the caller)
create or replace function public.apex_post_author(p_post uuid)
returns uuid language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select p.user_id from public.posts p where p.id = p_post $$;
revoke all on function public.apex_post_author(uuid) from public;
grant execute on function public.apex_post_author(uuid) to authenticated;

create or replace function public.apex_conversation_blocked(p_conv uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select exists (select 1 from public.conversation_members m
                  where m.conversation_id = p_conv and m.user_id <> auth.uid()
                    and public.apex_blocked_with_me(m.user_id)) $$;
revoke all on function public.apex_conversation_blocked(uuid) from public;
grant execute on function public.apex_conversation_blocked(uuid) to authenticated;

create or replace function public.block_user(p_user uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_user is null or p_user = v_me then raise exception 'invalid_target' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'target_not_found' using errcode = 'P0002'; end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (v_me, p_user) on conflict do nothing;
  -- a block ends the relationship both ways
  delete from public.friend_requests
   where (sender_id = v_me and receiver_id = p_user) or (sender_id = p_user and receiver_id = v_me);
  delete from public.follows
   where (follower_id = v_me and following_id = p_user) or (follower_id = p_user and following_id = v_me);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

create or replace function public.unblock_user(p_user uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  delete from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_user;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.unblock_user(uuid) from public, anon;
grant execute on function public.unblock_user(uuid) to authenticated;

create or replace function public.get_my_blocks()
returns table (user_id uuid, username text, avatar_url text, blocked_at timestamptz)
language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select b.blocked_id, p.username, p.avatar_url, b.created_at
    from public.user_blocks b left join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc limit 500 $$;
revoke all on function public.get_my_blocks() from public, anon;
grant execute on function public.get_my_blocks() to authenticated;

-- 3. Hidden content (auto-hide on reports; admin hide in the admin migration) --------------------------------------
alter table public.posts         add column if not exists hidden_at timestamptz, add column if not exists hidden_reason text;
alter table public.post_comments add column if not exists hidden_at timestamptz, add column if not exists hidden_reason text;
alter table public.garage        add column if not exists hidden_at timestamptz, add column if not exists hidden_reason text;

-- 4. Visibility (RESTRICTIVE: added on top of every existing rule) --------------------------------------------------
drop policy if exists "apex_mod_posts_visible" on public.posts;
create policy "apex_mod_posts_visible" on public.posts as restrictive for select
  using ((hidden_at is null or user_id = auth.uid() or public.apex_is_admin())
         and not public.apex_blocked_with_me(user_id));
drop policy if exists "apex_mod_comments_visible" on public.post_comments;
create policy "apex_mod_comments_visible" on public.post_comments as restrictive for select
  using ((hidden_at is null or user_id = auth.uid() or public.apex_is_admin())
         and not public.apex_blocked_with_me(user_id));
drop policy if exists "apex_mod_garage_visible" on public.garage;
create policy "apex_mod_garage_visible" on public.garage as restrictive for select
  using ((hidden_at is null or user_id = auth.uid() or public.apex_is_admin())
         and not public.apex_blocked_with_me(user_id));
drop policy if exists "apex_mod_messages_visible" on public.messages;
create policy "apex_mod_messages_visible" on public.messages as restrictive for select
  using (sender_id = auth.uid() or not public.apex_blocked_with_me(sender_id));

-- no new contact across a block
drop policy if exists "apex_mod_messages_insert" on public.messages;
create policy "apex_mod_messages_insert" on public.messages as restrictive for insert
  with check (not public.apex_conversation_blocked(conversation_id));
drop policy if exists "apex_mod_comments_insert" on public.post_comments;
create policy "apex_mod_comments_insert" on public.post_comments as restrictive for insert
  with check (not public.apex_blocked_with_me(public.apex_post_author(post_id)));
drop policy if exists "apex_mod_friend_requests_insert" on public.friend_requests;
create policy "apex_mod_friend_requests_insert" on public.friend_requests as restrictive for insert
  with check (not public.apex_blocked_with_me(receiver_id));
drop policy if exists "apex_mod_follows_insert" on public.follows;
create policy "apex_mod_follows_insert" on public.follows as restrictive for insert
  with check (not public.apex_blocked_with_me(following_id));

-- the chat function (2026-11-26_chat_conversation_fix.sql) refuses across a block
create or replace function public.get_or_create_direct_conversation(p_recipient_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_conv_id uuid;
  v_recipient_exists boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if p_recipient_id is null or v_user_id = p_recipient_id then
    raise exception 'Invalid conversation peer: Cannot message yourself or null recipient.';
  end if;

  select exists(select 1 from profiles where id = p_recipient_id) into v_recipient_exists;
  if not v_recipient_exists then
    raise exception 'Recipient profile does not exist.';
  end if;

  if public.apex_blocked_with_me(p_recipient_id) then
    raise exception 'blocked' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('apex_conv_' || least(v_user_id::text, p_recipient_id::text) || '_' || greatest(v_user_id::text, p_recipient_id::text))
  );

  select cm1.conversation_id into v_conv_id
  from conversation_members cm1
  join conversation_members cm2 on cm1.conversation_id = cm2.conversation_id
  where cm1.user_id = v_user_id
    and cm2.user_id = p_recipient_id
    and (select count(*) from conversation_members cm3 where cm3.conversation_id = cm1.conversation_id) = 2
  limit 1;

  if v_conv_id is null then
    insert into conversations (id, created_at, updated_at)
    values (gen_random_uuid(), timezone('utc'::text, now()), timezone('utc'::text, now()))
    returning id into v_conv_id;

    insert into conversation_members (conversation_id, user_id, joined_at)
    values
      (v_conv_id, v_user_id, timezone('utc'::text, now())),
      (v_conv_id, p_recipient_id, timezone('utc'::text, now()));
  end if;

  return jsonb_build_object('success', true, 'conversation_id', v_conv_id);
end;
$function$;

-- 5. Reports --------------------------------------------------------------------------------------------------------
alter table public.reports
  add column if not exists reason_code    text,
  add column if not exists details        text,
  add column if not exists target_user_id uuid references public.profiles (id) on delete set null,
  add column if not exists status         text not null default 'open',
  add column if not exists handled_by     uuid references public.profiles (id) on delete set null,
  add column if not exists handled_at     timestamptz;
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post', 'comment', 'user', 'message', 'spot'));
alter table public.reports drop constraint if exists reports_reason_code_check;
alter table public.reports add constraint reports_reason_code_check
  check (reason_code is null or reason_code in ('privacy_plate_or_face', 'doxxing_location', 'harassment',
    'sexual_content', 'child_safety', 'dangerous_driving', 'trespass', 'spam', 'ip_trademark', 'fake_vehicle', 'other'));
alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports add constraint reports_status_check check (status in ('open', 'actioned', 'dismissed'));
alter table public.reports drop constraint if exists reports_details_check;
alter table public.reports add constraint reports_details_check check (details is null or length(details) <= 1000);
-- one report per person and target (rows made by submit_report; older direct inserts may repeat and are left as they are)
create unique index if not exists reports_one_per_reporter on public.reports (reporter_id, target_type, target_id) where reason_code is not null;
create index if not exists reports_open_target on public.reports (target_type, target_id) where status = 'open';

-- reports go through submit_report only (it checks the target); nobody reads them except admins (admin migration)
drop policy if exists "Users can submit reports" on public.reports;
revoke insert, update, delete on public.reports from anon, authenticated;

insert into public.apex_settings (key, value) values ('report_autohide_threshold', '3') on conflict (key) do nothing;

create or replace function public.submit_report(p_target_type text, p_target_id text, p_reason_code text, p_details text default null)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp set row_security = off as $$
declare
  v_me        uuid := auth.uid();
  v_id        uuid;
  v_owner     uuid;
  v_uuid      uuid;
  v_threshold int;
  v_reporters int;
  v_hidden    boolean := false;
  v_details   text := nullif(left(btrim(coalesce(p_details, '')), 1000), '');
begin
  if v_me is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if p_target_type not in ('post', 'comment', 'user', 'message', 'spot') then raise exception 'invalid_target_type' using errcode = '22023'; end if;
  if p_reason_code is null or p_reason_code not in ('privacy_plate_or_face', 'doxxing_location', 'harassment',
     'sexual_content', 'child_safety', 'dangerous_driving', 'trespass', 'spam', 'ip_trademark', 'fake_vehicle', 'other') then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  begin v_uuid := p_target_id::uuid; exception when others then raise exception 'target_not_found' using errcode = 'P0002'; end;

  -- the target must exist and be one the reporter can actually see
  if p_target_type = 'post' then
    select user_id into v_owner from public.posts where id = v_uuid;
  elsif p_target_type = 'comment' then
    select user_id into v_owner from public.post_comments where id = v_uuid;
  elsif p_target_type = 'user' then
    select id into v_owner from public.profiles where id = v_uuid;
  elsif p_target_type = 'message' then
    select m.sender_id into v_owner from public.messages m
     where m.id = v_uuid and exists (select 1 from public.conversation_members c where c.conversation_id = m.conversation_id and c.user_id = v_me);
  elsif p_target_type = 'spot' then
    select user_id into v_owner from public.garage where id = v_uuid;
  end if;
  if v_owner is null then raise exception 'target_not_found' using errcode = 'P0002'; end if;
  if v_owner = v_me then raise exception 'own_content' using errcode = '22023'; end if;

  insert into public.reports (reporter_id, target_type, target_id, reason, reason_code, details, target_user_id)
  values (v_me, p_target_type, v_uuid::text, p_reason_code, p_reason_code, v_details, v_owner)
  on conflict (reporter_id, target_type, target_id) where reason_code is not null do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', true, 'already_reported', true);
  end if;

  -- auto-hide content (not people or private messages): child safety at once, otherwise at N distinct reporters
  if p_target_type in ('post', 'comment', 'spot') then
    select coalesce(nullif(value, '')::int, 3) into v_threshold from public.apex_settings where key = 'report_autohide_threshold';
    v_threshold := greatest(coalesce(v_threshold, 3), 1);
    select count(distinct reporter_id) into v_reporters from public.reports
     where target_type = p_target_type and target_id = v_uuid::text and status = 'open';
    if p_reason_code = 'child_safety' or v_reporters >= v_threshold then
      if p_target_type = 'post' then
        update public.posts set hidden_at = coalesce(hidden_at, now()), hidden_reason = coalesce(hidden_reason, 'auto:' || p_reason_code) where id = v_uuid;
      elsif p_target_type = 'comment' then
        update public.post_comments set hidden_at = coalesce(hidden_at, now()), hidden_reason = coalesce(hidden_reason, 'auto:' || p_reason_code) where id = v_uuid;
      else
        update public.garage set hidden_at = coalesce(hidden_at, now()), hidden_reason = coalesce(hidden_reason, 'auto:' || p_reason_code) where id = v_uuid;
      end if;
      v_hidden := true;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'hidden', v_hidden);
end $$;
revoke all on function public.submit_report(text, text, text, text) from public, anon;
grant execute on function public.submit_report(text, text, text, text) to authenticated;

commit;
