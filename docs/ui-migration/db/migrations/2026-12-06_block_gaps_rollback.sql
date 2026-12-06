-- Undo 2026-12-06_block_gaps.sql: drops the five select policies and the cleanup trigger. Follows / friend requests
-- removed by the one-time cleanup are not restored (they were between people who had blocked each other).
begin;

drop policy if exists "apex_block_profiles_visible" on public.profiles;
drop policy if exists "apex_block_follows_visible" on public.follows;
drop policy if exists "apex_block_friend_requests_visible" on public.friend_requests;
drop policy if exists "apex_block_conversations_visible" on public.conversations;
drop policy if exists "apex_block_conversation_members_visible" on public.conversation_members;
drop trigger if exists apex_block_cleanup on public.user_blocks;
drop function if exists public.apex_block_cleanup();

commit;
