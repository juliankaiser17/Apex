-- Rollback for 2026-11-27_moderation_admin.sql (run BEFORE 2026-11-27_moderation_rollback.sql).
-- Removes the queue functions and the enforcement / evidence policies. Keeps the DATA: moderation_actions (the audit
-- log) and user_restrictions stay in place, inert without the policies.
begin;
drop policy if exists "apex_mod_restricted_posts" on public.posts;
drop policy if exists "apex_mod_restricted_comments" on public.post_comments;
drop policy if exists "apex_mod_restricted_messages" on public.messages;
drop policy if exists "apex_mod_restricted_friend_requests" on public.friend_requests;
drop policy if exists "apex_mod_restricted_follows" on public.follows;
drop policy if exists "apex_mod_keep_evidence_posts" on public.posts;
drop policy if exists "apex_mod_keep_evidence_comments" on public.post_comments;
drop policy if exists "apex_mod_keep_evidence_media" on public.post_media;
drop function if exists public.admin_lift_restriction(uuid, text);
drop function if exists public.admin_act(uuid, text, text, int);
drop function if exists public.admin_list_reports(text, int);
drop function if exists public.ack_my_warning();
drop function if exists public.get_my_restrictions();
drop function if exists public.apex_under_safety_review(text, uuid);
drop function if exists public.apex_me_restricted();
commit;
