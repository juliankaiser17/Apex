/**
 * Window 9 (D57): offline test of the CarNET-first path (src/api/carnet/*). No network (no-network preload), no key:
 * CarNET and the database are stubs. Mapping cases use CarNET's own answer strings from the cached 2026-12-06 run.
 * Run: node node_modules/tsx/dist/cli.mjs --import ./scripts/ui-migration/no-network.mjs scripts/ui-migration/test-carnet.ts
 */
for (const k of Object.keys(process.env)) if (/^(GEMINI_|CLOUDFLARE_|SUPABASE_|VITE_SUPABASE|GOOGLE_|VERCEL_|CARNET_)/i.test(k)) delete process.env[k];

import { carnetConfig, appBuildFrom } from '../../src/api/carnet/carnetConfig';
import { mapCarnet, firstYear } from '../../src/api/carnet/carnetMapping';
import { CARNET_MAP } from '../../src/api/carnet/carnetMappingTable';
import { tryCarnet, carnetScanResult, mergeMultiVariant, withSource, CARNET_CREDIT, mergeOutside, yearsLabel, type CarnetOutside } from '../../src/api/carnet/carnetPath';
import { canonicalVehicleRegistry } from '../../src/ai-engine/canonical/canonicalVehicleRegistry';
import { formatScanResponse } from '../../src/api/analyze';

let failed = 0, passed = 0;
const check = (ok: boolean, name: string, detail = '') => {
  if (ok) { passed++; console.log(`  PASS ${name}`); } else { failed++; console.log(`  FAIL ${name} ${detail}`); }
};

const KEY = 'test-carnet-key-0123456789abcdef';
const logged: string[] = [];
for (const fn of ['log', 'warn', 'error', 'info'] as const) {
  const orig = console[fn].bind(console);
  (console as any)[fn] = (...a: any[]) => { logged.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); orig(...a); };
}

// ── config ──
console.log('config');
const def = carnetConfig({});
check(!def.enabled && def.minAppBuild === 33 && def.minProbability === 0.85 && def.dailyLimit === 100 && def.resetUtcHour === 0
  && def.maxWaitMs === 1500 && def.timeoutMs === 2500 && def.spacingMs === 1100, 'defaults: off, 33, 0.85, 100/day, UTC 0, 1.5 s wait, 2.5 s timeout');
check(carnetConfig({ CARNET_ENABLED: 'TRUE ' }).enabled && !carnetConfig({ CARNET_ENABLED: '1' }).enabled, 'only "true" turns it on');
check(!def.outsideEnabled && def.outsideMinAppBuild === 39 && carnetConfig({ CARNET_OUTSIDE_ENABLED: 'true' }).outsideEnabled
  && carnetConfig({ CARNET_OUTSIDE_MIN_APP_BUILD: '40' }).outsideMinAppBuild === 40,
  'window 10 (D59): outside cards off by default; gate build 39 (1.1.3), not 38 (1.1.2 ships without them)');
check(def.outsideMinProbability === 0.85 && carnetConfig({ CARNET_OUTSIDE_MIN_PROBABILITY: '0.5' }).outsideMinProbability === 0.85
  && carnetConfig({ CARNET_OUTSIDE_MIN_PROBABILITY: '0.9' }).outsideMinProbability === 0.9,
  'window 10 (R6): outside answers need probability 0.85; it can be raised, never lowered');
check(carnetConfig({ CARNET_RESET_UTC_HOUR: '30', CARNET_MIN_PROBABILITY: '0.2', CARNET_SPACING_MS: '10' }).resetUtcHour === 23
  && carnetConfig({ CARNET_MIN_PROBABILITY: '0.2' }).minProbability === 0.5 && carnetConfig({ CARNET_SPACING_MS: '10' }).spacingMs === 1000,
  'out-of-range values are clamped (hour 0-23, probability >= 0.5, spacing >= 1 s)');
check(appBuildFrom('33') === 33 && appBuildFrom(' 34 ') === 34 && appBuildFrom('33abc') === null && appBuildFrom(undefined) === null
  && appBuildFrom(['35']) === 35, 'X-Apex-App-Build parsing');

// ── mapping table ──
console.log('mapping table');
const missingIds = CARNET_MAP.flatMap(r => r.ids).filter(id => !canonicalVehicleRegistry.getById(id));
check(missingIds.length === 0, 'every id in the table exists in the registry', missingIds.join(', '));
const overlaps: string[] = [];
CARNET_MAP.forEach((a, i) => CARNET_MAP.slice(i + 1).forEach(b => {
  if (a.make === b.make && a.models.some(m => b.models.includes(m)) && a.from <= b.to && b.from <= a.to) overlaps.push(`${a.make} ${a.models[0]}`);
}));
check(overlaps.length === 0, 'no two rows can match the same answer', overlaps.join(', '));
check(CARNET_MAP.every(r => r.from >= 1995 && r.from <= r.to), 'every row is 1995 or later');

console.log('mapping');
const m = (make: string, model: string, gen: string, years: string) => mapCarnet({ make_name: make, model_name: model, generation_name: gen, years, probability: 0.9 });
const ids = (r: any) => ('ids' in r ? r.ids.join(',') : `miss:${r.miss}`);
check(ids(m('McLaren', '570S', '2015 - Now', '2015-')) === 'mclaren-570s', 'McLaren 570S → one variant');
check(ids(m('McLaren', '600LT', '2018 - Now', '2018-')) === 'mclaren-600lt', 'McLaren 600LT is its own model');
check(ids(m('Ferrari', '458', '2009 - 2015', '2009-2015')).split(',').length === 3, 'Ferrari 458 → Italia / Spider / Speciale');
check(ids(m('Audi', 'A8', 'IV (D5) facelift', '2021-')) === 'audi-a8' && ids(m('Audi', 'A8', 'IV (D5)', '2017-')) === 'audi-a8', 'facelift and pre-facelift map alike');
check(ids(m('Mercedes-Benz', 'S-klasse', 'VII (W223)', '2020-')) === 'mercedes-s-class-w223,mercedes-benz-s-class', 'German "S-klasse" W223');
check(ids(m('Mercedes-Benz', 'Maybach S-klasse', 'II (Z223)', '2021-')).startsWith('mercedes-maybach-s-class'), 'Maybach is not the plain S-Class');
check(ids(m('Mercedes-Benz', 'S-klasse', 'III (W140)', '1991-1998')) === 'miss:pre_1995', 'W140 (1991) → pre-1995');
check(ids(m('Porsche', '911', 'II (911, 930)', '1973-1989')) === 'miss:pre_1995', 'Porsche 930 → pre-1995');
check(ids(m('Porsche', '911', 'VI (997)', '2004-2009')) === 'porsche-911-carrera-997', 'Porsche 997');
check(ids(m('Porsche', '911', 'VII (991)', '2011-2019')) === 'miss:unmapped', 'Porsche 991 not mapped (registry has only the GT2 RS)');
check(ids(m('Porsche', '911', 'VIII (992)', '2018-')).split(',').length === 9, 'Porsche 992 → all 992 variants');
check(ids(m('Volkswagen', 'Golf R', 'VIII', '2020-')) === 'miss:unmapped', 'Golf R not mapped to the plain Golf');
check(ids(m('Volkswagen', 'Golf', 'VIII', '2019-')) === 'volkswagen-golf', 'Golf VIII');
check(ids(m('Toyota', 'Supra', 'IV (A80)', '1993-1996')) === 'miss:pre_1995' && ids(m('Toyota', 'Supra', 'IV (A80) facelift', '1996-2002')) === 'toyota-supra', 'Supra A80 1993 vs facelift 1996');
check(ids(m('Other', 'Other', 'Other', '-')) === 'miss:other' && ids(m('Audi', 'Other', 'Other', '-')) === 'miss:other', '"Other" never maps');
check(ids(m('Mitsubishi', 'Lancer Evolution', 'Other', '-')) === 'miss:no_years', 'no years → no answer');
check(ids(m('Lamborghini', 'Huracán', '2014 - Now', '2014-')).includes('lamborghini-huracan-evo'), 'accents ignored (Huracán)');
check(ids(m('KIA', 'Forte', 'III facelift', '2021-')) === 'kia-forte' && ids(m('MAZDA', 'CX-5', 'II', '2017-2021')) === 'mazda-cx-5', 'upper-case makes, "CX-5"');
check(ids(m('Mitsubishi', 'Outlander', 'III facelift 3', '2018-')) === 'miss:unmapped', 'cars not in the registry fall back');
check(firstYear('2016 - Now') === 2016 && firstYear('-') === null, 'first year parsing');

// ── tryCarnet with stubs ──
console.log('tryCarnet');
const SHA = 'ab'.repeat(32);
const BYTES = new Uint8Array([1, 2, 3]);
const on = carnetConfig({ CARNET_ENABLED: 'true', CARNET_API_KEY: KEY });
function fakeDb(slot: any = { ok: true, wait_ms: 0 }, fail = false) {
  const calls: { fn: string; args: any }[] = [];
  return {
    calls,
    rpc: async (fn: string, args: any) => {
      calls.push({ fn, args });
      if (fail) return { data: null, error: { message: 'function carnet_take_slot does not exist' } };
      return fn === 'carnet_take_slot' ? { data: slot, error: null } : { data: null, error: null };
    },
  };
}
const carnetBody = (make: string, model: string, gen: string, years: string, probability: number) => ({
  detections: [{ status: { selected: true }, mmg: [{ make_name: make, model_name: model, generation_name: gen, years, probability }],
    color: [{ name: 'Red', probability: 0.9 }], angle: [{ name: 'Front Left', probability: 0.8 }] }],
});
function fakeFetch(status: number, body: any, seen?: any[]) {
  return (async (url: any, init: any) => {
    seen?.push({ url, init });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
}
const never = (async (_u: any, init: any) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as typeof fetch;

{
  const db = fakeDb(); const seen: any[] = [];
  const r = await tryCarnet({ cfg: carnetConfig({ CARNET_API_KEY: KEY }), appBuild: 40, bytes: BYTES, imageSha256: SHA, db, fetchImpl: fakeFetch(200, {}, seen) });
  check(r.path === 'off' && db.calls.length === 0 && seen.length === 0, 'flag off: no CarNET call, no database call');
}
for (const [build, label] of [[null, 'no header (web, old builds)'], [32, 'build 32']] as const) {
  const db = fakeDb(); const seen: any[] = [];
  const r = await tryCarnet({ cfg: on, appBuild: build, bytes: BYTES, imageSha256: SHA, db, fetchImpl: fakeFetch(200, {}, seen) });
  check(r.path === 'gated' && seen.length === 0 && !db.calls.some(c => c.fn === 'carnet_take_slot'), `gated: ${label}`);
}
{
  const r = await tryCarnet({ cfg: carnetConfig({ CARNET_ENABLED: 'true' }), appBuild: 33, bytes: BYTES, imageSha256: SHA, db: fakeDb() });
  check(r.path === 'error' && r.reason === 'no_key', 'no key: error, falls back');
}
for (const [slot, path] of [[{ ok: false, reason: 'quota_exhausted' }, 'quota_exhausted'], [{ ok: false, reason: 'busy', wait_ms: 4000 }, 'busy']] as const) {
  const seen: any[] = [];
  const r = await tryCarnet({ cfg: on, appBuild: 33, bytes: BYTES, imageSha256: SHA, db: fakeDb(slot), fetchImpl: fakeFetch(200, {}, seen) });
  check(r.path === path && seen.length === 0, `budget says ${path}: no CarNET call`);
}
{
  const seen: any[] = [];
  const r = await tryCarnet({ cfg: on, appBuild: 33, bytes: BYTES, imageSha256: SHA, db: fakeDb(null, true), fetchImpl: fakeFetch(200, {}, seen) });
  check(r.path === 'error' && r.reason === 'budget_unavailable' && seen.length === 0, 'budget table missing: CarNET is never called uncounted');
  const r2 = await tryCarnet({ cfg: on, appBuild: 33, bytes: BYTES, imageSha256: SHA, db: null, fetchImpl: fakeFetch(200, {}, seen) });
  check(r2.path === 'error' && seen.length === 0, 'no database client: no CarNET call');
}
{
  const db = fakeDb({ ok: true, wait_ms: 700 }); const seen: any[] = []; const slept: number[] = [];
  const r = await tryCarnet({ cfg: on, appBuild: 33, bytes: BYTES, imageSha256: SHA, db, sleep: async ms => { slept.push(ms); },
    fetchImpl: fakeFetch(200, carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.97), seen) });
  check(slept[0] === 700, 'waits for its 1-per-second slot');
  check(r.path === 'carnet' && r.reason === 'single_variant' && r.answer?.ids[0] === 'mclaren-570s' && r.prob === 0.97, 'confident + mapped → carnet');
  check(seen[0]?.init?.headers?.['api-key'] === KEY && seen[0]?.init?.body === BYTES && String(seen[0]?.url).includes('/v2/mmg/detect'),
    'sends the photo bytes with the key in the api-key header');
  const rec = db.calls.find(c => c.fn === 'carnet_record_answer');
  check(rec?.args?.p_image_sha256 === SHA && rec?.args?.p_canonical_id === 'mclaren-570s' && rec?.args?.p_probability === 0.97
    && !('p_user_id' in (rec?.args || {})), 'answer kept for the "Wrong car?" review (hash, CarNET answer, probability; no user)');
  check(db.calls.some(c => c.fn === 'carnet_count_path' && c.args.p_path === 'carnet'), 'path counted');
}
const cases: [string, typeof fetch, string, string][] = [
  ['CarNET 429', fakeFetch(429, { error: 'limit' }), 'quota_exhausted', 'http_429'],
  ['CarNET 500', fakeFetch(500, 'oops'), 'error', 'http_5xx'],
  ['CarNET 401', fakeFetch(401, 'bad key'), 'error', 'http_4xx'],
  ['bad JSON', fakeFetch(200, 'not json'), 'error', 'bad_response'],
  ['no detections array', fakeFetch(200, { foo: 1 }), 'error', 'bad_response'],
  ['no selected car', fakeFetch(200, { detections: [{ status: { selected: false } }] }), 'fallback', 'no_car'],
  ['low probability', fakeFetch(200, carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.6)), 'fallback', 'low_probability'],
  ['"Other"', fakeFetch(200, carnetBody('Other', 'Other', 'Other', '-', 0.95)), 'fallback', 'other'],
  ['pre-1995', fakeFetch(200, carnetBody('Porsche', '911', 'II (911, 930)', '1973-1989', 0.95)), 'fallback', 'pre_1995'],
  ['unmapped', fakeFetch(200, carnetBody('Mitsubishi', 'Outlander', 'III', '2018-', 0.95)), 'fallback', 'unmapped'],
  ['network error', (async () => { throw new TypeError('fetch failed'); }) as typeof fetch, 'error', 'network'],
];
for (const [label, f, path, reason] of cases) {
  const r = await tryCarnet({ cfg: on, appBuild: 33, bytes: BYTES, imageSha256: SHA, db: fakeDb(), fetchImpl: f });
  check(r.path === path && r.reason === reason && !r.answer, `${label} → ${path} (${reason})`, JSON.stringify(r));
}
{
  const t0 = Date.now();
  const r = await tryCarnet({ cfg: carnetConfig({ CARNET_ENABLED: 'true', CARNET_API_KEY: KEY, CARNET_TIMEOUT_MS: '500' }), appBuild: 33,
    bytes: BYTES, imageSha256: SHA, db: fakeDb(), fetchImpl: never });
  check(r.path === 'timeout' && Date.now() - t0 < 1500, 'CarNET hangs → timeout after CARNET_TIMEOUT_MS');
}
{
  const r = await tryCarnet({ cfg: on, appBuild: 33, bytes: BYTES, imageSha256: SHA, db: { rpc: () => { throw new Error('boom'); } },
    fetchImpl: fakeFetch(200, {}) });
  check(r.path === 'error', 'a throwing database client never throws out of tryCarnet');
}

// ── response through formatScanResponse ──
console.log('response');
{
  const ans: any = { ids: ['mclaren-570s'], detection: { mmg: null, color: 'Orange', angle: null }, probability: 0.97 };
  const p = withSource(formatScanResponse(carnetScanResult('mclaren-570s', ans, SHA, false)), 'carnet');
  const rec: any = canonicalVehicleRegistry.getById('mclaren-570s');
  check(p.status === 'identified' && p.canonical_vehicle_id === 'mclaren-570s' && p.collectible_eligible === true && p.in_catalogue === true,
    'single variant: identified, collectible, registry id');
  check(p.make === 'McLaren' && p.model === '570S' && p.rarity === rec.baselineRarity && p.horsepower === rec.horsepower && p.color === 'Orange',
    'specs and rarity come from the registry');
  check(p.recognition_source === 'carnet' && p.credit?.text === 'Powered by CarNET' && p.credit?.url === 'https://carnet.ai', 'credit on CarNET answers');
  check(!JSON.stringify(p).includes(KEY), 'no key in the response');

  const multi: any = { ids: ['ferrari-458-italia', 'ferrari-458-spider', 'ferrari-458-speciale'], detection: { mmg: null, color: null, angle: null }, probability: 0.93 };
  const pipelineAgrees = formatScanResponse(carnetScanResult('ferrari-458-spider', multi, SHA, false));
  const a = mergeMultiVariant(pipelineAgrees, multi, SHA, formatScanResponse);
  check(a.agreed && a.payload.canonical_vehicle_id === 'ferrari-458-spider' && a.payload.recognition_source === 'carnet', 'several variants, pipeline picks one of them → that variant');
  const pipelineOther = formatScanResponse(carnetScanResult('mclaren-570s', ans, SHA, false));
  const d = mergeMultiVariant(pipelineOther, multi, SHA, formatScanResponse);
  check(!d.agreed && d.payload.canonical_vehicle_id === 'ferrari-458-italia' && d.payload.trim === null && d.payload.status === 'identified_model'
    && d.payload.specificity_level === 'model_family' && d.payload.collectible_eligible === true, 'pipeline disagrees → generation only, variant uncertain (no trim)');
  const u = mergeMultiVariant({ status: 'uncertain', canonical_vehicle_id: null }, multi, SHA, formatScanResponse);
  check(!u.agreed && u.payload.canonical_vehicle_id === 'ferrari-458-italia' && u.payload.trim === null, 'pipeline unsure → generation only');
  check(withSource({ a: 1 }, 'pipeline').credit === undefined, 'no credit on pipeline answers');
  check(CARNET_CREDIT.text === 'Powered by CarNET', 'credit text');
}

// ── window 10 (D59 / D64): cars outside the catalogue ──
console.log('outside (window 10)');
{
  const outCfg = carnetConfig({ CARNET_ENABLED: 'true', CARNET_API_KEY: KEY, CARNET_OUTSIDE_ENABLED: 'true' });
  const run = async (cfg: any, build: number | null, body: any) => {
    const db = fakeDb();
    const r = await tryCarnet({ cfg, appBuild: build, bytes: BYTES, imageSha256: SHA, db, fetchImpl: fakeFetch(200, body) });
    return { r, db };
  };
  const etype = carnetBody('Jaguar', 'E-type', 'Series 1', '1961-1968', 0.98);
  const a = await run(outCfg, 39, etype);
  check(a.r.path === 'fallback' && a.r.reason === 'pre_1995' && a.r.outside?.make === 'Jaguar' && a.r.outside?.model === 'E-type'
    && a.r.outside?.generation === 'Series 1' && a.r.outside?.years === '1961-1968' && a.r.outside?.probability === 0.98
    && a.r.outside?.color === 'Red', 'pre-1995, confident, build 39, switch on → fallback with an outside candidate', JSON.stringify(a.r));
  check(!a.db.calls.some(c => c.fn === 'carnet_record_answer' || c.fn === 'carnet_record_outside'),
    'nothing is kept before the make check (tryCarnet records no outside answer)');
  check(a.db.calls.some(c => c.fn === 'carnet_count_path' && c.args.p_path === 'fallback'), 'still counted as fallback');
  check(!(await run(outCfg, 38, etype)).r.outside, 'build 38 (1.1.2) → no outside candidate');
  check(!(await run(outCfg, null, etype)).r.outside, 'no build header → no outside candidate');
  check(!(await run(on, 40, etype)).r.outside, 'CARNET_OUTSIDE_ENABLED off (default) → no outside candidate');
  const unm = await run(outCfg, 39, carnetBody('Mitsubishi', 'Outlander', 'III facelift 3', '2018-', 0.9));
  check(unm.r.reason === 'unmapped' && unm.r.outside?.years === '2018-', 'unmapped (not in the catalogue) → outside candidate');
  check(!(await run(outCfg, 39, carnetBody('Jaguar', 'E-type', 'Series 1', '1961-1968', 0.84))).r.outside, 'probability 0.84 → none (0.85 minimum)');
  check(Boolean((await run(outCfg, 39, carnetBody('Jaguar', 'E-type', 'Series 1', '1961-1968', 0.85))).r.outside), 'probability 0.85 → candidate');
  const strict = carnetConfig({ CARNET_ENABLED: 'true', CARNET_API_KEY: KEY, CARNET_OUTSIDE_ENABLED: 'true', CARNET_OUTSIDE_MIN_PROBABILITY: '0.95' });
  check(!(await run(strict, 39, carnetBody('Jaguar', 'E-type', 'Series 1', '1961-1968', 0.9))).r.outside, 'a raised minimum (0.95) is respected');
  check(!(await run(outCfg, 39, carnetBody('Other', 'Other', 'Other', '-', 0.99))).r.outside, '"Other" → none');
  check(!(await run(outCfg, 39, carnetBody('Jaguar', 'E-type', 'Other', '-', 0.99))).r.outside, 'no years → none');
  const mapped = await run(outCfg, 39, carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.97));
  check(mapped.r.path === 'carnet' && !mapped.r.outside, 'catalogue answers keep the window 9 path');
  const noGen = await run(outCfg, 39, carnetBody('Citroën', 'DS', 'Other', '1968-1976', 0.99));
  check(noGen.r.outside?.generation === '' && noGen.r.outside?.make === 'Citroën', 'generation "Other" → empty; accents kept as CarNET wrote them');

  check(yearsLabel('1961-1968') === '1961–1968' && yearsLabel('2018-') === '2018–' && yearsLabel('2016 - Now') === '2016–'
    && yearsLabel('1968–1976') === '1968–1976' && yearsLabel('-') === '' && yearsLabel('1990') === '1990', 'years label');

  const OUT: CarnetOutside = { make: 'Jaguar', model: 'E-type', generation: 'Series 1', years: '1961-1968', probability: 0.98,
    color: 'Red', miss: 'pre_1995', resetUtcHour: 0 };
  const rdb = (answer: any = 'epic', fail = false) => {
    const calls: { fn: string; args: any }[] = [];
    return { calls, rpc: async (fn: string, args: any) => {
      calls.push({ fn, args });
      if (fail) throw new Error('down');
      return fn === 'carnet_record_outside' ? { data: answer, error: null } : { data: null, error: null };
    } };
  };
  const pipeline = (make: string, extra: any = {}) => ({
    status: 'uncertain', in_catalogue: false, collectible_eligible: false, canonical_vehicle_id: null, make, model: null,
    identification: { make, model_family: null, generation: null, variant: null }, horsepower: 0, rarity: 'common',
    year_estimate: 'Unknown', scan_id: 'scan_1', confidence: { make_score: 0.7 }, ...extra,
  });
  {
    const db = rdb();
    const m = await mergeOutside(pipeline('Jaguar'), OUT, { imageSha256: SHA, db });
    const p = m.payload;
    check(m.used && m.reason === 'used', 'same make, no catalogue card → used');
    check(p.status === 'not_in_catalogue' && p.in_catalogue === false && p.collectible_eligible === false && p.canonical_vehicle_id === null,
      'it is a non-catalogue card (not_in_catalogue, not a catalogue collectible)');
    check(p.make === 'Jaguar' && p.model === 'E-type' && p.generation === 'Series 1 · 1961–1968' && p.year_estimate === '1961'
      && p.production_years === '1961–1968' && p.canonical_display_name === 'Jaguar E-type', 'make, model, generation · years, first year');
    check(p.rarity === 'epic', 'rarity is the server\'s (carnet_record_outside → apex_outside_rarity)');
    check(p.horsepower === 0 && p.top_speed_kmh === 0 && p.torque_nm === 0 && p.engine === 'Standard Engine' && p.interesting_facts === '', 'no specs');
    check(p.recognition_source === 'carnet' && p.credit?.text === 'Powered by CarNET', 'CarNET credit');
    check(p.scan_id === 'scan_1' && p.color === 'Red' && p.legacy_confidence === 0.98, 'keeps the scan id; CarNET\'s colour and probability');
    const rec = db.calls.find(c => c.fn === 'carnet_record_outside');
    check(rec?.args.p_image_sha256 === SHA && rec?.args.p_make === 'Jaguar' && rec?.args.p_years === '1961-1968'
      && !Object.keys(rec?.args || {}).some(k => /user|ip|lat|lng/.test(k)), 'the answer is kept for this photo, with no user');
    check(db.calls.some(c => c.fn === 'carnet_count_path' && c.args.p_path === 'outside'), 'path "outside" counted');
  }
  {
    const db = rdb();
    const cat = formatScanResponse(carnetScanResult('mclaren-570s', { ids: ['mclaren-570s'], detection: { mmg: null, color: null, angle: null }, probability: 0.9 } as any, SHA, false));
    const m = await mergeOutside(cat, { ...OUT, make: 'McLaren', model: '570S' }, { imageSha256: SHA, db });
    check(!m.used && m.reason === 'catalogue' && m.payload.canonical_vehicle_id === 'mclaren-570s' && m.payload.recognition_source === 'pipeline'
      && db.calls.length === 0, 'the pipeline found a catalogue card → kept, nothing recorded');
  }
  {
    const db = rdb();
    const m = await mergeOutside(pipeline('Mahindra', { model: 'XUV700' }), { ...OUT, make: 'Mitsubishi', model: 'Outlander' }, { imageSha256: SHA, db });
    check(!m.used && m.reason === 'make_mismatch' && m.payload.make === 'Mahindra' && m.payload.recognition_source === 'pipeline'
      && db.calls.length === 0, 'makes differ (Mahindra vs Mitsubishi) → pipeline answer, nothing recorded');
  }
  for (const mk of ['Unknown Make', '', 'Uncatalogued Make']) {
    const m = await mergeOutside(pipeline(mk), OUT, { imageSha256: SHA, db: rdb() });
    check(!m.used && m.reason === 'make_mismatch', `pipeline make "${mk}" → not used`);
  }
  {
    const m = await mergeOutside(pipeline('Mercedes'), { ...OUT, make: 'Mercedes-Benz', model: '300 SL' }, { imageSha256: SHA, db: rdb('legendary') });
    check(m.used && m.payload.rarity === 'legendary', 'makes compared normalised (Mercedes = Mercedes-Benz)');
    const v = await mergeOutside(pipeline('VOLVO', { status: 'not_in_catalogue', model: 'XC60' }), { ...OUT, make: 'Volvo', model: 'XC60', generation: 'II', years: '2017-' }, { imageSha256: SHA, db: rdb('uncommon') });
    check(v.used && v.payload.generation === 'II · 2017–' && v.payload.year_estimate === '2017', 'still-built generation: "II · 2017–"');
    const ng = await mergeOutside(pipeline('Citroën'), { ...OUT, make: 'Citroën', model: 'DS', generation: '', years: '1968-1976' }, { imageSha256: SHA, db: rdb('rare') });
    check(ng.used && ng.payload.generation === '1968–1976', 'no generation name: the years alone');
  }
  for (const [label, db] of [['database error', rdb('epic', true)], ['no answer', rdb(null)], ['mythic is refused', rdb('mythic')], ['no client', null]] as const) {
    const m = await mergeOutside(pipeline('Jaguar'), OUT, { imageSha256: SHA, db });
    check(!m.used && m.reason === 'rarity_unavailable' && m.payload.make === 'Jaguar' && m.payload.status === 'uncertain',
      `${label} → pipeline answer (never a card the server did not rate)`);
  }
}

check(!logged.some(l => l.includes(KEY)), 'the key never appears in any log line');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
