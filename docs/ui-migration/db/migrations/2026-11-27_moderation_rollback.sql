-- Rollback for 2026-11-27_moderation.sql. Restores the earlier rules: direct report inserts, the old target types,
-- the chat function without the block check. Keeps all DATA (reports, blocks, the hidden_at / report columns and
-- apex_admins stay; they are inert without the policies and functions). Hidden posts become visible again.
begin;

drop policy if exists "apex_mod_posts_visible" on public.posts;
drop policy if exists "apex_mod_comments_visible" on public.post_comments;
drop policy if exists "apex_mod_garage_visible" on public.garage;
drop policy if exists "apex_mod_messages_visible" on public.messages;
drop policy if exists "apex_mod_messages_insert" on public.messages;
drop policy if exists "apex_mod_comments_insert" on public.post_comments;
drop policy if exists "apex_mod_friend_requests_insert" on public.friend_requests;
drop policy if exists "apex_mod_follows_insert" on public.follows;

drop function if exists public.submit_report(text, text, text, text);
drop function if exists public.block_user(uuid);
drop function if exists public.unblock_user(uuid);
drop function if exists public.get_my_blocks();
drop function if exists public.apex_conversation_blocked(uuid);
drop function if exists public.apex_post_author(uuid);

-- the chat function as in 2026-11-26_chat_conversation_fix.sql (before the block check is dropped from use)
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

drop function if exists public.apex_blocked_with_me(uuid);
drop function if exists public.apex_is_admin();

-- reports: old target types (NOT VALID keeps any newer rows), direct inserts again
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post', 'comment', 'user')) not valid;
alter table public.reports drop constraint if exists reports_reason_code_check;
alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports drop constraint if exists reports_details_check;
drop index if exists public.reports_one_per_reporter;
drop index if exists public.reports_open_target;
grant insert on public.reports to authenticated;
drop policy if exists "Users can submit reports" on public.reports;
create policy "Users can submit reports" on public.reports for insert with check (auth.uid() = reporter_id);

commit;
