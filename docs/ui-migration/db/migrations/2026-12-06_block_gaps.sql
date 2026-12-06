-- Apex Update 1: close the remaining block gaps. NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_block_gaps.md. Undo: 2026-12-06_block_gaps_rollback.sql.
-- Needs: 2026-11-27_moderation.sql (live: user_blocks, apex_blocked_with_me, apex_conversation_blocked, block_user).
--
-- Already done by 2026-11-27_moderation.sql: across a block nobody sees the other's posts, comments, cards or
-- messages, and nobody can message, comment on, friend-request or follow the other.
-- This file adds (owner decision 7, 2026-12-06), all RESTRICTIVE select policies on top of the existing rules:
--   * profiles: a blocked / blocking user's profile row is hidden (both ways). Anonymous readers are not affected.
--   * follows: follow rows that involve someone across a block are hidden (both directions), and existing follows
--     between a blocked pair are removed (once now, and by a trigger for every new block, including blocks written
--     straight into user_blocks instead of through block_user()).
--   * friend_requests: same (block_user already deletes them; the trigger now covers direct inserts too).
--   * conversations / conversation_members: a direct conversation with someone across a block disappears from the
--     conversation list (its messages were already hidden). Unblocking brings it back.
-- Reports stay admin-only (owner decision 7); the 11 reason codes are unchanged. No app-side mapping: the report sheet
-- shows the 11 reasons directly (owner, 2026-12-06; list in src/features/moderation/moderationData.ts).
begin;

do $$
begin
  if to_regprocedure('public.apex_blocked_with_me(uuid)') is null or to_regprocedure('public.apex_conversation_blocked(uuid)') is null
     or to_regclass('public.user_blocks') is null then
    raise exception 'block_gaps stopped, nothing changed: apply 2026-11-27_moderation.sql first';
  end if;
end $$;

-- 1. Hide across a block -----------------------------------------------------------------------------------------------
drop policy if exists "apex_block_profiles_visible" on public.profiles;
create policy "apex_block_profiles_visible" on public.profiles as restrictive for select
  using (not public.apex_blocked_with_me(id));

drop policy if exists "apex_block_follows_visible" on public.follows;
create policy "apex_block_follows_visible" on public.follows as restrictive for select
  using (not public.apex_blocked_with_me(follower_id) and not public.apex_blocked_with_me(following_id));

drop policy if exists "apex_block_friend_requests_visible" on public.friend_requests;
create policy "apex_block_friend_requests_visible" on public.friend_requests as restrictive for select
  using (not public.apex_blocked_with_me(sender_id) and not public.apex_blocked_with_me(receiver_id));

drop policy if exists "apex_block_conversations_visible" on public.conversations;
create policy "apex_block_conversations_visible" on public.conversations as restrictive for select
  using (not public.apex_conversation_blocked(id));

drop policy if exists "apex_block_conversation_members_visible" on public.conversation_members;
create policy "apex_block_conversation_members_visible" on public.conversation_members as restrictive for select
  using (not public.apex_conversation_blocked(conversation_id));

-- 2. A block ends follows and friend requests both ways, however it was written --------------------------------------
create or replace function public.apex_block_cleanup()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  delete from public.follows
   where (follower_id = new.blocker_id and following_id = new.blocked_id)
      or (follower_id = new.blocked_id and following_id = new.blocker_id);
  delete from public.friend_requests
   where (sender_id = new.blocker_id and receiver_id = new.blocked_id)
      or (sender_id = new.blocked_id and receiver_id = new.blocker_id);
  return new;
end $$;
revoke all on function public.apex_block_cleanup() from public, anon, authenticated;

drop trigger if exists apex_block_cleanup on public.user_blocks;
create trigger apex_block_cleanup after insert on public.user_blocks
  for each row execute function public.apex_block_cleanup();

-- 3. Once: blocks that already exist (rows written before block_user() existed, or straight into the table)
delete from public.follows f
 using public.user_blocks b
 where (f.follower_id = b.blocker_id and f.following_id = b.blocked_id)
    or (f.follower_id = b.blocked_id and f.following_id = b.blocker_id);
delete from public.friend_requests r
 using public.user_blocks b
 where (r.sender_id = b.blocker_id and r.receiver_id = b.blocked_id)
    or (r.sender_id = b.blocked_id and r.receiver_id = b.blocker_id);

commit;
