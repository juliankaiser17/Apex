// Offline SQL test for 2026-12-11_scan_caps_single_source.sql (protected window 8, scan RPC part): the scan caps
// live only in apex_settings; consume_scan_quota (enforced limit), get_my_scan_quota (the app's count) and
// get_app_config (the app's copy) all read the same three keys; no 5 / 20 / 300 in any function body; the /api/analyze
// env cap stays the ceiling and is the fallback (with a warning) for a missing key.
// PGlite (WebAssembly Postgres, dev only), no network. Imports the app's TS, so run it with tsx:
//   npx tsx scripts/ui-migration/test-scan-caps-sql.mjs
import { baseDb, bodyMd5, readMigration } from './scan-caps-base.mjs';
import { parseConfig, resolveConfig } from '../../src/features/update/appConfig.ts';
import { parseQuota, quotaView, scanCopy, outOfScansCopy } from '../../src/features/scans/scanQuota.ts';
import { visiblePerks } from '../../src/features/pro/proPerks.ts';

const UP = readMigration('2026-12-11_scan_caps_single_source.sql');
const DOWN = readMigration('2026-12-11_scan_caps_single_source_rollback.sql');
const APP_CONFIG = readMigration('2026-12-10_app_config.sql');

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const err = async fn => { try { await fn(); return null; } catch (e) { return e.message || String(e); } };
// a refused migration leaves its transaction open (as the SQL editor does): end it before the next statement
const tryApply = async sql => { const m = await err(() => db.exec(sql)); if (m) await db.exec('rollback'); return m; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) }; };
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const FREE1 = id(1), FREE2 = id(2), FREE3 = id(3), PRO1 = id(4), PRO2 = id(5);
const ENV = [10, 30, 500, 3, 100, 100]; // /api/analyze defaults: free, pro, global, guest IP, guest pool, IP

const db = await baseDb();
check('base builds (cost_guards → apex_pro → RC fix → entitlement_status → scan_tiers → app_config)', true);
await db.exec(`insert into profiles (id, username) values ('${FREE1}','f1'),('${FREE2}','f2'),('${FREE3}','f3'),('${PRO1}','p1'),('${PRO2}','p2');
  insert into apex_entitlements (user_id, is_pro, pro_expires_at, status) values
    ('${PRO1}', true, now() + interval '5 days', 'active'), ('${PRO2}', true, now() + interval '5 days', 'in_trial');`);

const setting = (k, v) => db.exec(v === null ? `delete from apex_settings where key = '${k}'`
  : `insert into apex_settings (key, value) values ('${k}', '${v}') on conflict (key) do update set value = excluded.value, updated_at = now()`);
const quota = async (u, env = ENV) => {
  const notices = [];
  await db.exec('set role service_role');
  try {
    const r = await db.query('select consume_scan_quota($1, null, $2, $3, $4, $5, $6, $7) q', [u, ...env], { onNotice: n => notices.push(n.message) });
    return { ...r.rows[0].q, notices };
  } finally { await db.exec('reset role'); }
};
const myQuota = async u => {
  const notices = [];
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: u, role: 'authenticated' })]);
  try {
    const r = await db.query('select get_my_scan_quota() q', [], { onNotice: n => notices.push(n.message) });
    return { ...r.rows[0].q, notices };
  } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claims', '', false)`); }
};
const config = async () => {
  await db.exec('set role anon');
  try { return (await db.query('select get_app_config() c')).rows[0].c; } finally { await db.exec('reset role'); }
};
const resetUsage = () => db.exec('delete from apex_scan_usage');
const runUntilRefused = async (u, max = 40, env = ENV) => {
  for (let i = 1; i <= max; i++) { const q = await quota(u, env); if (!q.allowed) return { n: i, q }; }
  return { n: null };
};
const OLD = { consume: '303279128856c4e885da55b216743f82', quota: '99fda47d97918657bd96becf25809d8a', config: 'fe0d8231302931668510981f9ce583c1' };
const NEW = { consume: '6250642b73e588cca9b32432be203d23', quota: '0115686f8dfcde1648d91171cd490915', config: 'e50df3f4572357f51b999cdc65e0dcd1' };

// ---------- before ----------
check('saved md5 of the scan_tiers / app_config bodies match what this file checks (the live versions)', JSON.stringify(await bodyMd5(db)) === JSON.stringify(OLD), JSON.stringify(await bodyMd5(db)));
check('before: get_app_config has no caps', !('scan_cap_free_daily' in (await config())));

// ---------- pre-checks: nothing changes ----------
for (const [what, k, v] of [['missing', 'scan_cap_free_daily', null], ['not a number', 'scan_cap_pro_daily', 'abc'], ['negative', 'scan_cap_pro_monthly', '-1']]) {
  const keep = (await db.query(`select value from apex_settings where key = $1`, [k])).rows[0]?.value;
  await setting(k, v);
  const e = await tryApply(UP);
  check(`refuses when ${k} is ${what}, nothing changed`, !!e && e.includes(k) && JSON.stringify(await bodyMd5(db)) === JSON.stringify(OLD), e);
  await setting(k, keep);
}
await db.exec(`create or replace function public.get_app_config() returns jsonb language sql stable security definer set search_path = '' as $$ select '{}'::jsonb $$`);
let e = await tryApply(UP);
check('refuses when a live body was hand-edited (md5 differs), nothing changed', !!e && e.includes('differ') && (await bodyMd5(db)).consume === OLD.consume, e);
await db.exec(APP_CONFIG);
check('app_config restored for the rest of the test', (await bodyMd5(db)).config === OLD.config);

// ---------- apply ----------
e = await tryApply(UP);
check('applies', !e, e);
check('new bodies have the md5 this file expects (second run says "already applied")', JSON.stringify(await bodyMd5(db)) === JSON.stringify(NEW), JSON.stringify(await bodyMd5(db)));
e = await tryApply(UP);
check('second run: no error, nothing to do', !e && JSON.stringify(await bodyMd5(db)) === JSON.stringify(NEW), e);

// ---------- one source: no cap numbers in the functions ----------
const src = (await db.query(`select proname, prosrc from pg_proc where proname in ('consume_scan_quota', 'get_my_scan_quota', 'get_app_config')`)).rows;
check('no 5 / 20 / 300 in consume_scan_quota, get_my_scan_quota, get_app_config', src.length === 3 && src.every(r => !/\b(5|20|300)\b/.test(r.prosrc)),
  src.filter(r => /\b(5|20|300)\b/.test(r.prosrc)).map(r => r.proname).join());
check('all three read the same keys', src.filter(r => r.proname !== 'get_app_config').every(r => r.prosrc.includes('scan_cap_free_daily') && r.prosrc.includes('scan_cap_pro_daily') && r.prosrc.includes('scan_cap_pro_monthly'))
  && ['scan_cap_free_daily', 'scan_cap_pro_daily', 'scan_cap_pro_monthly'].every(k => src.find(r => r.proname === 'get_app_config').prosrc.includes(k)));

// ---------- signatures, grants, security ----------
const sig = (await db.query(`select pg_get_function_identity_arguments('public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)'::regprocedure) a`)).rows[0].a;
check('consume_scan_quota signature unchanged', sig === 'p_user_id uuid, p_client_ip text, p_free_cap integer, p_pro_cap integer, p_global_cap integer, p_guest_ip_cap integer, p_guest_pool_cap integer, p_ip_cap integer', sig);
const g = (await db.query(`select
  has_function_privilege('service_role', 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)', 'execute') svc_consume,
  has_function_privilege('authenticated', 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)', 'execute') auth_consume,
  has_function_privilege('anon', 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)', 'execute') anon_consume,
  has_function_privilege('authenticated', 'public.get_my_scan_quota()', 'execute') auth_quota,
  has_function_privilege('anon', 'public.get_my_scan_quota()', 'execute') anon_quota,
  has_function_privilege('anon', 'public.get_app_config()', 'execute') anon_config,
  has_function_privilege('authenticated', 'public.get_app_config()', 'execute') auth_config,
  has_function_privilege('public', 'public.get_app_config()', 'execute') public_config,
  (select bool_and(prosecdef) from pg_proc where proname in ('consume_scan_quota', 'get_my_scan_quota', 'get_app_config')) secdef`)).rows[0];
check('grants unchanged: consume = service role only; quota = authenticated; config = anon + authenticated; all SECURITY DEFINER',
  g.svc_consume && !g.auth_consume && !g.anon_consume && g.auth_quota && !g.anon_quota && g.anon_config && g.auth_config && !g.public_config && g.secdef, JSON.stringify(g));
check('apex_settings stays closed to clients', !!(await err(async () => { await db.exec('set role anon'); try { await db.query('select * from apex_settings'); } finally { await db.exec('reset role'); } })));

// ---------- the seeded caps (5 / 20 / 300), as live ----------
await setting('scan_tiers_live', 'true'); // as in production since 2026-12-10 16:12 UTC
const c0 = await config();
check('get_app_config returns the caps: 5 / 20 / 300', c0.scan_cap_free_daily === 5 && c0.scan_cap_pro_daily === 20 && c0.scan_cap_pro_monthly === 300, JSON.stringify(c0));
let run = await runUntilRefused(FREE1);
check('free: 6th scan refused (cap 5 from apex_settings)', run.n === 6 && run.q.code === 'USER_DAILY_LIMIT_EXCEEDED' && run.q.cap === 5, JSON.stringify(run));
run = await runUntilRefused(PRO1);
check('pro: 21st scan refused (cap 20)', run.n === 21 && run.q.cap === 20, JSON.stringify(run));
check('in-trial Pro gets the Pro cap', (await quota(PRO2)).cap === 20);

// ---------- change apex_settings → the enforced limit AND the copy change ----------
await resetUsage();
await setting('scan_cap_free_daily', '3');
run = await runUntilRefused(FREE2);
const c1 = await config();
const cfg1 = resolveConfig(parseConfig(c1), mem()).config;
const mq1 = parseQuota(await myQuota(FREE2));
check('free cap 3: the 4th scan is refused (enforced)', run.n === 4 && run.q.cap === 3, JSON.stringify(run));
check('free cap 3: get_app_config says 3', c1.scan_cap_free_daily === 3);
check('free cap 3: get_my_scan_quota says cap 3, 0 left', mq1?.cap === 3 && mq1.remaining === 0, JSON.stringify(mq1));
check('free cap 3: the app copy says 3 (Home Pro row, plans perk, out-of-scans)',
  scanCopy(cfg1).homeProEntry === '20 scans a day instead of 3' && visiblePerks(cfg1)[0]?.detail === 'Free: 3 a day'
  && outOfScansCopy(quotaView(mq1, cfg1), Date.now()).line.startsWith('Free: 3 a day'), JSON.stringify([scanCopy(cfg1).homeProEntry, visiblePerks(cfg1)[0]]));
await setting('scan_cap_pro_daily', '4');
await resetUsage();
run = await runUntilRefused(PRO1);
const cfg2 = resolveConfig(parseConfig(await config()), mem()).config;
check('pro cap 4: the 5th scan is refused, and the copy says 4', run.n === 5 && run.q.cap === 4 && scanCopy(cfg2).proBenefit === '4 scans a day', JSON.stringify(run));
await setting('scan_cap_pro_daily', '20');
await setting('scan_cap_pro_monthly', '6');
await db.exec(`update apex_scan_usage set used = 0 where user_id = '${PRO1}'`); // 4 counted this month already
run = await runUntilRefused(PRO1);
const mqp = parseQuota(await myQuota(PRO1));
const cfg3 = resolveConfig(parseConfig(await config()), mem()).config;
check('pro month cap 6: the 7th scan of the month is refused with USER_MONTHLY_LIMIT_EXCEEDED', run.n === 3 && run.q.code === 'USER_MONTHLY_LIMIT_EXCEEDED' && run.q.cap === 6, JSON.stringify(run));
check('pro month cap 6: the app shows the month limit ("6 scans a month")', (() => { const v = quotaView(mqp, cfg3); return v?.scope === 'month' && v.left === 0 && outOfScansCopy(v, Date.now()).line.startsWith('6 scans a month'); })(), JSON.stringify(mqp));
await setting('scan_cap_pro_monthly', '300');

// ---------- the env cap stays the ceiling ----------
await resetUsage();
await setting('scan_cap_free_daily', '5');
run = await runUntilRefused(FREE3, 40, [2, 30, 500, 3, 100, 100]);
check('env cap 2 < setting 5 → 2 (env stays the ceiling)', run.n === 3 && run.q.cap === 2, JSON.stringify(run));
check('env kill switch 0 still stops everyone', (await quota(FREE1, [0, 0, 500, 3, 100, 100])).allowed === false);

// ---------- a broken key: env cap, a warning, never a crash ----------
await resetUsage();
await setting('scan_cap_free_daily', null);
let q = await quota(FREE1);
check('free key missing → env cap (10) used, scan allowed', q.allowed && q.cap === 10, JSON.stringify(q));
check('free key missing → RAISE WARNING names the key', q.notices.some(m => m.includes('scan_cap_free_daily') && m.includes('env cap')), JSON.stringify(q.notices));
let mq = await myQuota(FREE1);
check('free key missing → get_my_scan_quota: cap / remaining null (app keeps its local count), warning', mq.cap === null && mq.remaining === null && mq.notices.some(m => m.includes('scan_cap_free_daily')), JSON.stringify(mq));
check('… and the app shows no server number then', quotaView(parseQuota(mq), resolveConfig(parseConfig(await config()), mem()).config) === null);
const cfgMissing = resolveConfig(parseConfig(await config()), mem()).config;
check('… copy falls back to SCAN_TIERS for that one number (5)', cfgMissing.scanCaps?.freeDaily === null && scanCopy(cfgMissing).homeProEntry === '20 scans a day instead of 5');
await setting('scan_cap_free_daily', 'lots');
check('free key not a number → env cap + warning', (await quota(FREE2)).cap === 10);
await setting('scan_cap_free_daily', '5');
await setting('scan_cap_pro_monthly', null);
q = await quota(PRO1);
check('pro month key missing → no monthly cap, warning', q.allowed && q.month_cap === null && q.notices.some(m => m.includes('scan_cap_pro_monthly')), JSON.stringify(q));
await setting('scan_cap_pro_monthly', '300');

// ---------- rollback, re-apply ----------
e = await tryApply(DOWN);
check('rollback applies', !e, e);
check('rollback: bodies are exactly scan_tiers / app_config again', JSON.stringify(await bodyMd5(db)) === JSON.stringify(OLD), JSON.stringify(await bodyMd5(db)));
check('rollback: apex_settings rows kept', (await db.query(`select count(*)::int n from apex_settings where key like 'scan_cap_%'`)).rows[0].n === 3);
e = await tryApply(DOWN);
check('rollback twice: no error', !e, e);
e = await tryApply(UP);
check('re-apply after rollback', !e && JSON.stringify(await bodyMd5(db)) === JSON.stringify(NEW), e);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
