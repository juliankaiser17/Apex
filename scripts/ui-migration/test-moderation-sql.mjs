// Offline SQL test for 2026-11-27_moderation.sql (legal sprint A2). PGlite (WebAssembly Postgres, dev only), a small
// Supabase-like stub (roles, auth.uid(), RLS) and the live definitions of the social tables and their policies
// (read from the live database 2026-11-26, read-only). No network.
// Run: node scripts/ui-migration/test-moderation-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db', rel), 'utf8');
const MIGRATION = read('migrations/2026-11-27_moderation.sql');
const ROLLBACK = read('migrations/2026-11-27_moderation_rollback.sql');
const ADMIN = read('migrations/2026-11-27_moderation_admin.sql');
const ADMIN_ROLLBACK = read('migrations/2026-11-27_moderation_admin_rollback.sql');

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const D = '00000000-0000-4000-8000-00000000000d';
const E = '00000000-0000-4000-8000-00000000000e'; // admin
const POST_B = '00000000-0000-4000-8000-0000000000b1';
const POST_A = '00000000-0000-4000-8000-0000000000a1';
const COMMENT_B = '00000000-0000-4000-8000-0000000000b2';
const CARD_B = '00000000-0000-4000-8000-0000000000b3';
const CONV_AB = '00000000-0000-4000-8000-0000000000ab';
const CONV_BC = '00000000-0000-4000-8000-0000000000bc';
const MSG_BC = '00000000-0000-4000-8000-0000000000b4';
const MSG_BA = '00000000-0000-4000-8000-0000000000b5';

const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create table public.profiles (id uuid primary key, username text, avatar_url text);
alter table public.profiles enable row level security;
create policy p_sel on public.profiles for select using (true);
create table if not exists public.apex_settings (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table public.apex_settings enable row level security;
revoke all on public.apex_settings from anon, authenticated;

create table public.friend_requests (id uuid primary key default gen_random_uuid(), sender_id uuid references profiles(id) on delete cascade,
  receiver_id uuid references profiles(id) on delete cascade, status text, created_at timestamptz default now(), updated_at timestamptz default now());
alter table public.friend_requests enable row level security;
create policy "Users can send friend requests" on public.friend_requests for insert with check ((auth.uid() = sender_id) and (status = 'pending'));
create policy "Users can view their own friend requests" on public.friend_requests for select using ((auth.uid() = sender_id) or (auth.uid() = receiver_id));

create table public.follows (follower_id uuid references profiles(id) on delete cascade, following_id uuid references profiles(id) on delete cascade,
  created_at timestamptz default now(), primary key (follower_id, following_id));
alter table public.follows enable row level security;
create policy f_sel on public.follows for select using (true);
create policy f_ins on public.follows for insert with check (auth.uid() = follower_id);

create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid references profiles(id) on delete cascade, caption text,
  media_url text, thumbnail_url text,
  visibility text default 'public', comment_policy text default 'everyone', created_at timestamptz default now());
alter table public.posts enable row level security;
create policy "Posts are viewable by everyone" on public.posts for select using (true);
create policy "Users can create posts" on public.posts for insert with check (auth.uid() = user_id);
create policy "Users can delete own posts" on public.posts for delete using (auth.uid() = user_id);
create table public.post_media (id uuid primary key default gen_random_uuid(), post_id uuid references posts(id) on delete cascade, media_url text);
alter table public.post_media enable row level security;
create policy pm_sel on public.post_media for select using (true);
create policy pm_del on public.post_media for delete using (exists (select 1 from posts p where p.id = post_id and p.user_id = auth.uid()));
create policy posts_visibility_friends on public.posts as restrictive for select using ((visibility = 'public') or (user_id = auth.uid()) or (exists (select 1 from friend_requests f
  where f.status = 'accepted' and ((f.sender_id = auth.uid() and f.receiver_id = posts.user_id) or (f.receiver_id = auth.uid() and f.sender_id = posts.user_id)))));

create table public.post_comments (id uuid primary key default gen_random_uuid(), post_id uuid references posts(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade, content text, likes_count int default 0, created_at timestamptz default now());
alter table public.post_comments enable row level security;
create policy "Comments viewable by everyone" on public.post_comments for select using (true);
create policy "Users can insert own comments" on public.post_comments for insert with check ((auth.uid() = user_id) and (likes_count = 0));
create policy "Users can delete own comments" on public.post_comments for delete using (auth.uid() = user_id);

create table public.garage (id uuid primary key default gen_random_uuid(), user_id uuid references profiles(id) on delete cascade, make text, model text);
alter table public.garage enable row level security;
create policy "Garage is viewable by everyone" on public.garage for select using (true);

create table public.conversations (id uuid primary key, created_at timestamptz, updated_at timestamptz);
create table public.conversation_members (conversation_id uuid references conversations(id) on delete cascade, user_id uuid references profiles(id) on delete cascade, joined_at timestamptz,
  primary key (conversation_id, user_id));
create table public.messages (id uuid primary key default gen_random_uuid(), conversation_id uuid references conversations(id) on delete cascade,
  sender_id uuid references profiles(id) on delete cascade, content text, created_at timestamptz default now(), read_at timestamptz);
create or replace function public.is_conversation_member(p_conv_id uuid, p_user_id uuid) returns boolean language plpgsql stable security definer
  set search_path = public, pg_temp set row_security = off as $$ begin
  if p_user_id is distinct from auth.uid() then return false; end if;
  return exists (select 1 from conversation_members where conversation_id = p_conv_id and user_id = p_user_id); end $$;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
create policy "Members can view conversations" on public.conversations for select using (is_conversation_member(id, auth.uid()));
create policy "Members can view conversation peers" on public.conversation_members for select using ((auth.uid() = user_id) or is_conversation_member(conversation_id, auth.uid()));
create policy "Members can insert messages as themselves" on public.messages for insert with check ((auth.uid() = sender_id) and is_conversation_member(conversation_id, auth.uid()));
create policy "Members can read messages" on public.messages for select using (is_conversation_member(conversation_id, auth.uid()));

create table public.user_blocks (blocker_id uuid not null references profiles(id) on delete cascade, blocked_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz default now(), primary key (blocker_id, blocked_id), constraint chk_no_self_block check (blocker_id <> blocked_id));
alter table public.user_blocks enable row level security;
create policy "Users can manage own blocks" on public.user_blocks for all using (auth.uid() = blocker_id) with check (auth.uid() = blocker_id);

create table public.reports (id uuid primary key default gen_random_uuid(), reporter_id uuid references profiles(id) on delete cascade,
  target_type text constraint reports_target_type_check check (target_type = any (array['post','comment','user'])), target_id text,
  reason text constraint reports_reason_check check (length(trim(both from reason)) > 0 and length(reason) <= 500), created_at timestamptz default now());
alter table public.reports enable row level security;
create policy "Users can submit reports" on public.reports for insert with check (auth.uid() = reporter_id);

insert into profiles (id, username) values ('${A}','alice'),('${B}','bob'),('${C}','carol'),('${D}','dave'),('${E}','eve_admin');
insert into posts (id, user_id, caption) values ('${POST_B}','${B}','B post'),('${POST_A}','${A}','A post');
insert into post_comments (id, post_id, user_id, content) values ('${COMMENT_B}','${POST_A}','${B}','B comment');
insert into garage (id, user_id, make, model) values ('${CARD_B}','${B}','Porsche','911');
insert into conversations (id) values ('${CONV_AB}'),('${CONV_BC}');
insert into conversation_members (conversation_id, user_id) values ('${CONV_AB}','${A}'),('${CONV_AB}','${B}'),('${CONV_BC}','${B}'),('${CONV_BC}','${C}');
insert into messages (id, conversation_id, sender_id, content) values ('${MSG_BC}','${CONV_BC}','${B}','hi c'),('${MSG_BA}','${CONV_AB}','${B}','hi a');
insert into friend_requests (sender_id, receiver_id, status) values ('${A}','${B}','accepted');
insert into follows (follower_id, following_id) values ('${A}','${B}'),('${B}','${A}');
`;

const db = new PGlite();
await db.exec(STUB);

async function as(uid, sql, params = []) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : JSON.stringify({ role: 'anon' })]);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claims', '', false)`); }
}
async function err(uid, sql, params = []) {
  try { await as(uid, sql, params); return null; } catch (e) { return String(e.message || e); }
}
const report = (uid, type, id, reason, details = null) => as(uid, 'select public.submit_report($1,$2,$3,$4) r', [type, id, reason, details]).then(r => r.rows[0].r);
const count = async (uid, sql, params = []) => (await as(uid, sql, params)).rows[0].n;

async function suite(label) {
  console.log(`\n== ${label}`);
  // reset state between passes
  await db.exec(`delete from reports; delete from user_blocks; delete from apex_admins;
    update posts set hidden_at = null, hidden_reason = null; update post_comments set hidden_at = null, hidden_reason = null; update garage set hidden_at = null, hidden_reason = null;
    delete from friend_requests; insert into friend_requests (sender_id, receiver_id, status) values ('${A}','${B}','accepted');
    delete from follows; insert into follows (follower_id, following_id) values ('${A}','${B}'),('${B}','${A}');
    delete from messages where id not in ('${MSG_BC}','${MSG_BA}');`);

  // --- reports
  const r1 = await report(A, 'post', POST_B, 'harassment', '  rude caption  ');
  check('report saved on the server', r1.ok === true && !!r1.id, JSON.stringify(r1));
  const row = (await db.query('select reporter_id, target_type, target_id, reason_code, details, target_user_id, status from reports where id = $1', [r1.id])).rows[0];
  check('report row: reason code, owner, status open, trimmed details', row && row.reason_code === 'harassment' && row.target_user_id === B && row.status === 'open' && row.details === 'rude caption', JSON.stringify(row));
  const r2 = await report(A, 'post', POST_B, 'spam');
  check('same reporter twice → "already reported", one row', r2.already_reported === true && (await db.query(`select count(*)::int n from reports`)).rows[0].n === 1, JSON.stringify(r2));
  check('own content cannot be reported', /own_content/.test(await err(B, `select public.submit_report('post','${POST_B}','spam',null)`) || ''));
  check('unknown reason refused', /invalid_reason/.test(await err(A, `select public.submit_report('post','${POST_B}','because',null)`) || ''));
  check('unknown target refused', /target_not_found/.test(await err(A, `select public.submit_report('post','00000000-0000-4000-8000-000000000999','spam',null)`) || ''));
  check('not-a-uuid target refused', /target_not_found/.test(await err(A, `select public.submit_report('post','fixture-local','spam',null)`) || ''));
  check('guests cannot report', !!(await err(null, `select public.submit_report('post','${POST_B}','spam',null)`)));
  check('direct insert into reports is closed', !!(await err(A, `insert into reports (reporter_id, target_type, target_id, reason) values ('${A}','post','${POST_B}','x')`)));
  check('reports are not readable by users', !!(await err(A, 'select * from reports')) || (await count(A, 'select count(*)::int n from reports')) === 0);
  check('a message you cannot see cannot be reported', /target_not_found/.test(await err(A, `select public.submit_report('message','${MSG_BC}','harassment',null)`) || ''));
  const rm = await report(C, 'message', MSG_BC, 'harassment');
  check('a member can report a message', rm.ok === true && rm.hidden === false, JSON.stringify(rm));
  const ru = await report(C, 'user', B, 'harassment');
  check('a user can be reported (never auto-hidden)', ru.ok === true && ru.hidden === false);

  // --- auto-hide at 3 distinct reporters
  const r3 = await report(C, 'post', POST_B, 'spam');
  check('2 reporters: still visible', r3.hidden === false && (await count(D, `select count(*)::int n from posts where id = '${POST_B}'`)) === 1);
  const r4 = await report(D, 'post', POST_B, 'privacy_plate_or_face');
  check('3rd distinct reporter hides the post', r4.hidden === true && (await count(C, `select count(*)::int n from posts where id = '${POST_B}'`)) === 0, JSON.stringify(r4));
  check('hidden post: guests cannot see it', (await count(null, `select count(*)::int n from posts where id = '${POST_B}'`)) === 0);
  check('hidden post: its owner still sees it', (await count(B, `select count(*)::int n from posts where id = '${POST_B}'`)) === 1);
  await db.exec(`insert into apex_admins (user_id) values ('${E}')`);
  check('hidden post: an admin sees it', (await count(E, `select count(*)::int n from posts where id = '${POST_B}'`)) === 1);
  check('apex_is_admin true only for admins', (await as(E, 'select public.apex_is_admin() a')).rows[0].a === true && (await as(A, 'select public.apex_is_admin() a')).rows[0].a === false);
  check('apex_admins is not readable by users', !!(await err(A, 'select * from apex_admins')) || (await count(A, 'select count(*)::int n from apex_admins')) === 0);
  const rc = await report(C, 'comment', COMMENT_B, 'child_safety');
  check('child-safety report hides a comment at once', rc.hidden === true && (await count(A, `select count(*)::int n from post_comments where id = '${COMMENT_B}'`)) === 0);
  const rs = await report(A, 'spot', CARD_B, 'doxxing_location');
  check('a map spot (card) can be reported', rs.ok === true && rs.hidden === false);

  // --- blocks (state reset of hiding so visibility tests only see the block)
  await db.exec(`update posts set hidden_at = null; update post_comments set hidden_at = null;`);
  check('before the block: A sees B post, comment, card', (await count(A, `select (select count(*) from posts where id='${POST_B}') + (select count(*) from post_comments where id='${COMMENT_B}') + (select count(*) from garage where id='${CARD_B}') n`)) === 3);
  const b1 = (await as(A, 'select public.block_user($1) r', [B])).rows[0].r;
  check('block_user ok', b1.ok === true);
  check('block ends friendship and follows both ways', (await db.query(`select count(*)::int n from friend_requests where (sender_id='${A}' and receiver_id='${B}') or (sender_id='${B}' and receiver_id='${A}')`)).rows[0].n === 0
    && (await db.query(`select count(*)::int n from follows where (follower_id='${A}' and following_id='${B}') or (follower_id='${B}' and following_id='${A}')`)).rows[0].n === 0);
  check('A no longer sees B posts / comments / cards', (await count(A, `select (select count(*) from posts where user_id='${B}') + (select count(*) from post_comments where user_id='${B}') + (select count(*) from garage where user_id='${B}') n`)) === 0);
  check('B no longer sees A posts (both directions)', (await count(B, `select count(*)::int n from posts where user_id='${A}'`)) === 0);
  check('C (not involved) still sees both', (await count(C, `select count(*)::int n from posts where user_id in ('${A}','${B}')`)) === 2);
  check('A does not see B messages; B sees own', (await count(A, `select count(*)::int n from messages where id='${MSG_BA}'`)) === 0 && (await count(B, `select count(*)::int n from messages where id='${MSG_BA}'`)) === 1);
  check('B cannot message A in their old chat', !!(await err(B, `insert into messages (conversation_id, sender_id, content) values ('${CONV_AB}','${B}','still there?')`)));
  check('A cannot message B either', !!(await err(A, `insert into messages (conversation_id, sender_id, content) values ('${CONV_AB}','${A}','x')`)));
  check('B cannot open a new chat with A', /blocked/.test(await err(B, `select public.get_or_create_direct_conversation('${A}')`) || ''));
  check('B cannot friend-request A', !!(await err(B, `insert into friend_requests (sender_id, receiver_id, status) values ('${B}','${A}','pending')`)));
  check('B cannot follow A', !!(await err(B, `insert into follows (follower_id, following_id) values ('${B}','${A}')`)));
  check('B cannot comment on A post', !!(await err(B, `insert into post_comments (post_id, user_id, content) values ('${POST_A}','${B}','hey')`)));
  check('C can still comment on A post and message B', !(await err(C, `insert into post_comments (post_id, user_id, content) values ('${POST_A}','${C}','nice')`))
    && !(await err(C, `insert into messages (conversation_id, sender_id, content) values ('${CONV_BC}','${C}','ok')`)));
  check('C cannot learn that A blocked B', (await as(C, 'select public.apex_blocked_with_me($1) x', [B])).rows[0].x === false);
  const mine = (await as(A, 'select * from public.get_my_blocks()')).rows;
  check('get_my_blocks lists B with username', mine.length === 1 && mine[0].user_id === B && mine[0].username === 'bob', JSON.stringify(mine));
  check('B does not see A\'s block list', (await as(B, 'select * from public.get_my_blocks()')).rows.length === 0);
  check('blocking yourself is refused', !!(await err(A, `select public.block_user('${A}')`)));
  check('guests cannot block', !!(await err(null, `select public.block_user('${B}')`)));
  await as(A, 'select public.unblock_user($1)', [B]);
  check('unblock: A sees B posts again', (await count(A, `select count(*)::int n from posts where user_id='${B}'`)) === 1);
  check('unblock: a new chat works again', !(await err(B, `select public.get_or_create_direct_conversation('${A}')`)));
}

await db.exec(MIGRATION);
await suite('first apply');
await db.exec(MIGRATION);
await suite('re-applied (idempotent)');
await db.exec(ROLLBACK);
console.log('\n== rollback');
check('rollback: direct report insert works again', !(await err(A, `insert into reports (reporter_id, target_type, target_id, reason) values ('${A}','post','${POST_B}','x')`)));
check('rollback: submit_report is gone', /does not exist/.test(await err(A, `select public.submit_report('post','${POST_B}','spam',null)`) || ''));
check('rollback: data kept (reports, blocks columns)', (await db.query(`select count(*)::int n from information_schema.columns where table_name='reports' and column_name='reason_code'`)).rows[0].n === 1);
await db.exec(MIGRATION);
await suite('applied again after rollback');

// ---------------------------------------------------------------------------------------------------------------
// A3: admin queue and enforcement (2026-11-27_moderation_admin.sql)
const POST_C = '00000000-0000-4000-8000-0000000000c1';
const act = (uid, id, action, note = null, days = null) => as(uid, 'select public.admin_act($1,$2,$3,$4) r', [id, action, note, days]).then(r => r.rows[0].r);
async function adminSuite(label) {
  console.log('\n== ' + label);
  await db.exec(`delete from reports; delete from user_blocks; delete from apex_admins; delete from user_restrictions; delete from moderation_actions;
    delete from posts where id = '${POST_C}'; insert into posts (id, user_id, caption, media_url) values ('${POST_C}','${C}','C post','https://x/c.jpg');
    insert into post_media (post_id, media_url) values ('${POST_C}','https://x/c2.jpg');
    update posts set hidden_at = null, hidden_reason = null; update post_comments set hidden_at = null, hidden_reason = null;
    insert into apex_admins (user_id) values ('${E}');`);
  const rp = await report(A, 'post', POST_B, 'harassment', 'see caption');
  await report(D, 'post', POST_B, 'spam');
  const rcs = await report(A, 'post', POST_C, 'child_safety');
  check('child-safety post hidden at once', rcs.hidden === true);
  check('a non-admin cannot read the queue', /not_admin/.test(await err(A, `select * from public.admin_list_reports('open', 50)`) || ''));
  check('a non-admin cannot act', /not_admin/.test(await err(A, `select public.admin_act('${rp.id}','hide',null,null)`) || ''));
  const q = (await as(E, `select * from public.admin_list_reports('open', 50)`)).rows;
  check('admin queue lists open reports, child safety first', q.length === 3 && q[0].reason_code === 'child_safety' && q[0].target_id === POST_C, JSON.stringify(q.map(r => r.reason_code)));
  const qb = q.find(r => r.report_id === rp.id);
  check('queue row: names, preview, count on target', qb && qb.reporter_name === 'alice' && qb.target_username === 'bob' && qb.preview === 'B post' && qb.reports_on_target === 2 && qb.details === 'see caption', JSON.stringify(qb));
  // evidence: the author cannot delete a post under child-safety review (0 rows, media rows kept)
  await as(C, `delete from post_media where post_id = '${POST_C}'`);
  await as(C, `delete from posts where id = '${POST_C}'`);
  check("evidence kept: post and media rows under child-safety review survive the author's delete",
    Number((await db.query(`select (select count(*) from posts where id='${POST_C}') + (select count(*) from post_media where post_id='${POST_C}') n`)).rows[0].n) === 2);
  const h = await act(E, rp.id, 'hide', 'harassing caption');
  check('admin hide: ok, post hidden for others, reports on the target actioned', h.ok === true && (await count(C, `select count(*)::int n from posts where id='${POST_B}'`)) === 0
    && (await db.query(`select count(*)::int n from reports where target_id='${POST_B}' and status='actioned'`)).rows[0].n === 2);
  check('the hiding is a moderator hide', (await db.query(`select hidden_reason r from posts where id='${POST_B}'`)).rows[0].r === 'moderator:harassment');
  const rb = await report(C, 'user', B, 'harassment');
  const sus = await act(E, rb.id, 'suspend', 'repeated harassment', 7);
  check('suspend returns an end date about 7 days ahead', sus.ok === true && Math.abs(new Date(sus.until) - Date.now() - 7 * 864e5) < 60e3, JSON.stringify(sus));
  check('suspended: cannot post', !!(await err(B, `insert into posts (user_id, caption) values ('${B}','x')`)));
  check('suspended: cannot comment', !!(await err(B, `insert into post_comments (post_id, user_id, content) values ('${POST_A}','${B}','x')`)));
  check('suspended: cannot message', !!(await err(B, `insert into messages (conversation_id, sender_id, content) values ('${CONV_BC}','${B}','x')`)));
  check('suspended: cannot friend-request or follow', !!(await err(B, `insert into friend_requests (sender_id, receiver_id, status) values ('${B}','${D}','pending')`)) && !!(await err(B, `insert into follows (follower_id, following_id) values ('${B}','${D}')`)));
  check('others still post', !(await err(D, `insert into posts (user_id, caption) values ('${D}','fine')`)));
  const mine = (await as(B, 'select * from public.get_my_restrictions()')).rows;
  check('get_my_restrictions tells B (kind, end date, reason)', mine.length === 1 && mine[0].kind === 'suspend' && !!mine[0].until && mine[0].reason === 'repeated harassment', JSON.stringify(mine));
  check("nobody else sees B's restriction", (await as(A, 'select * from public.get_my_restrictions()')).rows.length === 0
    && (!!(await err(A, 'select * from user_restrictions')) || (await count(A, 'select count(*)::int n from user_restrictions')) === 0));
  const rb2 = await report(D, 'user', B, 'spam');
  await act(E, rb2.id, 'warn', 'spam warning');
  check('a warning keeps a running suspension', (await db.query(`select kind from user_restrictions where user_id='${B}'`)).rows[0].kind === 'suspend');
  await as(E, 'select public.admin_lift_restriction($1, $2)', [B, 'appeal accepted']);
  check('lift: B can post again', !(await err(B, `insert into posts (user_id, caption) values ('${B}','back')`)));
  const rd = await report(A, 'user', D, 'spam');
  await act(E, rd.id, 'warn', 'please stop');
  check('warn: D still posts and sees an unread warning', !(await err(D, `insert into posts (user_id, caption) values ('${D}','ok')`)) && (await as(D, 'select * from public.get_my_restrictions()')).rows[0]?.acknowledged === false);
  await as(D, 'select public.ack_my_warning()');
  check('warning acknowledged', (await as(D, 'select * from public.get_my_restrictions()')).rows[0]?.acknowledged === true);
  const rd2 = await report(C, 'user', D, 'harassment');
  const ban = await act(E, rd2.id, 'ban', 'ban');
  check('ban: no end date, D cannot post', ban.until === null && !!(await err(D, `insert into posts (user_id, caption) values ('${D}','x')`)));
  const rcs2 = (await db.query(`select id from reports where target_id = '${POST_C}'`)).rows[0].id;
  await act(E, rcs2, 'dismiss', 'not a child-safety issue');
  check('dismiss: an automatic hide is undone, report dismissed', (await count(A, `select count(*)::int n from posts where id='${POST_C}'`)) === 1
    && (await db.query(`select status from reports where id='${rcs2}'`)).rows[0].status === 'dismissed');
  check('after review the author can delete it', (await as(C, `delete from posts where id = '${POST_C}' returning id`)).rows.length === 1);
  await act(E, rp.id, 'restore', 'appeal');
  check('restore: a moderator hide is undone', (await count(C, `select count(*)::int n from posts where id='${POST_B}'`)) === 1);
  // the admin reported by someone: cannot restrict themselves
  await db.exec(`insert into reports (reporter_id, target_type, target_id, reason, reason_code, target_user_id) values ('${A}','user','${E}','spam','spam','${E}')`);
  const selfRep = (await db.query(`select id from reports where target_id='${E}'`)).rows[0].id;
  check('an admin cannot restrict themselves', /cannot_restrict_yourself/.test(await err(E, `select public.admin_act('${selfRep}','ban',null,null)`) || ''));
  const log = (await db.query('select action, admin_id from moderation_actions order by created_at')).rows;
  check('every action is in the audit log, by the admin', log.length === 8 && log.every(l => l.admin_id === E), JSON.stringify(log.map(l => l.action)));
  check('users (even admins) cannot read or change the audit log through the API', !!(await err(E, 'select * from moderation_actions')) && !!(await err(E, 'delete from moderation_actions')));
  check('invalid action refused', /invalid_action/.test(await err(E, `select public.admin_act('${rp.id}','nuke',null,null)`) || ''));
  await db.exec('delete from user_restrictions');
}
await db.exec(ADMIN);
await adminSuite('admin: first apply');
await db.exec(ADMIN);
await adminSuite('admin: re-applied (idempotent)');
await db.exec(ADMIN_ROLLBACK);
console.log('\n== admin rollback');
check('admin rollback: queue function gone', /does not exist/.test(await err(E, `select * from public.admin_list_reports('open', 5)`) || ''));
check('admin rollback: audit log data kept', (await db.query(`select count(*)::int n from information_schema.tables where table_name='moderation_actions'`)).rows[0].n === 1);
await db.exec(ADMIN);
await adminSuite('admin: applied again after rollback');

console.log(`\n${passed} passed, ${failed} failed`);
await db.close();
process.exitCode = failed ? 1 : 0;
