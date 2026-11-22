-- Apex: undo 2026-11-22_apex_pro.sql. Removes only what that file added.
-- WARNING: this deletes the stored RevenueCat events, referrals and creators (the payout ledger). Export them first
-- (APPLY_apex_pro.md, "Before a rollback"). Pro state in apex_entitlements stays as the last event left it; with the
-- function gone nothing updates it any more, so turn the webhook off in RevenueCat first.
begin;
drop function if exists public.apex_apply_revenuecat_event(jsonb);
drop function if exists public.apex_rc_user(text);
drop function if exists public.apex_rc_ms(jsonb);
drop table if exists public.subscription_events;
drop table if exists public.referrals;
drop table if exists public.creators;
alter table public.apex_entitlements drop column if exists last_event_at;
alter table public.apex_entitlements drop column if exists last_event_id;
alter table public.apex_entitlements drop column if exists original_transaction_id;
delete from public.apex_settings where key = 'revenuecat_sandbox_grants_pro';
commit;
