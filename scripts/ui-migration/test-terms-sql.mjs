// Offline SQL test for 2026-11-27_terms_acceptance.sql (legal sprint A8). PGlite + the Supabase-like stub used by
// the other SQL tests. No network. Run: node scripts/ui-migration/test-terms-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db', rel), 'utf8');
const MIGRATION = read('migrations/2026-11-27_terms_acceptance.sql');
const ROLLBACK = read('migrations/2026-11-27_terms_acceptance_rollback.sql');

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const POST = '00000000-0000-4000-8000-0000000000b1';
const CONV = '00000000-0000-4000-8000-0000000000ab';

const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role; grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create table public.profiles (id uuid primary key, username text);
create table if not exists public.apex_settings (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table public.apex_settings enable row level security; revoke all on public.apex_settings from anon, authenticated;
create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid references profiles(id), caption text);
alter table public.posts enable row level security;
create policy p_sel on public.posts for select using (true);
create policy p_ins on public.posts for insert with check (auth.uid() = user_id);
create table public.post_comments (id uuid primary key default gen_random_uuid(), post_id uuid references posts(id), user_id uuid references profiles(id), content text);
alter table public.post_comments enable row level security;
create policy c_sel on public.post_comments for select using (true);
create policy c_ins on public.post_comments for insert with check (auth.uid() = user_id);
create table public.messages (id uuid primary key default gen_random_uuid(), conversation_id uuid, sender_id uuid references profiles(id), content text);
alter table public.messages enable row level security;
create policy m_ins on public.messages for insert with check (auth.uid() = sender_id);
insert into profiles values ('${A}','a'),('${B}','b'); insert into posts (id, user_id, caption) values ('${POST}','${B}','b');
`);
async function as(uid, sql, params = []) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : '{"role":"anon"}']);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claims', '', false)`); }
}
const err = async (uid, sql) => { try { await as(uid, sql); return null; } catch (e) { return String(e.message || e); } };
const status = async uid => (await as(uid, 'select public.get_terms_status() s')).rows[0].s;

async function suite(label) {
  console.log(`\n== ${label}`);
  await db.exec(`delete from terms_acceptances; delete from messages; delete from post_comments; delete from posts where id <> '${POST}'; update apex_settings set value = '' where key = 'terms_required_version';`);
  const s0 = await status(A);
  check('off by default: nothing required, counts as accepted', s0.required === null && s0.accepted === true, JSON.stringify(s0));
  check('off: posting, commenting, messaging work as before', !(await err(A, `insert into posts (user_id, caption) values ('${A}','x')`))
    && !(await err(A, `insert into post_comments (post_id, user_id, content) values ('${POST}','${A}','x')`))
    && !(await err(A, `insert into messages (conversation_id, sender_id, content) values ('${CONV}','${A}','x')`)));
  check('off: accepting is refused (no version to accept)', /wrong_version/.test(await err(A, `select public.accept_terms('2.1')`) || ''));
  await db.exec(`update apex_settings set value = '2.1' where key = 'terms_required_version'`);
  const s1 = await status(A);
  check('on: version 2.1 required, A has not accepted', s1.required === '2.1' && s1.accepted === false, JSON.stringify(s1));
  check('on, not accepted: post refused', !!(await err(A, `insert into posts (user_id, caption) values ('${A}','x')`)));
  check('on, not accepted: comment refused', !!(await err(A, `insert into post_comments (post_id, user_id, content) values ('${POST}','${A}','x')`)));
  check('on, not accepted: message refused', !!(await err(A, `insert into messages (conversation_id, sender_id, content) values ('${CONV}','${A}','x')`)));
  check('a different version cannot be accepted', /wrong_version/.test(await err(A, `select public.accept_terms('9.9')`) || ''));
  check('guests cannot accept', !!(await err(null, `select public.accept_terms('2.1')`)));
  await as(A, `select public.accept_terms('2.1')`);
  await as(A, `select public.accept_terms('2.1')`); // twice: harmless
  check('accepted: status true, one row with time', (await status(A)).accepted === true
    && (await db.query(`select count(*)::int n from terms_acceptances where user_id='${A}' and version='2.1' and accepted_at is not null`)).rows[0].n === 1);
  check('accepted: post, comment, message work', !(await err(A, `insert into posts (user_id, caption) values ('${A}','y')`))
    && !(await err(A, `insert into post_comments (post_id, user_id, content) values ('${POST}','${A}','y')`))
    && !(await err(A, `insert into messages (conversation_id, sender_id, content) values ('${CONV}','${A}','y')`)));
  check('B (not accepted) is still refused', !!(await err(B, `insert into posts (user_id, caption) values ('${B}','x')`)));
  check('people see only their own acceptances', (await as(B, 'select count(*)::int n from terms_acceptances')).rows[0].n === 0);
  check('nobody writes acceptances directly', !!(await err(B, `insert into terms_acceptances (user_id, version) values ('${B}','2.1')`)));
  await db.exec(`update apex_settings set value = '2.2' where key = 'terms_required_version'`);
  check('a new version must be accepted again', (await status(A)).accepted === false && !!(await err(A, `insert into posts (user_id, caption) values ('${A}','z')`)));
}
await db.exec(MIGRATION);
await suite('first apply');
await db.exec(MIGRATION);
await suite('re-applied');
await db.exec(ROLLBACK);
console.log('\n== rollback');
await db.exec(`update apex_settings set value = '2.1' where key = 'terms_required_version'`);
check('rollback: posting works without acceptance', !(await err(B, `insert into posts (user_id, caption) values ('${B}','r')`)));
check('rollback: records kept', (await db.query(`select count(*)::int n from information_schema.tables where table_name='terms_acceptances'`)).rows[0].n === 1);
await db.exec(MIGRATION);
await suite('applied again after rollback');
console.log(`\n${passed} passed, ${failed} failed`);
await db.close();
process.exitCode = failed ? 1 : 0;
