-- 2026-12-17_avatar_imports.sql (update 1.1.1, item 4; OPEN_QUESTIONS OQ-27). NOT APPLIED: the owner applies it.
--
-- One row per user whose Google photo import was decided by api/account/import-avatar.js, so it runs once:
--   imported   the photo was copied to social-media/<uid>/avatar_google_<ts>.jpg and set on the profile
--              (also when the user had picked a photo meanwhile: the copy was removed, nothing changed)
--   no_picture the sign-in record has no Google photo link (email sign-up, or none at Google)
--   refused    the link or the file failed a check (host, redirect, size, type, decode)
-- A network failure is not recorded, so the next sign-in tries again.
--
-- Owner-only: RLS on and no policies, no grants to anon / authenticated. Only the service role (the endpoint) uses it.
-- Additive: nothing existing changes. Rows go with the account (on delete cascade).

create table if not exists public.apex_avatar_imports (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status  text not null check (status in ('imported', 'no_picture', 'refused')),
  at      timestamptz not null default now()
);

alter table public.apex_avatar_imports enable row level security;
revoke all on table public.apex_avatar_imports from anon, authenticated;
grant select, insert, update, delete on table public.apex_avatar_imports to service_role;

comment on table public.apex_avatar_imports is
  'Google profile photo import, once per user (api/account/import-avatar.js, OQ-27). Service role only.';

-- Check after applying:
-- select relrowsecurity from pg_class where oid = 'public.apex_avatar_imports'::regclass;          -- true
-- select count(*) from pg_policies where tablename = 'apex_avatar_imports';                         -- 0
-- select has_table_privilege('authenticated', 'public.apex_avatar_imports', 'select');              -- false
