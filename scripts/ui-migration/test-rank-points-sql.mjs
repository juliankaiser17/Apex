// Offline SQL test for docs/ui-migration/db/migrations/2026-12-12_rank_points_sync.sql (PGlite, dev only, no network).
// Base: production's shape before it (rank-base.mjs). Run: node scripts/ui-migration/test-rank-points-sql.mjs
import { baseDb, fnMd5, readMigration } from './rank-base.mjs';

const UP = readMigration('2026-12-12_rank_points_sync.sql');
const DOWN = readMigration('2026-12-12_rank_points_sync_rollback.sql');
const PROFILE_SETTINGS = readMigration('2026-12-06_profile_settings.sql');

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};
const section = s => console.log(`\n== ${s}`);

const id = n => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const A = id(0xa), B = id(0xb), C = id(0xc), D = id(0xd);
let nextCard = 0x1000;
const card = () => id(nextCard++);

const db = await baseDb();
const claims = uid => JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' });
async function as(uid, sql, params = []) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims(uid)]);
  try { return await db.query(sql, params); } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
async function err(fn) { try { await fn(); return null; } catch (e) { return e.message || String(e); } }
async function tryApply(sql) {
  const e = await err(() => db.exec(sql));
  if (e) await db.exec('rollback').catch(() => {});
  return e;
}
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const sync = async uid => (await as(uid, `select sync_my_rank_points() as r`)).rows[0].r;
const ledger = async uid => (await db.query(
  `select idempotency_key k, amount, reason from economy_ledger where user_id = $1 and currency_type = 'rank_points' order by created_at, idempotency_key`, [uid])).rows;

// receipt + its garage card (as record_car_scan writes them)
async function receipt(uid, make, model, rarity, at) {
  const c = card();
  await db.query(`insert into garage (id, user_id, make, model, rarity, scanned_at) values ($1, $2, $3, $4, $5, $6)`, [c, uid, make, model, rarity, at]);
  await db.query(`insert into scan_receipts (user_id, card_id, make, model, rarity, created_at) values ($1, $2, $3, $4, $5, $6)`, [uid, c, make, model, rarity, at]);
  return c;
}
// a card the app wrote directly (no receipt)
async function legacyCard(uid, at, rarity = 'mythic') {
  const c = card();
  await db.query(`insert into garage (id, user_id, make, model, rarity, scanned_at) values ($1, $2, 'Bugatti', 'Chiron', $3, $4)`, [c, uid, rarity, at]);
  return c;
}

// ---------- seed before the migration ----------
await db.exec(`insert into profiles (id, username, display_name) values
  ('${A}','alice','Alice'), ('${B}','bob','Bob'), ('${C}','carol','Carol'), ('${D}','dave','Dave')`);
const CUTOFF = '2026-12-06T09:00:00.000Z';
await receipt(C, 'Toyota', 'Supra', 'rare', CUTOFF); // the first receipt ever: the legacy cut-off
// D has 1500 RP under the placeholders (Spotter I); the new thresholds make it Hunter III
await db.exec(`set role service_role`);
await db.query(`select award_rank_points($1, 1500, 'test', 'seed:d')`, [D]);
await db.exec(`reset role`);
check('seed: D is Spotter I under the placeholders', (await one(`select rank, rank_tier from profiles where id = $1`, [D])).rank === 'Spotter');

const before = {
  consume: await fnMd5(db, 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)'),
  award: await fnMd5(db, 'public.award_rank_points(uuid,integer,text,text)'),
  quota: await fnMd5(db, 'public.get_my_scan_quota()'),
};

section('pre-checks refuse and change nothing');
await db.exec(`alter table scan_receipts rename column created_at to created_x`);
let e = await tryApply(UP);
check('scan_receipts.created_at missing → refused', /scan_receipts\.created_at is missing/.test(e || ''), e);
await db.exec(`alter table scan_receipts rename column created_x to created_at`);
check('… nothing created', (await one(`select to_regprocedure('public.sync_my_rank_points()') is null as gone`)).gone);

await db.exec(`update rank_seasons set is_current = false`);
e = await tryApply(UP);
check('no current season → refused', /exactly one current season/.test(e || ''), e);
await db.exec(`update rank_seasons set is_current = true where name = 'Season 1'`);

const GPP = PROFILE_SETTINGS.slice(PROFILE_SETTINGS.indexOf('create or replace function public.get_public_profile'), PROFILE_SETTINGS.lastIndexOf('commit;'));
await db.exec(`create or replace function public.get_public_profile(p_user uuid) returns jsonb language sql stable as $$ select null::jsonb $$`);
e = await tryApply(UP);
check('get_public_profile not the expected version → refused', /not the expected version/.test(e || ''), e);
await db.exec(GPP);
check('… get_public_profile restored to the 2026-12-06 body', (await fnMd5(db, 'public.get_public_profile(uuid)')) === 'cba71fc5df8b0c30f23dbb05cd031ab6');

section('apply');
e = await tryApply(UP);
check('migration applies', !e, e);
e = await tryApply(UP);
check('applies again (idempotent)', !e, e);
check('protected scan functions unchanged (consume_scan_quota, get_my_scan_quota) and award_rank_points unchanged',
  (await fnMd5(db, 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)')) === before.consume
  && (await fnMd5(db, 'public.get_my_scan_quota()')) === before.quota
  && (await fnMd5(db, 'public.award_rank_points(uuid,integer,text,text)')) === before.award);
check('the file never (re)creates record_car_scan, consume_scan_quota or award_rank_points',
  !/create\s+(or\s+replace\s+)?function\s+public\.(record_car_scan|consume_scan_quota|award_rank_points)/i.test(UP));
check('the file does not write garage or scan_receipts',
  !/(insert\s+into|update|delete\s+from)\s+public\.(garage|scan_receipts)\b/i.test(UP));

const rules = Object.fromEntries((await db.query(`select key, value from rank_point_rules`)).rows.map(r => [r.key, r.value]));
check('rules: spots 10 / 15 / 25 / 50 / 120 / 300, first model 20, 3 a day, legacy 10 up to 50',
  rules.spot_common === 10 && rules.spot_uncommon === 15 && rules.spot_rare === 25 && rules.spot_epic === 50
  && rules.spot_legendary === 120 && rules.spot_mythic === 300 && rules.first_model === 20
  && rules.same_model_per_day === 3 && rules.legacy_card === 10 && rules.legacy_card_cap === 50, rules);
const th = (await db.query(`select rank || ' ' || tier as k, min_points m from rank_definitions order by sort_order`)).rows.map(r => `${r.k}=${r.m}`).join(',');
check('thresholds replaced', th === 'Rookie 3=0,Rookie 2=100,Rookie 1=250,Spotter 3=450,Spotter 2=700,Spotter 1=1000,Hunter 3=1400,Hunter 2=1900,Hunter 1=2500,Tracker 3=3200,Tracker 2=4000,Tracker 1=5000,Ace 3=6200,Ace 2=7600,Ace 1=9200,Elite 3=11000,Elite 2=13000,Elite 1=15500,Legend 3=18500,Legend 2=22000,Legend 1=26000,Apex 1=30000', th);
check('cached rank recomputed: D (1500 RP) is now Hunter III', JSON.stringify(await one(`select rank, rank_tier from profiles where id = $1`, [D])) === '{"rank":"Hunter","rank_tier":3}');
check('legacy cut-off = the first receipt', new Date((await one(`select value from apex_settings where key = 'rank_legacy_before'`)).value).toISOString() === CUTOFF);

section('grants');
check('anon cannot run the sync', !!(await err(() => as(null, `select sync_my_rank_points()`))));
check('authenticated without a user id is refused', /sign in first/.test((await err(async () => {
  await db.exec(`set role authenticated`);
  try { await db.query(`select sync_my_rank_points()`); } finally { await db.exec('reset role'); }
})) || ''));
check('a signed-in user still cannot call award_rank_points', !!(await err(() => as(A, `select award_rank_points('${A}', 999, 'x', 'cheat')`))));
check('everyone can read the rules; nobody can write them',
  (await as(null, `select count(*)::int n from rank_point_rules`)).rows[0].n === 10
  && !!(await err(() => as(A, `update rank_point_rules set value = 9999 where key = 'spot_common'`))));
check('the sync takes no arguments (cannot target another user)', (await one(`select pronargs from pg_proc where proname = 'sync_my_rank_points'`)).pronargs === 0);

section('A: spots, first-of-model, the same-day rule, legacy cards');
const day1 = h => `2026-12-11T${String(h).padStart(2, '0')}:00:00.000Z`;
const p1 = await receipt(A, 'Porsche', '911', 'rare', day1(10));
const p2 = await receipt(A, 'Porsche', '911', 'rare', day1(11));
const p3 = await receipt(A, 'Porsche', '911', 'rare', day1(12));
const p4 = await receipt(A, 'Porsche', '911', 'rare', day1(13)); // the 4th the same day: 0
const f1 = await receipt(A, 'Ferrari', 'F40', 'mythic', day1(14));
const p5 = await receipt(A, 'porsche', ' 911 ', 'common', '2026-12-12T00:30:00.000Z'); // next UTC day, same slug
const k1 = await receipt(A, 'Kia', 'Rio', 'weird-tier', '2026-12-12T01:00:00.000Z'); // unknown rarity → common
const legacy = [];
for (let i = 0; i < 52; i++) legacy.push(await legacyCard(A, new Date(Date.parse('2026-11-01T00:00:00Z') + i * 60000).toISOString()));
const lateFallback = await legacyCard(A, '2026-12-10T00:00:00.000Z'); // no receipt, but after the cut-off

const r1 = await sync(A);
const exp = 3 * 25 + 20 + 300 + 20 + 10 + 10 + 20 + 50 * 10; // 955
check(`first sync: ${exp} RP (3 × rare 25, 4th 0, F40 mythic 300, 3 first-of-model 20, next-day 911 10, Rio as common 10, 50 legacy × 10)`,
  r1.rank_points === exp, r1.rank_points);
check('… rank Spotter II (700–999), rank_changed true', r1.rank === 'Spotter' && r1.rank_tier === 2 && r1.rank_changed === true, r1);
check('… season returned', r1.season?.name === 'Season 1' && !!r1.season.ends_at, r1.season);
const keys = (await ledger(A)).map(l => l.k);
check('… keys: spot:<card> for p1–p3, not p4', [p1, p2, p3].every(c => keys.includes(`spot:${c}`)) && !keys.includes(`spot:${p4}`));
check('… first_model once per slug (porsche-911, ferrari-f40, kia-rio)',
  ['first_model:porsche-911', 'first_model:ferrari-f40', 'first_model:kia-rio'].every(k => keys.filter(x => x === k).length === 1) && keys.filter(k => k.startsWith('first_model:')).length === 3, keys.filter(k => k.startsWith('first_model:')));
check('… the next UTC day scores again (p5), the mixed-case / spaced make + model counts as the same model', keys.includes(`spot:${p5}`) && keys.includes(`spot:${f1}`) && keys.includes(`spot:${k1}`));
const legacyRows = (await ledger(A)).filter(l => l.k.startsWith('legacy:'));
check('… legacy: 50 cards (cap), 10 RP each whatever their stored rarity, oldest first',
  legacyRows.length === 50 && legacyRows.every(l => l.amount === 10 && l.reason === 'legacy_card') && legacyRows.every(l => legacy.slice(0, 50).some(c => l.k === `legacy:${c}`)));
check('… a card written after the cut-off without a receipt never counts', !keys.includes(`legacy:${lateFallback}`));
check('… a card with a receipt is never legacy', ![p1, p2, p3, p4, f1, p5, k1].some(c => keys.includes(`legacy:${c}`)));
check('… awarded list matches the ledger (6 spots, 3 first-of-model, 50 legacy)',
  r1.awarded.length === 59 && r1.awarded.filter(a => a.reason === 'spot').length === 6 && r1.awarded.filter(a => a.reason === 'first_model').length === 3);
check('… cached profiles.rank_points = the ledger sum', (await one(`select rank_points from profiles where id = $1`, [A])).rank_points === (await one(`select sum(amount)::int s from economy_ledger where user_id = $1 and currency_type = 'rank_points'`, [A])).s);

const r2 = await sync(A);
check('second sync: nothing new, same points, rank_changed false', r2.awarded.length === 0 && r2.rank_points === exp && r2.rank_changed === false, r2);
check('… no new ledger rows', (await ledger(A)).length === keys.length);

// deleting legacy cards never lets more in; deleting a card keeps its points
await db.query(`delete from garage where id = any($1::uuid[])`, [legacy.slice(0, 5)]);
const r3 = await sync(A);
check('legacy cap is counted on the ledger: deleting 5 legacy cards does not let the 51st and 52nd in', r3.awarded.length === 0 && r3.rank_points === exp, r3.awarded);
await db.query(`delete from garage where id = $1`, [f1]);
const f2 = await receipt(A, 'Ferrari', 'F40', 'mythic', '2026-12-13T09:00:00.000Z');
const r4 = await sync(A);
check('re-spotting a model after deleting its card: spot points, no second first-of-model bonus',
  r4.awarded.length === 1 && r4.awarded[0].card_id === f2 && r4.awarded[0].points === 300 && r4.rank_points === exp + 300, r4.awarded);

section('other users');
await receipt(B, 'BMW', 'M3', 'epic', '2026-12-11T08:00:00.000Z');
check('B has no rank points before its own sync (A\'s sync never touches B)', (await ledger(B)).length === 0);
const rb = await sync(B);
check('B\'s sync: epic 50 + first model 20 = 70, Rookie III', rb.rank_points === 70 && rb.rank === 'Rookie' && rb.rank_tier === 3, rb);
check('A unchanged by B\'s sync', (await one(`select rank_points from profiles where id = $1`, [A])).rank_points === exp + 300);
const pub = (await as(B, `select get_public_profile($1) p`, [A])).rows[0].p;
check('get_public_profile shows rank_points, rank and tier', pub.rank_points === exp + 300 && pub.rank === 'Spotter' && pub.rank_tier === 1, pub);
const r5 = await sync(C);
check('C (first receipt ever, rare Supra): 25 + 20', r5.rank_points === 45, r5);

section('rollback and re-apply');
e = await tryApply(DOWN);
check('rollback applies', !e, e);
const gone = await one(`select to_regprocedure('public.sync_my_rank_points()') is null a, to_regprocedure('public.apex_rank_model_slug(text,text)') is null b,
  to_regclass('public.rank_point_rules') is null c, not exists (select 1 from apex_settings where key = 'rank_legacy_before') d`);
check('… sync, slug helper and rules gone; cut-off removed', gone.a && gone.b && gone.c && gone.d, gone);
check('… get_public_profile back to the 2026-12-06 body', (await fnMd5(db, 'public.get_public_profile(uuid)')) === 'cba71fc5df8b0c30f23dbb05cd031ab6');
check('… placeholder thresholds back; D is Spotter I again', (await one(`select min_points from rank_definitions where rank = 'Apex'`)).min_points === 21000
  && (await one(`select rank from profiles where id = $1`, [D])).rank === 'Spotter');
check('… awarded points kept (ledger untouched)', (await one(`select rank_points from profiles where id = $1`, [A])).rank_points === exp + 300);
e = await tryApply(UP);
check('re-apply after rollback', !e, e);
const r6 = await sync(A);
check('… sync after re-apply awards nothing twice', r6.awarded.length === 0 && r6.rank_points === exp + 300, r6.awarded);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
