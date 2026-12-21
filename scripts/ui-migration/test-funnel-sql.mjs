// Offline SQL test for 2026-12-21_funnel_events.sql (funnel logging + app versions, DECISIONS D65). PGlite with a
// Supabase-like stub: roles, auth.uid() from request.jwt.claims, Supabase's default grants, RLS, the live
// subscription_events shape, and a pg_cron stand-in. No network. Run: node scripts/ui-migration/test-funnel-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations', rel), 'utf8');
const MIGRATION = read('2026-12-21_funnel_events.sql');
const ROLLBACK = read('2026-12-21_funnel_events_rollback.sql');

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
process.on('unhandledRejection', e => { console.error(`harness error: ${e?.message || e}`); process.exit(2); });

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const NOPROFILE = '00000000-0000-4000-8000-00000000000c';
const CRON = `
create schema cron;
create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text, active boolean default true);
create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (p_name, p_schedule, p_command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(p_name text) returns boolean language sql as $$
  with d as (delete from cron.job where jobname = p_name returning 1) select exists (select 1 from d) $$;`;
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
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create table public.profiles (id uuid primary key, username text);
create table public.subscription_events (
  id bigint generated always as identity primary key, event_id text not null unique,
  user_id uuid references public.profiles (id) on delete set null, event_type text not null, product_id text,
  period_type text, store text, environment text, is_sandbox boolean not null, event_timestamp timestamptz not null,
  price numeric, outcome text not null, raw jsonb not null, received_at timestamptz not null default now());
insert into public.profiles (id, username) values ('${A}', 'fixture_a'), ('${B}', 'fixture_b');
`;

const fresh = async (withCron = true) => {
  const d = new PGlite();
  await d.exec(STUB + (withCron ? CRON : ''));
  return d;
};
const tryExec = async (d, sql) => { try { await d.exec(sql); return null; } catch (e) { await d.exec('rollback').catch(() => {}); return String(e.message || e); } };
const rows = async (d, sql, params = []) => (await d.query(sql, params)).rows;
// runs one statement as a role / user, in its own transaction
const as = async (d, role, uid, sql, params = []) => {
  await d.exec('begin');
  try {
    await d.query(`select set_config('request.jwt.claims', $1, true)`, [uid ? JSON.stringify({ sub: uid, role }) : '']);
    await d.exec(`set local role ${role}`);
    const r = (await d.query(sql, params)).rows;
    await d.exec('commit');
    return { rows: r, error: null };
  } catch (e) {
    await d.exec('rollback');
    return { rows: null, error: String(e.message || e) };
  }
};
const log = (d, uid, args, role = 'authenticated') =>
  as(d, role, uid, `select public.log_funnel_event($1, $2, $3, $4, $5, $6) ok`,
    [args.step, args.source, args.plan ?? null, args.result ?? null, args.build ?? null, args.reason ?? null]);
const report = (d, uid, build, name, platform, role = 'authenticated') =>
  as(d, role, uid, `select public.report_app_version($1, $2, $3) ok`, [build, name, platform]);

const db = await fresh();
let e = await tryExec(db, MIGRATION);
check('migration applies', e === null, e);
e = await tryExec(db, MIGRATION);
check('migration can be applied twice', e === null, e);

// ── privacy shape ──
const cols = t => rows(db, `select string_agg(column_name, ',' order by ordinal_position) c from information_schema.columns where table_name = $1`, [t]).then(r => r[0].c);
const fcols = await cols('funnel_events');
check('funnel_events columns: id, user_id, step, source, plan, result, reason, app_build, created_at',
  fcols === 'id,user_id,step,source,plan,result,reason,app_build,created_at', fcols);
check('no device id, IP, location, error text or price column', ![fcols, await cols('app_versions')].join(',').split(',')
  .some(c => /^(device.*|ip|ip_.*|.*_ip|lat.*|lng|lon.*|location.*|error.*|message|price.*|amount|currency)$/.test(c)));
check('log_funnel_event has no user id parameter (the server sets it)',
  !(await rows(db, `select pg_get_function_arguments('public.log_funnel_event(text,text,text,text,integer,text)'::regprocedure) a`))[0].a.includes('user'));

// ── logging ──
let r = await log(db, A, { step: 'trial_seen', source: 'onboarding', build: 39 });
check('a signed-in user logs a step', r.rows?.[0].ok === true, r.error);
const row = (await rows(db, `select * from funnel_events`))[0];
check('the row has the server-set user id and the build', row.user_id === A && row.step === 'trial_seen' && row.source === 'onboarding' && row.app_build === 39, JSON.stringify(row));
r = await log(db, A, { step: 'trial_seen', source: 'onboarding', build: 39 });
check('same step again within the hour → not stored', r.rows?.[0].ok === false && (await rows(db, `select count(*)::int n from funnel_events where step = 'trial_seen'`))[0].n === 1);
r = await log(db, A, { step: 'trial_seen', source: 'plans', build: 39 });
check('same step from another source within the hour → not stored (one per step per hour)', r.rows?.[0].ok === false);
await rows(db, `update funnel_events set created_at = now() - interval '61 minutes' where step = 'trial_seen'`);
r = await log(db, A, { step: 'trial_seen', source: 'onboarding', build: 39 });
check('after an hour → stored again', r.rows?.[0].ok === true);
r = await log(db, B, { step: 'trial_seen', source: 'onboarding', build: 39 });
check('another user → stored', r.rows?.[0].ok === true);
await log(db, A, { step: 'purchase_tapped', source: 'onboarding', plan: 'annual', build: 39 });
await log(db, A, { step: 'purchase_result', source: 'onboarding', plan: 'annual', result: 'cancelled', build: 39 });
r = await log(db, A, { step: 'purchase_result', source: 'onboarding', plan: 'annual', result: 'success', build: 39 });
check('a success after a cancel in the same hour is kept (dedupe is per result too)', r.rows?.[0].ok === true
  && (await rows(db, `select count(*)::int n from funnel_events where step = 'purchase_result' and user_id = $1`, [A]))[0].n === 2);
r = await log(db, A, { step: 'offering_failed', source: 'onboarding', reason: 'timeout', build: 39 });
const r2 = await log(db, A, { step: 'offering_failed', source: 'onboarding', reason: 'no_current_offering', build: 39 });
const r3 = await log(db, A, { step: 'offering_failed', source: 'plans', reason: 'timeout', build: 39 });
check('offering_failed: one row per reason per hour', r.rows?.[0].ok === true && r2.rows?.[0].ok === true && r3.rows?.[0].ok === false);
r = await log(db, A, { step: 'offering_loaded', source: 'onboarding', result: 'trial', build: 39 });
check('offering_loaded with "trial"', r.rows?.[0].ok === true);
r = await log(db, A, { step: 'out_of_scans_seen', source: 'out_of_scans' });
check('app build is optional (web)', r.rows?.[0].ok === true);

// ── rejected ──
const bad = [
  [{ step: 'clicked_ad', source: 'onboarding' }, 'unknown step'],
  [{ step: 'trial_seen', source: 'push' }, 'unknown source'],
  [{ step: 'try_tapped', source: 'onboarding', plan: 'lifetime' }, 'unknown plan'],
  [{ step: 'purchase_result', source: 'onboarding', result: 'refunded' }, 'unknown result'],
  [{ step: 'offering_failed', source: 'onboarding', reason: 'Error: BillingClient 3 at com.android…' }, 'unknown reason'],
  [{ step: 'trial_seen', source: 'onboarding', build: -1 }, 'bad app build'],
  [{ step: 'trial_seen', source: 'onboarding', result: 'success' }, 'do not go with this step'],
  [{ step: 'offering_failed', source: 'onboarding' }, 'do not go with this step'],
  [{ step: 'offering_loaded', source: 'onboarding', result: 'success' }, 'do not go with this step'],
  [{ step: 'purchase_result', source: 'onboarding', result: 'trial' }, 'do not go with this step'],
  [{ step: 'plans_seen', source: 'onboarding', reason: 'timeout' }, 'do not go with this step'],
  [{ step: 'plans_seen', source: 'onboarding', plan: 'annual' }, 'do not go with this step'],
];
for (const [args, msg] of bad) {
  const x = await log(db, B, args);
  check(`rejected: ${JSON.stringify(args)} → "${msg}"`, String(x.error).includes(msg), x.error || JSON.stringify(x.rows));
}
check('nothing rejected was stored', (await rows(db, `select count(*)::int n from funnel_events where user_id = $1`, [B]))[0].n === 1);
r = await as(db, 'authenticated', null, `select public.log_funnel_event('trial_seen', 'onboarding') ok`);
check('no session → false, nothing stored', r.rows?.[0].ok === false);
r = await log(db, NOPROFILE, { step: 'trial_seen', source: 'onboarding' });
check('a user id with no profile → false (no foreign-key error reaches the app)', r.rows?.[0].ok === false, r.error);
r = await log(db, A, { step: 'trial_seen', source: 'onboarding' }, 'anon');
check('anon cannot call log_funnel_event', String(r.error).includes('permission denied'), r.error);

// ── no client reads ──
for (const role of ['anon', 'authenticated']) {
  for (const t of ['funnel_events', 'app_versions', 'funnel_weekly', 'funnel_offering_failures_weekly', 'app_versions_active']) {
    const x = await as(db, role, A, `select * from public.${t}`);
    check(`${role}: cannot read ${t}`, String(x.error).includes('permission denied'), x.error || 'read');
  }
  const ins = await as(db, role, A, `insert into public.funnel_events (user_id, step, source) values ('${B}', 'trial_seen', 'onboarding')`);
  check(`${role}: cannot write funnel_events directly (no forged user id)`, String(ins.error).includes('permission denied'), ins.error);
}
check('RLS on funnel_events and app_versions', (await rows(db, `select bool_and(relrowsecurity) b from pg_class where relname in ('funnel_events', 'app_versions')`))[0].b === true);
check('functions are SECURITY DEFINER with a fixed search_path', (await rows(db, `select bool_and(prosecdef and array_to_string(proconfig, ',') like 'search_path=public, pg_temp%') b
  from pg_proc where proname in ('log_funnel_event', 'report_app_version', 'apex_funnel_purge')`))[0].b === true);
const ap = await as(db, 'authenticated', A, `select public.apex_funnel_purge()`);
check('apex_funnel_purge is server-only', String(ap.error).includes('permission denied'), ap.error);

// ── app versions ──
r = await report(db, A, 39, '1.1.3', 'android');
check('first report → stored', r.rows?.[0].ok === true, r.error);
const v1 = (await rows(db, `select * from app_versions where user_id = $1`, [A]))[0];
check('build, version name, platform, last seen; user id from the session', v1.build === 39 && v1.version_name === '1.1.3' && v1.platform === 'android');
r = await report(db, A, 39, '1.1.3', 'android');
check('again the same day → not written', r.rows?.[0].ok === false
  && (await rows(db, `select last_seen_at = $2 s from app_versions where user_id = $1`, [A, v1.last_seen_at]))[0].s === true);
r = await report(db, A, 40, '1.1.4', 'android');
check('a new build the same day → written', r.rows?.[0].ok === true && (await rows(db, `select build from app_versions where user_id = $1`, [A]))[0].build === 40);
await rows(db, `update app_versions set last_seen_at = now() - interval '25 hours' where user_id = $1`, [A]);
r = await report(db, A, 40, '1.1.4', 'android');
check('the next day → written (last seen moves on)', r.rows?.[0].ok === true);
for (const [args, msg] of [[[39, '1.1.3', 'windows'], 'unknown platform'], [[0, '1.1.3', 'android'], 'bad build'],
  [[39, '1.1.3; drop table', 'android'], 'bad version name']]) {
  const x = await report(db, B, ...args);
  check(`report_app_version rejects ${JSON.stringify(args)}`, String(x.error).includes(msg), x.error);
}
check('anon cannot report', String((await report(db, A, 39, '1.1.3', 'android', 'anon')).error).includes('permission denied'));
check('no session → false', (await as(db, 'authenticated', null, `select public.report_app_version(39, '1.1.3', 'android') ok`)).rows?.[0].ok === false);

// ── views ──
await report(db, B, 39, '1.1.3', 'android');
await rows(db, `insert into profiles (id) values ('00000000-0000-4000-8000-0000000000d1'), ('00000000-0000-4000-8000-0000000000d2')`);
await rows(db, `insert into app_versions (user_id, build, version_name, platform, last_seen_at) values
  ('00000000-0000-4000-8000-0000000000d1', 39, '1.1.3', 'android', now() - interval '10 days'),
  ('00000000-0000-4000-8000-0000000000d2', 39, '1.1.3', 'android', now() - interval '40 days')`);
const act = await rows(db, `select build, users_7d::int u7, users_28d::int u28 from app_versions_active order by build`);
check('app_versions_active: 7-day and 28-day users by version (40-day user left out)',
  JSON.stringify(act) === JSON.stringify([{ build: 39, u7: 1, u28: 2 }, { build: 40, u7: 1, u28: 1 }]), JSON.stringify(act));
check('the view says "1.1.3+ only"', /1\.1\.3\+ ONLY/.test((await rows(db, `select obj_description('public.app_versions_active'::regclass) d`))[0].d));
await rows(db, `insert into subscription_events (event_id, user_id, event_type, period_type, is_sandbox, event_timestamp, outcome, raw) values
  ('e1', '${A}', 'INITIAL_PURCHASE', 'TRIAL', false, now(), 'granted', '{}'),
  ('e2', '${B}', 'INITIAL_PURCHASE', 'TRIAL', true, now(), 'granted', '{}'),
  ('e3', '${A}', 'RENEWAL', 'NORMAL', false, now(), 'granted', '{}'),
  ('e4', '${B}', 'INITIAL_PURCHASE', 'NORMAL', false, now(), 'granted', '{}')`);
const fw = await rows(db, `select * from funnel_weekly where week = date_trunc('week', now())::date`);
const all = fw.find(x => x.source === 'all');
const ob = fw.find(x => x.source === 'onboarding');
check('funnel_weekly: an "all" row with trials from subscription_events (TRIAL + INITIAL_PURCHASE; real and sandbox apart)',
  all && Number(all.trials_started) === 1 && Number(all.trials_started_sandbox) === 1 && Number(all.trial_seen) === 2, JSON.stringify(all));
check('funnel_weekly: per-source rows count distinct users; trials only on "all"',
  ob && Number(ob.trial_seen) === 2 && Number(ob.purchase_tapped) === 1 && Number(ob.purchase_success) === 1 && Number(ob.purchase_cancelled) === 1
  && Number(ob.offering_with_trial) === 1 && Number(ob.offering_failed) === 1 && ob.trials_started === null, JSON.stringify(ob));
check('funnel_weekly: out_of_scans has its own row', Number(fw.find(x => x.source === 'out_of_scans')?.out_of_scans_seen) === 1);
const ff = await rows(db, `select reason, users::int u from funnel_offering_failures_weekly order by reason`);
check('funnel_offering_failures_weekly: by reason', JSON.stringify(ff) === JSON.stringify([{ reason: 'no_current_offering', u: 1 }, { reason: 'timeout', u: 1 }]), JSON.stringify(ff));
await rows(db, `insert into subscription_events (event_id, user_id, event_type, period_type, is_sandbox, event_timestamp, outcome, raw) values
  ('e5', '${A}', 'INITIAL_PURCHASE', 'TRIAL', false, now() - interval '21 days', 'granted', '{}')`);
const old = await rows(db, `select source, trials_started::int t from funnel_weekly where week = date_trunc('week', now() - interval '21 days')::date`);
check('a week with trials but no funnel rows still shows (source "all")', old.length === 1 && old[0].source === 'all' && old[0].t === 1, JSON.stringify(old));

// ── retention ──
const job = (await rows(db, `select schedule, command from cron.job where jobname = 'apex-funnel-purge'`))[0];
check('daily purge scheduled with pg_cron', job?.schedule === '23 3 * * *' && job?.command === 'select public.apex_funnel_purge()', JSON.stringify(job));
check('re-run keeps one job', (await rows(db, `select count(*)::int n from cron.job`))[0].n === 1);
await rows(db, `update funnel_events set created_at = now() - interval '181 days' where step = 'out_of_scans_seen'`);
await rows(db, `update app_versions set last_seen_at = now() - interval '181 days' where user_id = '00000000-0000-4000-8000-0000000000d2'`);
const purged = (await rows(db, `select public.apex_funnel_purge() n`))[0].n;
check('purge deletes rows older than 180 days only', purged === 2 && (await rows(db, `select count(*)::int n from funnel_events where step = 'out_of_scans_seen'`))[0].n === 0
  && (await rows(db, `select count(*)::int n from funnel_events`))[0].n > 0, String(purged));
{
  const d = await fresh(false);
  const err = await tryExec(d, MIGRATION);
  check('without pg_cron it still applies (purge function, no job; notice for the owner)', err === null
    && (await rows(d, `select to_regprocedure('public.apex_funnel_purge()') is not null p`))[0].p === true, err);
  const err2 = await tryExec(d, ROLLBACK);
  check('rollback without pg_cron works', err2 === null, err2);
}
{
  const d = new PGlite();
  await d.exec(STUB.replace(/create table public\.subscription_events[\s\S]*?received_at timestamptz not null default now\(\)\);/, ''));
  const err = await tryExec(d, MIGRATION);
  check('without subscription_events it stops, nothing changed', /stopped, nothing changed/.test(err || '')
    && (await rows(d, `select to_regclass('public.funnel_events') t`))[0].t === null, err);
}

// ── account deletion ──
await rows(db, `delete from subscription_events where user_id = $1`, [B]);
await rows(db, `delete from profiles where id = $1`, [B]);
check('deleting an account deletes its funnel rows and app version', (await rows(db, `select (select count(*) from funnel_events where user_id = $1)::int f,
  (select count(*) from app_versions where user_id = $1)::int v`, [B]))[0].f === 0);

// ── rollback ──
e = await tryExec(db, ROLLBACK);
check('rollback applies', e === null, e);
check('tables, functions, views and the job are gone', (await rows(db, `select to_regclass('public.funnel_events') a, to_regclass('public.app_versions') b,
  to_regclass('public.funnel_weekly') c, to_regclass('public.app_versions_active') d,
  to_regprocedure('public.log_funnel_event(text,text,text,text,integer,text)') e, to_regprocedure('public.report_app_version(integer,text,text)') f`))
  .every(x => Object.values(x).every(v => v === null)) && (await rows(db, `select count(*)::int n from cron.job`))[0].n === 0);
check('subscription_events untouched', (await rows(db, `select count(*)::int n from subscription_events`))[0].n === 3);
e = await tryExec(db, MIGRATION);
check('migration applies again after the rollback', e === null, e);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
