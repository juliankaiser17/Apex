-- Rollback for 2026-11-27_terms_acceptance.sql. Removes the enforcement and functions; keeps the acceptance records
-- (terms_acceptances) and the setting, inert.
begin;
drop policy if exists "apex_terms_posts" on public.posts;
drop policy if exists "apex_terms_comments" on public.post_comments;
drop policy if exists "apex_terms_messages" on public.messages;
drop function if exists public.accept_terms(text);
drop function if exists public.get_terms_status();
drop function if exists public.apex_me_accepted_terms();
commit;
