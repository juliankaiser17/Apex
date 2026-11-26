-- Apex: the moderation queue and enforcement (legal sprint A3, docs/legal/PROGRAM_LOG.md).
-- Needs 2026-11-27_moderation.sql first (apex_admins, apex_is_admin, hidden_at, report columns).
--   * admin_list_reports / admin_act / admin_lift_restriction: only for people in apex_admins; every action is written
--     to moderation_actions (append-only: nobody can change or delete it through the API);
--   * user_restrictions: warn / suspend (until a date) / ban. Suspended or banned people cannot post, comment, message,
--     friend-request or follow (RESTRICTIVE insert policies). get_my_restrictions / ack_my_warning for the app;
--   * evidence: a post or comment with an open child-safety report cannot be deleted by its author (it stays hidden
--     and is kept for review), and neither can that post's media rows.
-- Additive. One transaction. The owner applies this in the SQL editor after 2026-11-27_moderation.sql.
-- Rollback: 2026-11-27_moderation_admin_rollback.sql (run it BEFORE the moderation rollback).
begin;

create table if not exists public.moderation_actions (
  id             uuid primary key default gen_random_uuid(),
  admin_id       uuid references public.profiles (id) on delete set null,
  action         text not null check (action in ('hide', 'restore', 'dismiss', 'warn', 'suspend', 'ban', 'lift')),
  report_id      uuid references public.reports (id) on delete set null,
  target_type    text,
  target_id      text,
  target_user_id uuid references public.profiles (id) on delete set null,
  note           text check (note is null or length(note) <= 1000),
  until          timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists moderation_actions_target on public.moderation_actions (target_type, target_id);
alter table public.moderation_actions enable row level security;
revoke all on public.moderation_actions from anon, authenticated;

create table if not exists public.user_restrictions (
  user_id         uuid primary key references public.profiles (id) on delete cascade,
  kind            text not null check (kind in ('warn', 'suspend', 'ban')),
  until           timestamptz,
  reason          text check (reason is null or length(reason) <= 1000),
  acknowledged_at timestamptz,
  updated_by      uuid references public.profiles (id) on delete set null,
  updated_at      timestamptz not null default now()
);
alter table public.user_restrictions enable row level security;
revoke all on public.user_restrictions from anon, authenticated;

-- is the CALLER suspended or banned right now
create or replace function public.apex_me_restricted()
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select auth.uid() is not null and exists (
    select 1 from public.user_restrictions r
     where r.user_id = auth.uid() and r.kind in ('suspend', 'ban') and (r.until is null or r.until > now())) $$;
revoke all on function public.apex_me_restricted() from public;
grant execute on function public.apex_me_restricted() to anon, authenticated;

drop policy if exists "apex_mod_restricted_posts" on public.posts;
create policy "apex_mod_restricted_posts" on public.posts as restrictive for insert with check (not public.apex_me_restricted());
drop policy if exists "apex_mod_restricted_comments" on public.post_comments;
create policy "apex_mod_restricted_comments" on public.post_comments as restrictive for insert with check (not public.apex_me_restricted());
drop policy if exists "apex_mod_restricted_messages" on public.messages;
create policy "apex_mod_restricted_messages" on public.messages as restrictive for insert with check (not public.apex_me_restricted());
drop policy if exists "apex_mod_restricted_friend_requests" on public.friend_requests;
create policy "apex_mod_restricted_friend_requests" on public.friend_requests as restrictive for insert with check (not public.apex_me_restricted());
drop policy if exists "apex_mod_restricted_follows" on public.follows;
create policy "apex_mod_restricted_follows" on public.follows as restrictive for insert with check (not public.apex_me_restricted());

-- evidence: content under an open child-safety report is kept
create or replace function public.apex_under_safety_review(p_type text, p_id uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select exists (select 1 from public.reports r
                  where r.target_type = p_type and r.target_id = p_id::text and r.status = 'open' and r.reason_code = 'child_safety') $$;
revoke all on function public.apex_under_safety_review(text, uuid) from public;
grant execute on function public.apex_under_safety_review(text, uuid) to authenticated;

drop policy if exists "apex_mod_keep_evidence_posts" on public.posts;
create policy "apex_mod_keep_evidence_posts" on public.posts as restrictive for delete
  using (not public.apex_under_safety_review('post', id));
drop policy if exists "apex_mod_keep_evidence_comments" on public.post_comments;
create policy "apex_mod_keep_evidence_comments" on public.post_comments as restrictive for delete
  using (not public.apex_under_safety_review('comment', id));
drop policy if exists "apex_mod_keep_evidence_media" on public.post_media;
create policy "apex_mod_keep_evidence_media" on public.post_media as restrictive for delete
  using (not public.apex_under_safety_review('post', post_id));

-- the app: am I restricted, and a warning I have read -------------------------------------------------------------
create or replace function public.get_my_restrictions()
returns table (kind text, until timestamptz, reason text, acknowledged boolean)
language sql stable security definer
set search_path = public, pg_temp set row_security = off as $$
  select r.kind, r.until, r.reason, r.acknowledged_at is not null
    from public.user_restrictions r
   where r.user_id = auth.uid() and (r.until is null or r.until > now()) $$;
revoke all on function public.get_my_restrictions() from public, anon;
grant execute on function public.get_my_restrictions() to authenticated;

create or replace function public.ack_my_warning()
returns void language sql security definer
set search_path = public, pg_temp as $$
  update public.user_restrictions set acknowledged_at = now() where user_id = auth.uid() and kind = 'warn' $$;
revoke all on function public.ack_my_warning() from public, anon;
grant execute on function public.ack_my_warning() to authenticated;

-- the queue --------------------------------------------------------------------------------------------------------
create or replace function public.admin_list_reports(p_status text default 'open', p_limit int default 100)
returns table (
  report_id uuid, created_at timestamptz, status text, target_type text, target_id text, reason_code text, details text,
  reporter_name text, target_user_id uuid, target_username text, reports_on_target int, preview text, media_url text,
  hidden boolean, restriction text)
language plpgsql stable security definer
set search_path = public, pg_temp set row_security = off as $$
begin
  if not public.apex_is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  return query
  select r.id, r.created_at, r.status, r.target_type, r.target_id, r.reason_code, r.details,
         rp.username, r.target_user_id, tp.username,
         (select count(distinct r2.reporter_id)::int from public.reports r2
           where r2.target_type = r.target_type and r2.target_id = r.target_id and r2.status = 'open'),
         case r.target_type
           when 'post'    then (select left(coalesce(p.caption, ''), 280) from public.posts p where p.id::text = r.target_id)
           when 'comment' then (select left(coalesce(c.content, ''), 280) from public.post_comments c where c.id::text = r.target_id)
           when 'message' then (select left(coalesce(m.content, ''), 280) from public.messages m where m.id::text = r.target_id)
           when 'spot'    then (select g.make || ' ' || g.model from public.garage g where g.id::text = r.target_id)
           else (select coalesce(pp.username, '') from public.profiles pp where pp.id::text = r.target_id) end,
         case r.target_type
           when 'post' then (select coalesce(p.thumbnail_url, p.media_url) from public.posts p where p.id::text = r.target_id)
           else null end,
         case r.target_type
           when 'post'    then (select p.hidden_at is not null from public.posts p where p.id::text = r.target_id)
           when 'comment' then (select c.hidden_at is not null from public.post_comments c where c.id::text = r.target_id)
           when 'spot'    then (select g.hidden_at is not null from public.garage g where g.id::text = r.target_id)
           else false end,
         (select ur.kind from public.user_restrictions ur where ur.user_id = r.target_user_id and (ur.until is null or ur.until > now()))
    from public.reports r
    left join public.profiles rp on rp.id = r.reporter_id
    left join public.profiles tp on tp.id = r.target_user_id
   where (p_status = 'all' or r.status = p_status)
   order by (r.reason_code = 'child_safety') desc, r.created_at desc
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;
revoke all on function public.admin_list_reports(text, int) from public, anon;
grant execute on function public.admin_list_reports(text, int) to authenticated;

create or replace function public.admin_act(p_report_id uuid, p_action text, p_note text default null, p_days int default null)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp set row_security = off as $$
declare
  v_admin uuid := auth.uid();
  r       public.reports%rowtype;
  v_id    uuid;
  v_until timestamptz;
  v_note  text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
begin
  if not public.apex_is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  if p_action not in ('hide', 'restore', 'dismiss', 'warn', 'suspend', 'ban') then raise exception 'invalid_action' using errcode = '22023'; end if;
  select * into r from public.reports where id = p_report_id;
  if not found then raise exception 'report_not_found' using errcode = 'P0002'; end if;
  begin v_id := r.target_id::uuid; exception when others then v_id := null; end;

  if p_action in ('hide', 'restore', 'dismiss') then
    if p_action = 'hide' and r.target_type not in ('post', 'comment', 'spot') then raise exception 'cannot_hide_this' using errcode = '22023'; end if;
    -- hide sets it; restore clears it; dismiss clears an AUTOMATIC hide only (a moderator's hide stays)
    if r.target_type = 'post' then
      update public.posts set
        hidden_at = case when p_action = 'hide' then coalesce(hidden_at, now())
                         when p_action = 'restore' or hidden_reason like 'auto:%' then null else hidden_at end,
        hidden_reason = case when p_action = 'hide' then 'moderator:' || r.reason_code
                             when p_action = 'restore' or hidden_reason like 'auto:%' then null else hidden_reason end
       where id = v_id;
    elsif r.target_type = 'comment' then
      update public.post_comments set
        hidden_at = case when p_action = 'hide' then coalesce(hidden_at, now())
                         when p_action = 'restore' or hidden_reason like 'auto:%' then null else hidden_at end,
        hidden_reason = case when p_action = 'hide' then 'moderator:' || r.reason_code
                             when p_action = 'restore' or hidden_reason like 'auto:%' then null else hidden_reason end
       where id = v_id;
    elsif r.target_type = 'spot' then
      update public.garage set
        hidden_at = case when p_action = 'hide' then coalesce(hidden_at, now())
                         when p_action = 'restore' or hidden_reason like 'auto:%' then null else hidden_at end,
        hidden_reason = case when p_action = 'hide' then 'moderator:' || r.reason_code
                             when p_action = 'restore' or hidden_reason like 'auto:%' then null else hidden_reason end
       where id = v_id;
    end if;
  else
    if r.target_user_id is null then raise exception 'no_user' using errcode = '22023'; end if;
    if r.target_user_id = v_admin then raise exception 'cannot_restrict_yourself' using errcode = '22023'; end if;
    v_until := case p_action when 'suspend' then now() + make_interval(days => least(greatest(coalesce(p_days, 7), 1), 365))
                             when 'warn' then null else null end;
    insert into public.user_restrictions (user_id, kind, until, reason, acknowledged_at, updated_by, updated_at)
    values (r.target_user_id, p_action, v_until, coalesce(v_note, r.reason_code), null, v_admin, now())
    on conflict (user_id) do update set
      -- a warning never lowers a running suspension or ban
      kind = case when p_action = 'warn' and user_restrictions.kind in ('suspend', 'ban')
                       and (user_restrictions.until is null or user_restrictions.until > now())
                  then user_restrictions.kind else excluded.kind end,
      until = case when p_action = 'warn' and user_restrictions.kind in ('suspend', 'ban')
                        and (user_restrictions.until is null or user_restrictions.until > now())
                   then user_restrictions.until else excluded.until end,
      reason = excluded.reason, acknowledged_at = null, updated_by = excluded.updated_by, updated_at = now();
  end if;

  -- every open report on the same target is settled by this decision
  update public.reports set
    status = case when p_action in ('dismiss', 'restore') then 'dismissed' else 'actioned' end,
    handled_by = v_admin, handled_at = now()
   where target_type = r.target_type and target_id = r.target_id and status = 'open';

  insert into public.moderation_actions (admin_id, action, report_id, target_type, target_id, target_user_id, note, until)
  values (v_admin, p_action, r.id, r.target_type, r.target_id, r.target_user_id, v_note, v_until);
  return jsonb_build_object('ok', true, 'action', p_action, 'until', v_until);
end $$;
revoke all on function public.admin_act(uuid, text, text, int) from public, anon;
grant execute on function public.admin_act(uuid, text, text, int) to authenticated;

create or replace function public.admin_lift_restriction(p_user uuid, p_note text default null)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp set row_security = off as $$
begin
  if not public.apex_is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  delete from public.user_restrictions where user_id = p_user;
  insert into public.moderation_actions (admin_id, action, target_type, target_id, target_user_id, note)
  values (auth.uid(), 'lift', 'user', p_user::text, p_user, nullif(left(btrim(coalesce(p_note, '')), 1000), ''));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.admin_lift_restriction(uuid, text) from public, anon;
grant execute on function public.admin_lift_restriction(uuid, text) to authenticated;

commit;
