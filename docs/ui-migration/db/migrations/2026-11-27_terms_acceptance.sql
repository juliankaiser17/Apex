-- Apex: accepting the Terms and Community Guidelines before posting, commenting or messaging (legal sprint A8;
-- docs/legal/PROGRAM_LOG.md). Stores who accepted which version and when.
--   * terms_acceptances: one row per person and version (owner-only read; written by accept_terms()).
--   * Enforcement is OFF until the owner sets the version that must be accepted:
--       update public.apex_settings set value = '2.1' where key = 'terms_required_version';
--     Then new posts, comments and messages need an acceptance of that version (RESTRICTIVE insert policies).
--     Off by default, so apps installed before this change keep working until the owner switches it on after the
--     release that asks for acceptance (1.0.19+), and only once the new Terms are published.
--   * get_terms_status(): {required, accepted} for the app.
-- Additive. One transaction. The owner applies this in the SQL editor. Rollback: 2026-11-27_terms_acceptance_rollback.sql.
begin;

create table if not exists public.terms_acceptances (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  doc         text not null default 'terms' check (doc in ('terms')),
  version     text not null check (length(version) between 1 and 20),
  accepted_at timestamptz not null default now(),
  primary key (user_id, doc, version)
);
alter table public.terms_acceptances enable row level security;
revoke all on public.terms_acceptances from anon, authenticated;
grant select on public.terms_acceptances to authenticated;
drop policy if exists "apex_terms_own_read" on public.terms_acceptances;
create policy "apex_terms_own_read" on public.terms_acceptances for select to authenticated using (user_id = auth.uid());

insert into public.apex_settings (key, value) values ('terms_required_version', '') on conflict (key) do nothing;

-- has the CALLER accepted the required version (true while nothing is required)
create or replace function public.apex_me_accepted_terms()
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select coalesce(nullif(btrim((select value from public.apex_settings where key = 'terms_required_version')), ''), '') = ''
      or exists (select 1 from public.terms_acceptances t
                  where t.user_id = auth.uid() and t.doc = 'terms'
                    and t.version = btrim((select value from public.apex_settings where key = 'terms_required_version'))) $$;
revoke all on function public.apex_me_accepted_terms() from public;
grant execute on function public.apex_me_accepted_terms() to anon, authenticated;

create or replace function public.get_terms_status()
returns jsonb language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select jsonb_build_object(
    'required', nullif(btrim(coalesce((select value from public.apex_settings where key = 'terms_required_version'), '')), ''),
    'accepted', public.apex_me_accepted_terms()) $$;
revoke all on function public.get_terms_status() from public, anon;
grant execute on function public.get_terms_status() to authenticated;

-- accept exactly the version that is required now (a client cannot invent versions)
create or replace function public.accept_terms(p_version text)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_required text := nullif(btrim(coalesce((select value from public.apex_settings where key = 'terms_required_version'), '')), '');
begin
  if auth.uid() is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  if v_required is null or p_version is distinct from v_required then raise exception 'wrong_version' using errcode = '22023'; end if;
  insert into public.terms_acceptances (user_id, doc, version) values (auth.uid(), 'terms', v_required) on conflict do nothing;
  return jsonb_build_object('ok', true, 'version', v_required);
end $$;
revoke all on function public.accept_terms(text) from public, anon;
grant execute on function public.accept_terms(text) to authenticated;

drop policy if exists "apex_terms_posts" on public.posts;
create policy "apex_terms_posts" on public.posts as restrictive for insert with check (public.apex_me_accepted_terms());
drop policy if exists "apex_terms_comments" on public.post_comments;
create policy "apex_terms_comments" on public.post_comments as restrictive for insert with check (public.apex_me_accepted_terms());
drop policy if exists "apex_terms_messages" on public.messages;
create policy "apex_terms_messages" on public.messages as restrictive for insert with check (public.apex_me_accepted_terms());

commit;
