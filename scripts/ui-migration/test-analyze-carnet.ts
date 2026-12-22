/**
 * Window 9 (D57): /api/analyze handler with the CarNET path and Play Integrity monitor wired in. Offline:
 * - fetch is a stub (fake Supabase, fake CarNET, fake Google); any other host fails the test;
 * - the recognition engine's ingestScan returns fixtures (the pipeline itself is covered by test:scanner).
 * Source (src/api/analyze.ts) for every branch; the bundle (api/analyze.js) for the paths that do not reach the engine.
 * Run: node node_modules/tsx/dist/cli.mjs scripts/ui-migration/test-analyze-carnet.ts
 */
import crypto from 'node:crypto';

const SUPA = 'http://supabase.test';
for (const k of Object.keys(process.env)) if (/^(GEMINI_|CLOUDFLARE_|CARNET_|INTEGRITY_|PLAY_INTEGRITY_|SCANNER_DECISION|AI_GUESS)/i.test(k)) delete process.env[k];
process.env.SUPABASE_URL = SUPA;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-service-role';
process.env.VISION_PROVIDER = 'cloudflare';
process.env.AI_GUESS_ENABLED = 'false';
const KEY = 'carnet-fixture-key-0123456789';

const json = (status: number, body: any) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
type Call = { host: string; path: string; body: any; headers: any };
const state: { calls: Call[]; carnet: () => Promise<Response> | Response; slot: any; outsideRarity: any } = {
  calls: [],
  carnet: () => json(500, {}),
  slot: { ok: true, wait_ms: 0 },
  outsideRarity: 'legendary',
};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any = {}) => {
  const u = new URL(typeof url === 'string' ? url : url.url ?? String(url));
  const body = typeof init.body === 'string' ? (() => { try { return JSON.parse(init.body); } catch { return init.body; } })() : init.body;
  state.calls.push({ host: u.host, path: u.pathname, body, headers: init.headers });
  if (u.origin === SUPA) {
    if (u.pathname === '/auth/v1/user') {
      const auth = new Headers(init.headers || {}).get('authorization') || '';
      const n = auth.replace('Bearer tok-', '');
      return json(200, { id: `00000000-0000-4000-8000-${n.padStart(12, '0')}`, aud: 'authenticated', role: 'authenticated' });
    }
    if (u.pathname === '/rest/v1/rpc/check_and_consume_rate_limit') return json(200, { allowed: true, remaining: 29, reset_seconds: 60 });
    if (u.pathname === '/rest/v1/rpc/consume_scan_quota') return json(200, { allowed: true, code: 'OK', cap: 20, is_pro: false, remaining: 7 });
    if (u.pathname === '/rest/v1/rpc/carnet_take_slot') return json(200, state.slot);
    if (u.pathname === '/rest/v1/rpc/carnet_record_outside') return json(200, state.outsideRarity);
    if (u.pathname.startsWith('/rest/v1/rpc/')) return json(200, null);
    return json(404, {});
  }
  if (u.host === 'api.carnet.ai') return state.carnet();
  if (u.host === 'oauth2.googleapis.com') return json(200, { access_token: 'ya29.fixture', expires_in: 3600 });
  if (u.host === 'playintegrity.googleapis.com') return json(400, { error: 'bad token' });
  throw new Error(`external request blocked in test: ${u.host}`);
}) as typeof fetch;
void realFetch;

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};
const logs: string[] = [];
const quietly = async <T>(fn: () => Promise<T>): Promise<T> => {
  const saved = [console.log, console.warn, console.error, console.info];
  console.log = console.warn = console.error = console.info = (...a: any[]) => { logs.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
  try { return await fn(); } finally { [console.log, console.warn, console.error, console.info] = saved as any; }
};

let n = 0;
const image = () => 'data:image/jpeg;base64,' + crypto.randomBytes(3000).toString('base64');
function call(handler: any, o: { build?: string | null; integrity?: string; img?: string } = {}): Promise<{ status: any; body: any; headers: any }> {
  n++;
  return new Promise(resolve => {
    const headers: any = {};
    const res: any = {
      statusCode: 200,
      setHeader(k: string, v: any) { headers[k.toLowerCase()] = v; return this; },
      getHeader(k: string) { return headers[k.toLowerCase()]; },
      status(code: number) { this.statusCode = code; return this; },
      json(payload: any) { resolve({ status: this.statusCode, body: payload, headers }); return this; },
      send(payload: any) { resolve({ status: this.statusCode, body: payload, headers }); return this; },
      end() { resolve({ status: this.statusCode, body: null, headers }); return this; },
    };
    const reqHeaders: any = { 'x-vercel-forwarded-for': `203.0.113.${n}`, origin: 'http://localhost', authorization: `Bearer tok-${n}` };
    if (o.build) reqHeaders['x-apex-app-build'] = o.build;
    if (o.integrity) reqHeaders['x-apex-integrity'] = o.integrity;
    const req = { method: 'POST', headers: reqHeaders, socket: { remoteAddress: '127.0.0.1' },
      body: { imageBase64: o.img ?? image(), mimeType: 'image/jpeg', idempotencyKey: `k-${n}-${Math.random()}` } };
    const timer = setTimeout(() => resolve({ status: 'timeout', body: null, headers }), 20000);
    Promise.resolve(handler(req, res)).catch((e: any) => resolve({ status: 'threw', body: String(e?.stack || e), headers })).finally(() => clearTimeout(timer));
  });
}

const carnetBody = (make: string, model: string, gen: string, years: string, probability: number) => json(200, {
  detections: [{ status: { selected: true }, mmg: [{ make_name: make, model_name: model, generation_name: gen, years, probability }], color: [{ name: 'Orange' }], angle: [] }],
});
const fixture = (make: string, model: string, canonId: string) => ({
  scanId: 'scan_fixture', traceId: 'trc_fixture', confidence: { totalScore: 0.9 },
  canonicalResult: {
    status: 'identified', vehicle_present: true, specificity_level: 'variant', specificity_level_numeric: 4,
    identification: { make, model_family: model, generation: null, variant: null },
    confidence: { make_score: 0.9, model_score: 0.9, generation_score: 0.8, variant_score: 0.7, overall_score: 0.9, abstentionReason: null },
    canonical_identity: { make, modelFamily: model, canonicalId: canonId, specificityLevel: 4, displayName: `${make} ${model}`, specs: {} },
    candidates: [], contradictions: [], reason: 'Vehicle successfully identified.', needs_retake: false, raw_provider_identity: `${make} ${model}`,
  },
});

const { apexEngine } = await import('../../src/ai-engine/engine');
const src = await import('../../src/api/analyze');
let pipelineCalls = 0;
let pipelineResult: any = fixture('Ferrari', '458 Spider', 'ferrari-458-spider');
(apexEngine as any).ingestScan = async () => {
  pipelineCalls++;
  return { result: pipelineResult, status: 'completed', scanId: 'scan_fixture', traceId: 'trc_fixture', queuePosition: 0, estimatedWaitMs: 0, isCachedHit: false };
};
const carnetCalls = () => state.calls.filter(c => c.host === 'api.carnet.ai');
const rpc = (name: string) => state.calls.filter(c => c.path === `/rest/v1/rpc/${name}`);
const run = async (env: Record<string, string>, o: Parameters<typeof call>[1] = {}, handler: any = src.default) => {
  for (const k of Object.keys(process.env)) if (/^(CARNET_|INTEGRITY_|PLAY_INTEGRITY_)/.test(k)) delete process.env[k];
  Object.assign(process.env, env);
  state.calls = []; pipelineCalls = 0;
  return quietly(() => call(handler, o));
};
const ON = { CARNET_ENABLED: 'true', CARNET_API_KEY: KEY };

console.log('flag off (default)');
{
  pipelineResult = fixture('Ferrari', '458 Spider', 'ferrari-458-spider');
  const r = await run({}, { build: '33' });
  const today = src.formatScanResponse(pipelineResult, { aiGuessConfirmed: false });
  check('off: 200 from the pipeline', r.status === 200 && pipelineCalls === 1, JSON.stringify(r.body)?.slice(0, 200));
  check('off: response identical to today\'s formatScanResponse (no new fields)', JSON.stringify(r.body) === JSON.stringify(today));
  check('off: no CarNET, no budget, no integrity call', carnetCalls().length === 0 && state.calls.every(c => !/carnet_|integrity_/.test(c.path)) && !state.calls.some(c => c.host.includes('google')));
  check('CORS allows the two new headers', /x-apex-app-build/.test(r.headers['access-control-allow-headers']) && /x-apex-integrity/.test(r.headers['access-control-allow-headers']));
}

console.log('flag on');
{
  state.carnet = () => carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.97);
  const r = await run(ON, { build: '33' });
  check('single variant: CarNET answers, pipeline not called', r.status === 200 && pipelineCalls === 0 && carnetCalls().length === 1, `pipeline ${pipelineCalls}`);
  check('single variant: registry identity + credit', r.body?.canonical_vehicle_id === 'mclaren-570s' && r.body?.collectible_eligible === true
    && r.body?.recognition_source === 'carnet' && r.body?.credit?.text === 'Powered by CarNET', JSON.stringify(r.body)?.slice(0, 300));
  check('single variant: slot taken, path counted, answer kept', rpc('carnet_take_slot').length === 1
    && rpc('carnet_count_path')[0]?.body?.p_path === 'carnet' && rpc('carnet_record_answer')[0]?.body?.p_canonical_id === 'mclaren-570s');
  check('key only in the CarNET request header', carnetCalls()[0]?.headers?.['api-key'] === KEY && !JSON.stringify(r.body).includes(KEY));
  check('recognition_path logged', logs.some(l => l.includes('recognition_path') && l.includes('"path":"carnet"')));
}
{
  state.carnet = () => carnetBody('Ferrari', '458', '2009 - 2015', '2009-2015', 0.93);
  pipelineResult = fixture('Ferrari', '458 Spider', 'ferrari-458-spider');
  const r = await run(ON, { build: '33' });
  check('multi-variant, pipeline agrees → its variant, CarNET credit', r.status === 200 && pipelineCalls === 1 && r.body?.canonical_vehicle_id === 'ferrari-458-spider'
    && r.body?.recognition_source === 'carnet', JSON.stringify(r.body)?.slice(0, 200));
  pipelineResult = fixture('McLaren', '570S', 'mclaren-570s');
  const d = await run(ON, { build: '33' });
  check('multi-variant, pipeline disagrees → generation only, no trim', d.status === 200 && d.body?.canonical_vehicle_id === 'ferrari-458-italia'
    && d.body?.trim === null && d.body?.status === 'identified_model' && d.body?.recognition_source === 'carnet', JSON.stringify(d.body)?.slice(0, 200));
}
const fallbacks: [string, () => Response | Promise<Response>, string, string | null][] = [
  ['CarNET 429', () => json(429, {}), 'quota_exhausted', '33'],
  ['CarNET 500', () => json(500, {}), 'error', '33'],
  ['CarNET bad JSON', () => new Response('nope', { status: 200 }), 'error', '33'],
  ['CarNET unsure', () => carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.5), 'fallback', '33'],
  ['CarNET "Other"', () => carnetBody('Other', 'Other', 'Other', '-', 0.99), 'fallback', '33'],
  ['old build 32', () => carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.97), 'gated', '32'],
  ['no build header (web)', () => carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.97), 'gated', null],
];
for (const [label, f, path, build] of fallbacks) {
  state.carnet = f;
  pipelineResult = fixture('Ferrari', '458 Spider', 'ferrari-458-spider');
  const r = await run(ON, { build: build ?? undefined });
  check(`${label} → pipeline answers (${path})`, r.status === 200 && pipelineCalls === 1 && r.body?.canonical_vehicle_id === 'ferrari-458-spider'
    && r.body?.recognition_source === 'pipeline' && r.body?.credit === undefined && rpc('carnet_count_path')[0]?.body?.p_path === path,
    `${r.status} ${JSON.stringify(rpc('carnet_count_path')[0]?.body)} pipeline=${pipelineCalls}`);
  if (path === 'gated') check(`${label}: CarNET not called`, carnetCalls().length === 0);
}
{
  state.slot = { ok: false, reason: 'quota_exhausted' };
  state.carnet = () => carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.97);
  const r = await run(ON, { build: '33' });
  check('daily limit reached → pipeline, CarNET not called', r.status === 200 && pipelineCalls === 1 && carnetCalls().length === 0 && r.body?.recognition_source === 'pipeline');
  state.slot = { ok: true, wait_ms: 0 };
}
{
  state.carnet = () => new Promise<Response>(() => {}); // hangs; the client aborts at the timeout
  (globalThis as any).__hang = true;
  const t0 = Date.now();
  const r = await run({ ...ON, CARNET_TIMEOUT_MS: '600' }, { build: '33' });
  check('CarNET hangs → pipeline after the timeout', r.status === 200 && pipelineCalls === 1 && r.body?.recognition_source === 'pipeline' && Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
}

console.log('outside the catalogue (window 10, D64)');
{
  const outsideFixture = (make: string, model: string) => {
    const f: any = fixture(make, model, '');
    f.canonicalResult.status = 'not_in_catalogue';
    f.canonicalResult.canonical_identity = null;
    return f;
  };
  const OUT = { ...ON, CARNET_OUTSIDE_ENABLED: 'true' };
  state.carnet = () => carnetBody('Lamborghini', 'Countach', 'LP400', '1974-1978', 0.97);
  pipelineResult = outsideFixture('Lamborghini', 'Countach');
  const r = await run(OUT, { build: '39' });
  check('outside on, build 39, same make → CarNET outside card with the server\'s rarity', r.status === 200 && pipelineCalls === 1
    && r.body?.status === 'not_in_catalogue' && r.body?.recognition_source === 'carnet' && r.body?.rarity === 'legendary'
    && r.body?.generation === 'LP400 · 1974–1978' && r.body?.credit?.text === 'Powered by CarNET', JSON.stringify(r.body)?.slice(0, 400));
  check('outside: answer recorded once with the photo hash, path counted', rpc('carnet_record_outside').length === 1
    && /^[0-9a-f]{64}$/.test(rpc('carnet_record_outside')[0]?.body?.p_image_sha256 ?? '') && rpc('carnet_count_path').some(c => c.body?.p_path === 'outside'),
    JSON.stringify(rpc('carnet_record_outside')[0]?.body));
  check('outside: carnet_outside logged', logs.some(l => l.includes('carnet_outside') && l.includes('"used":true')));
  pipelineResult = outsideFixture('Ferrari', '308');
  const mm = await run(OUT, { build: '39' });
  check('outside, pipeline names another make → the pipeline\'s answer, nothing recorded', mm.status === 200 && mm.body?.recognition_source === 'pipeline'
    && mm.body?.make === 'Ferrari' && rpc('carnet_record_outside').length === 0, JSON.stringify(mm.body)?.slice(0, 200));
  pipelineResult = outsideFixture('Lamborghini', 'Countach');
  const old = await run(OUT, { build: '38' });
  check('outside, build 38 → not used (gate 39)', old.status === 200 && old.body?.recognition_source === 'pipeline' && rpc('carnet_record_outside').length === 0);
  const off = await run(ON, { build: '39' });
  check('outside switch off (default) → not used', off.status === 200 && off.body?.recognition_source === 'pipeline' && rpc('carnet_record_outside').length === 0);
  state.outsideRarity = null;
  const nr = await run(OUT, { build: '39' });
  check('server gives no rarity → the pipeline\'s answer', nr.status === 200 && nr.body?.recognition_source === 'pipeline', JSON.stringify(nr.body)?.slice(0, 200));
  state.outsideRarity = 'legendary';
  pipelineResult = fixture('Ferrari', '458 Spider', 'ferrari-458-spider');
}

console.log('integrity monitor');
{
  state.carnet = () => json(500, {});
  pipelineResult = fixture('Ferrari', '458 Spider', 'ferrari-458-spider');
  const base = await run({}, { build: '33' });
  const r = await run({ INTEGRITY_MODE: 'monitor' }, { build: '33', integrity: 'tok.integrity.fixture' });
  check('monitor without credentials: same response, counted as no_credentials', JSON.stringify(r.body) === JSON.stringify(base.body)
    && rpc('integrity_record_event')[0]?.body?.p_reason === 'no_credentials', JSON.stringify(rpc('integrity_record_event')[0]?.body));
  const sa = JSON.stringify({ client_email: 'x@y.iam.gserviceaccount.com', private_key: crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token' });
  const r2 = await run({ INTEGRITY_MODE: 'monitor', PLAY_INTEGRITY_SA_JSON: sa }, { build: '33', integrity: 'tok.integrity.fixture' });
  check('monitor, Google rejects the token: same response, decode_http_400 counted', JSON.stringify(r2.body) === JSON.stringify(base.body)
    && rpc('integrity_record_event')[0]?.body?.p_reason === 'decode_http_400', JSON.stringify(rpc('integrity_record_event')[0]?.body));
  check('the integrity token never appears in a log', !logs.some(l => l.includes('tok.integrity.fixture')));
  const r3 = await run({ INTEGRITY_MODE: 'enforce' }, { build: '33', integrity: 'tok.integrity.fixture' });
  check('no enforce mode: anything but "monitor" is off', JSON.stringify(r3.body) === JSON.stringify(base.body) && rpc('integrity_record_event').length === 0);
}

console.log('bundle (api/analyze.js)');
{
  const bundle: any = await import('../../api/analyze.js');
  state.carnet = () => carnetBody('McLaren', '570S', '2015 - Now', '2015-', 0.97);
  const r = await run(ON, { build: '33' }, bundle.default);
  check('bundle: single-variant CarNET answer with credit (pipeline never reached)', r.status === 200 && r.body?.canonical_vehicle_id === 'mclaren-570s'
    && r.body?.recognition_source === 'carnet' && r.body?.credit?.url === 'https://carnet.ai', JSON.stringify(r.body)?.slice(0, 200));
  const off = await run({}, { build: '33' }, bundle.default);
  const text = (await import('node:fs')).readFileSync(new URL('../../api/analyze.js', import.meta.url), 'utf8');
  check('bundle has the window 10 outside branch (the engine is bundled, so the path itself is tested on the source)',
    /else if \(carnet\.outside\)/.test(text) && /await mergeOutside\(responsePayload, carnet\.outside/.test(text)
    && text.includes('CARNET_OUTSIDE_ENABLED') && text.includes('carnet_record_outside'));
  check('bundle: flag off never calls CarNET or the budget', carnetCalls().length === 0 && state.calls.every(c => !/carnet_/.test(c.path)) && off.body?.recognition_source === undefined,
    `${off.status}`);
}

check('the CarNET key never appears in a log', !logs.some(l => l.includes(KEY)));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
