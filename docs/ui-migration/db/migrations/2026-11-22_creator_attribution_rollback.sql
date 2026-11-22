-- Apex: undo 2026-11-22_creator_attribution.sql. Removes only the function; stored referrals stay.
begin;
drop function if exists public.attach_referral(text, text);
commit;
