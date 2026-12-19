// Offline SQL test for 2026-12-20_post_likes_author_link.sql (the empty feed, DECISIONS D63). PGlite (WebAssembly
// Postgres, dev only) with a small Supabase-like stub (roles, auth.users, auth.uid(), RLS), the real
// 2026-11-26_post_likes.sql applied first, then the fix, then the rollback. The "second link" check copies how the
// server API (PostgREST) finds a many-to-many link: a table whose foreign keys to both sides are all in its primary key.
// No network. Run: node scripts/ui-migration/test-post-likes-link-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const LIKES = read('2026-11-26_post_likes.sql');
const FIX = read('2026-12-20_post_likes_author_link.sql');
const ROLLBACK = read('2026-12-20_post_likes_author_link_rollback.sql');

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const P1 = '00000000-0000-4000-8000-000000000001';
const P2 = '00000000-0000-4000-8000-000000000002';

const STUB = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
create table public.profiles (id uuid primary key references auth.users (id) on delete cascade, username text);
create table public.garage (id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles (id) on delete cascade);
create table public.posts (
  id uuid primary key, user_id uuid not null references public.profiles (id) on delete cascade,
  car_id uuid references public.garage (id), likes_count int default 0, created_at timestamptz default now());
alter table public.posts enable row level security;
create policy posts_read on public.posts for select using (true);
grant select on public.posts to anon, authenticated;
create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade, content text);
`;

// PostgREST many-to-many: a table with a FK to each side whose columns are all part of its primary key
const SECOND_LINKS = `
select j.conrelid::regclass::text as via
from pg_constraint j
join pg_constraint k on k.conrelid = j.conrelid and k.contype = 'f'
join pg_constraint pk on pk.conrelid = j.conrelid and pk.contype = 'p'
where j.contype = 'f'
  and j.confrelid = 'public.posts'::regclass and k.confrelid = 'public.profiles'::regclass
  and j.conkey <@ pk.conkey and k.conkey <@ pk.conkey
order by 1`;
const target = `select confrelid::regclass::text as t, confdeltype as del from pg_constraint where conname = 'post_likes_user_id_fkey'`;

const db = new PGlite();
const rows = async (sql, params) => (await db.query(sql, params)).rows;
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}"}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  }
};
const tryq = async sql => {
  try {
    await db.exec(sql);
    return null;
  } catch (e) {
    return e;
  }
};

await db.exec(STUB);
await db.exec(`
insert into auth.users values ('${A}'), ('${B}');
insert into public.profiles values ('${A}', 'a'), ('${B}', 'b');
insert into public.posts (id, user_id) values ('${P1}', '${A}'), ('${P2}', '${B}');`);
await db.exec(LIKES);
await as(A, () => db.exec(`insert into public.post_likes (post_id, user_id) values ('${P2}', '${A}')`));

// before: the bug
check('before: post_likes is a second posts-profiles link', JSON.stringify((await rows(SECOND_LINKS)).map(r => r.via)) === '["post_likes"]');

// the fix
await db.exec(FIX);
const t = (await rows(target))[0];
check('fix: post_likes.user_id now points at auth.users', t?.t === 'auth.users', JSON.stringify(t));
check('fix: delete still cascades', t?.del === 'c', JSON.stringify(t));
check('fix: no second posts-profiles link is left', (await rows(SECOND_LINKS)).length === 0, JSON.stringify(await rows(SECOND_LINKS)));
const authorLinks = await rows(`select conname from pg_constraint where contype = 'f' and conrelid = 'public.posts'::regclass and confrelid = 'public.profiles'::regclass`);
check('fix: the author link posts.user_id stays the only direct one', JSON.stringify(authorLinks.map(r => r.conname)) === '["posts_user_id_fkey"]');
const commentLink = await rows(`select 1 from pg_constraint where conname = 'post_comments_user_id_fkey' and confrelid = 'public.profiles'::regclass`);
check('fix: comments keep their link to profiles (the comment list reads authors through it)', commentLink.length === 1);
check('fix: the like made before is kept', (await rows(`select count(*)::int n from public.post_likes`))[0].n === 1);
check('fix: the like count is unchanged', (await rows(`select likes_count from public.posts where id = $1`, [P2]))[0].likes_count === 1);

// the rules still hold
const liked = await as(B, () => tryq(`insert into public.post_likes (post_id, user_id) values ('${P1}', '${B}')`));
check('rules: you can still like a post as yourself', liked === null, liked?.message);
check('rules: the trigger still counts the like', (await rows(`select likes_count from public.posts where id = $1`, [P1]))[0].likes_count === 1);
const forged = await as(B, () => tryq(`insert into public.post_likes (post_id, user_id) values ('${P2}', '${A}')`));
check('rules: you cannot like as someone else', !!forged);
const ghost = await tryq(`insert into public.post_likes (post_id, user_id) values ('${P1}', '00000000-0000-4000-8000-0000000000ff')`);
check('rules: a like by a user who does not exist is refused', !!ghost && /foreign key/i.test(ghost.message), ghost?.message);
await as(B, () => db.exec(`delete from public.post_likes where post_id = '${P1}'`));
check('rules: unlike still works and lowers the count', (await rows(`select likes_count from public.posts where id = $1`, [P1]))[0].likes_count === 0);

// a deleted account takes its likes with it
await db.exec(`delete from auth.users where id = '${A}'`);
check('delete: an account deleted from auth takes its likes', (await rows(`select count(*)::int n from public.post_likes where user_id = $1`, [A]))[0].n === 0);
await db.exec(`insert into auth.users values ('${A}'); insert into public.profiles values ('${A}', 'a');
  insert into public.posts (id, user_id) values ('${P1}', '${A}') on conflict do nothing;`);

// running the fix twice is harmless
check('fix: can run again', (await tryq(FIX)) === null);

// rollback
await as(B, () => db.exec(`insert into public.post_likes (post_id, user_id) values ('${P1}', '${B}')`));
const rb = await tryq(ROLLBACK);
check('rollback: runs', rb === null, rb?.message);
check('rollback: post_likes.user_id points at profiles again', (await rows(target))[0]?.t === 'profiles');
check('rollback: likes are kept', (await rows(`select count(*)::int n from public.post_likes`))[0].n === 1);
check('rollback: and the second link is back (what the fix removes)', (await rows(SECOND_LINKS)).length === 1);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
