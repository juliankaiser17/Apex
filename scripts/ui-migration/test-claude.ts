/**
 * Haiku scanner through the real /api/analyze handler, offline. The handler is built in memory from the real
 * src/api/analyze.ts. fetch is a stub (fake Supabase, fake Claude, fake Cloudflare); any other host fails the test. Nothing is sent and nothing is spent.
 * Run: tsx --import ./scripts/ui-migration/no-network.mjs scripts/ui-migration/test-claude.ts
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SUPA = 'http://supabase.test';
for (const k of Object.keys(process.env)) if (/^(GEMINI_|CLOUDFLARE_|CARNET_|CLAUDE_|ANTHROPIC_|INTEGRITY_|PLAY_INTEGRITY_|SCANNER_DECISION|AI_GUESS)/i.test(k)) delete process.env[k];
Object.assign(process.env, { SUPABASE_URL: SUPA, SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-role', VISION_PROVIDER: 'cloudflare', AI_GUESS_ENABLED: 'false' });
const KEY = 'fixture-claude-key';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : `\n      ${JSON.stringify(detail)?.slice(0, 500)}`}`);
};

// ── the fakes ──
const json = (status: number, body: any) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
type Call = { host: string; path: string; body: any; headers: Headers };
const isPhoto = (body: any) => body.messages[0].content.some((b: any) => b.type === 'image');
const state = {
  calls: [] as Call[],
  haiku: (() => json(500, {})) as () => Response | Promise<Response>,
  specs: (() => json(500, {})) as () => Response | Promise<Response>,
  reserve: { ok: true, day: '2026-12-22' } as any,
  saved: null as any,
  rarity: 'legendary' as any,
  gemma: (() => json(500, {})) as () => Response | Promise<Response>,
  slot: { ok: true, wait_ms: 0, used: 1 } as any,
};
globalThis.fetch = (async (url: any, init: any = {}) => {
  const u = new URL(typeof url === 'string' ? url : url.url ?? String(url));
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
  state.calls.push({ host: u.host, path: u.pathname, body, headers: new Headers(init.headers) });
  if (u.origin === SUPA) {
    const fn = u.pathname.split('/').pop();
    if (u.pathname === '/auth/v1/user') return json(200, { id: crypto.randomUUID(), aud: 'authenticated', role: 'authenticated' });
    if (fn === 'check_and_consume_rate_limit') return json(200, { allowed: true, remaining: 29, reset_seconds: 60 });
    if (fn === 'consume_scan_quota') return json(200, { allowed: true, code: 'OK', cap: 20, is_pro: false, remaining: 7 });
    if (fn === 'carnet_take_slot') return json(200, state.slot);
    if (fn === 'claude_reserve') return json(200, state.reserve);
    if (fn === 'outside_specs_get') return json(200, state.saved);
    if (fn === 'claude_record_outside') return json(200, state.rarity);
    return json(200, null);
  }
  if (u.host === 'api.anthropic.com' || u.host === 'api.cloudflare.com') {
    const reply = u.host === 'api.cloudflare.com' ? state.gemma : isPhoto(body) ? state.haiku : state.specs;
    return await new Promise<Response>((resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      Promise.resolve(reply()).then(resolve, reject);
    });
  }
  throw new Error(`external request blocked in test: ${u.host}`);
}) as typeof fetch;

const says = (value: any, o: { stop?: string; tokensIn?: number; tokensOut?: number } = {}) => () => json(200, {
  id: 'msg_fixture', type: 'message', role: 'assistant', model: 'fixture', stop_reason: o.stop ?? 'end_turn', stop_sequence: null,
  content: o.stop === 'refusal' ? [] : [{ type: 'text', text: JSON.stringify(value) }],
  usage: { input_tokens: o.tokensIn ?? 2000, output_tokens: o.tokensOut ?? 400 },
});
const car = (make: string, model: string, generation: string, years: string, confidence = 'high') =>
  ({ is_car: true, photo_type: 'real', visible_features: '', make, model, generation, years, color: 'Red', confidence, alternatives: [] });
const COUNTACH = car('Lamborghini', 'Countach', 'LP400', '1974-1990');
const SPECS = { known: true, version: '4.0 V12, manual', engine: '4.0L V12', horsepower: 375, torque_nm: 365, top_speed_kmh: 288, zero_to_hundred_seconds: 5.4, kerb_weight_kg: 1065, production_years: '1974–1978', origin_country: 'Italy', body_style: 'Coupe' };

// ── the handler ──
const out = path.join(repo, 'node_modules/.cache/apex-haiku-test/analyze.mjs');
await build({
  stdin: {
    contents: `export * from './src/api/analyze'; export { default } from './src/api/analyze'; export { apexEngine } from './src/ai-engine/engine';
      export { matchCatalogue, hasPlaceholderSpecs } from './src/api/claude/catalogueMatch'; export { canonicalVehicleRegistry } from './src/ai-engine/canonical/canonicalVehicleRegistry';
      export { SCAN_PROMPT, SCAN_SCHEMA } from './src/api/claude/identify'; export { cleanSpecs } from './src/api/claude/specs';`,
    resolveDir: repo, loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: out, logLevel: 'error',
});
const mod: any = await import(pathToFileURL(out).href);


let pipelineCalls = 0;
const answers: Record<string, any> = {}; // real answers of the handler, for test-claude-screen.mjs
const pipelineResult: any = {
  scanId: 'scan_fixture', traceId: 'trc_fixture', confidence: { totalScore: 0.9 },
  canonicalResult: {
    status: 'identified', vehicle_present: true, specificity_level: 'variant', specificity_level_numeric: 4,
    identification: { make: 'Ferrari', model_family: '458 Spider', generation: null, variant: null },
    confidence: { make_score: 0.9, model_score: 0.9, generation_score: 0.8, variant_score: 0.7, overall_score: 0.9, abstentionReason: null },
    canonical_identity: { make: 'Ferrari', modelFamily: '458 Spider', canonicalId: 'ferrari-458-spider', specificityLevel: 4, displayName: 'Ferrari 458 Spider', specs: {} },
    candidates: [], contradictions: [], reason: 'ok', needs_retake: false, raw_provider_identity: 'Ferrari 458 Spider',
  },
};
mod.apexEngine.ingestScan = async () => {
  pipelineCalls++;
  return { result: pipelineResult, status: 'completed', scanId: 'scan_fixture', traceId: 'trc_fixture', queuePosition: 0, estimatedWaitMs: 0, isCachedHit: false };
};

const logs: string[] = [];
const photo = () => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(3000)]).toString('base64');
let n = 0;
const ON = { CLAUDE_SCAN_ENABLED: 'true', CLAUDE_SPECS_ENABLED: 'true', ANTHROPIC_API_KEY: KEY };
async function scan(env: Record<string, string>, o: { build?: string; img?: string; country?: string | null } = { build: '40' }): Promise<{ status: any; body: any }> {
  for (const k of Object.keys(process.env)) if (/^(CLAUDE_|ANTHROPIC_|GEMMA_|CLOUDFLARE_)/.test(k)) delete process.env[k];
  Object.assign(process.env, env);
  state.calls = []; pipelineCalls = 0; n++;
  const headers: any = { 'x-vercel-forwarded-for': `203.0.113.${n}`, origin: 'http://localhost', authorization: `Bearer tok-${n}` };
  if (o.build) headers['x-apex-app-build'] = o.build;
  if (o.country !== null) headers['x-vercel-ip-country'] = o.country ?? 'IN';
  const real = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a: any[]) => { logs.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
  try {
    return await new Promise((resolve, reject) => {
      const res: any = {
        statusCode: 200, setHeader() { return this; }, getHeader() { return undefined; },
        status(c: number) { this.statusCode = c; return this; }, json(b: any) { resolve({ status: this.statusCode, body: b }); return this; }, end() { resolve({ status: this.statusCode, body: null }); return this; },
      };
      Promise.resolve(mod.default({ method: 'POST', headers, socket: { remoteAddress: '127.0.0.1' },
        body: { imageBase64: o.img ?? photo(), mimeType: 'image/jpeg', idempotencyKey: `k-${n}-${Math.random()}` } }, res)).catch(reject);
    });
  } finally { [console.log, console.warn, console.error] = real as any; }
}
const claude = (step = '') => state.calls.filter(c => c.host === 'api.anthropic.com' && (!step || step === (isPhoto(c.body) ? 'photo' : 'specs')));
const rpc = (name: string) => state.calls.filter(c => c.path === `/rest/v1/rpc/${name}`);

console.log('off (default)');
{
  const r = await scan({ ANTHROPIC_API_KEY: KEY });
  check('the pipeline answers, byte for byte as today', pipelineCalls === 1 && JSON.stringify(r.body) === JSON.stringify(mod.formatScanResponse(pipelineResult, { aiGuessConfirmed: false })));
  check('no Claude call and no Claude database call', claude().length === 0 && state.calls.every(c => !/claude_|outside_specs/.test(c.path)));
}

console.log('where the request comes from');
{
  state.haiku = says(COUNTACH); state.specs = says(SPECS);
  const today = JSON.stringify(mod.formatScanResponse(pipelineResult, { aiGuessConfirmed: false }));
  for (const [country, name] of [['HK', 'Hong Kong'], ['CN', 'mainland China'], ['MO', 'Macao'], ['RU', 'Russia'], ['UA', 'Ukraine (some regions excluded)'], [null, 'an unknown country']] as const) {
    const r = await scan(ON, { build: '40', country });
    check(`${name}: today's scanner answers, nothing goes to Claude`, claude().length === 0 && pipelineCalls === 1 && JSON.stringify(r.body) === today && state.calls.every(c => !/claude_|outside_specs/.test(c.path)));
  }
  for (const country of ['IN', 'GB', 'US', 'gb']) {
    const r = await scan(ON, { build: '40', country });
    check(`${country}: Haiku answers`, claude('photo').length === 1 && pipelineCalls === 0 && r.body.recognition_source === 'haiku');
  }
  const leaks = [...logs.filter(l => /region|ip-country/.test(l)), ...(JSON.stringify(state.calls.map(c => c.body)).match(/"[a-z_]*country[a-z_]*":"[^"]*"/g) ?? [])]
    .filter(x => x !== '"origin_country":"Italy"'); // the car's own spec
  check('the country is in no log, no database call and nothing sent to Claude', leaks.length === 0, leaks);
}

console.log('Gemma, where Claude is not offered');
{
  const G = { ...ON, GEMMA_SCAN_ENABLED: 'true', CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_AUTH_TOKEN: 'fixture-cf-token' };
  const gemma = () => state.calls.filter(c => c.host === 'api.cloudflare.com');
  const gsays = (v: any) => () => json(200, { success: true, result: { choices: [{ finish_reason: 'stop', message: { content: typeof v === 'string' ? v : JSON.stringify(v) } }] } });
  const MO = { build: '40', country: 'MO' };
  state.gemma = gsays(COUNTACH); state.haiku = says(COUNTACH); state.specs = says(SPECS);

  const img = photo();
  const out1 = await scan(G, { ...MO, img });
  check('Macao, outside the catalogue: named with the server rarity, no estimated specs', out1.status === 200 && out1.body.model === 'Countach' && out1.body.status === 'not_in_catalogue' && out1.body.rarity === 'legendary' && out1.body.specs_estimated === false && out1.body.horsepower === 0 && out1.body.recognition_source === 'haiku', out1.body);
  check('one Gemma call; no Claude call, no Claude money, no old scanner', gemma().length === 1 && claude().length === 0 && rpc('claude_reserve').length === 0 && pipelineCalls === 0);
  await scan(G, { ...MO, img });
  check('the same photo again sends nothing', gemma().length === 0 && claude().length === 0 && pipelineCalls === 0);
  await scan(G, MO);
  check('nothing reaches Claude or the old scanner', claude().length === 0 && pipelineCalls === 0 && rpc('claude_reserve').length === 0 && rpc('outside_specs_get').length === 0);
  const sent = gemma()[0];
  check('right model, photo and question, thinking off', sent.path.endsWith('/ai/run/@cf/google/gemma-4-26b-a4b-it') && sent.body.messages[0].content[0].image_url.url.startsWith('data:image/jpeg;base64,') && sent.body.messages[0].content[1].text.startsWith(mod.SCAN_PROMPT) && sent.body.chat_template_kwargs.enable_thinking === false);
  check('counted first, 500 a day by default', rpc('carnet_take_slot')[0]?.body?.p_daily_limit === 500 && state.calls.findIndex(c => c.path.endsWith('carnet_take_slot')) < state.calls.indexOf(sent), rpc('carnet_take_slot').map(c => c.body));
  check('the token is in no log, response or database call', !logs.some(l => l.includes('fixture-cf-token')) && !JSON.stringify(state.calls.map(c => c.body)).includes('fixture-cf-token'));

  state.gemma = gsays(car('Ferrari', 'LaFerrari', 'F150', '2013-2018'));
  const cat = await scan(G, MO);
  check('in the catalogue: its record and specs, never better than "probable"', cat.body.canonical_vehicle_id === 'ferrari-laferrari' && cat.body.horsepower > 900 && cat.body.status === 'probable', cat.body);
  for (const [name, v] of [['a make without a model ("Audi")', car('Audi', '', '', '2018-2024')], ['"medium" confidence', car('Audi', 'A8', 'D5', '2017-', 'medium')], ['"low" confidence', car('Audi', 'A8', 'D5', '2017-', 'low')]] as const) {
    state.gemma = gsays(v);
    const r = await scan(G, MO);
    check(`${name}: asks for another photo, no card`, r.status === 200 && r.body.status === 'uncertain' && r.body.make === null && pipelineCalls === 0, r.body);
  }
  state.gemma = gsays({ ...COUNTACH, photo_type: 'screen' });
  check('a photo of a screen is refused', (await scan(G, MO)).body.status === 'rejected');

  const busy = async (name: string, env: any = {}, calls = 1) => {
    const same = photo();
    const r = await scan({ ...G, ...env }, { ...MO, img: same });
    check(`${name}: "busy, try again", no old scanner, no Claude`, r.status === 503 && r.body.code === 'SCANNER_BUSY' && pipelineCalls === 0 && claude().length === 0 && gemma().length === calls, [r.status, r.body, gemma().length]);
    return same;
  };
  state.gemma = () => json(429, { errors: [{ code: 4006 }] });
  const retry = await busy('free allowance used up');
  state.gemma = gsays(COUNTACH);
  check('a failure is not remembered: the same photo works next time', (await scan(G, { ...MO, img: retry })).body.model === 'Countach');
  state.gemma = gsays('sorry, no idea'); await busy('an unusable answer');
  state.gemma = () => new Promise<Response>(() => {}); await busy('too slow', { GEMMA_TIMEOUT_MS: '2000' });
  state.gemma = gsays(COUNTACH);
  state.slot = { ok: false, reason: 'quota_exhausted' }; await busy('daily limit reached, nothing sent', {}, 0);
  state.slot = null; await busy('count unavailable, nothing sent', {}, 0);
  state.slot = { ok: true, wait_ms: 0, used: 1 };
  await busy('no Cloudflare key', { CLOUDFLARE_AUTH_TOKEN: '' }, 0);
  state.rarity = null; await busy('answer not saved'); state.rarity = 'legendary';

  const uk = await scan(G, { build: '40', country: 'GB' });
  check('a supported country still gets Haiku, never Gemma', claude('photo').length === 1 && gemma().length === 0 && uk.body.recognition_source === 'haiku');
  const unknown = await scan(G, { build: '40', country: null });
  check('an unknown country gets Gemma', gemma().length === 1 && claude().length === 0 && unknown.body.model === 'Countach');
  await scan({ ...G, GEMMA_SCAN_ENABLED: '' }, MO);
  check('switched off: the old scanner answers as today', gemma().length === 0 && pipelineCalls === 1);
  await scan({ ...G, CLAUDE_SCAN_ENABLED: '' }, MO);
  check('Haiku switched off: Gemma stays off too', gemma().length === 0 && pipelineCalls === 1);
}

console.log('a car outside the catalogue');
{
  state.haiku = says(COUNTACH); state.specs = says(SPECS, { tokensIn: 700, tokensOut: 900 });
  const img = photo();
  const r = await scan(ON, { build: '40', img });
  const b = r.body;
  answers.outside = r;
  check('Countach is named, not just "Lamborghini"', r.status === 200 && b.make === 'Lamborghini' && b.model === 'Countach' && b.status === 'not_in_catalogue' && b.in_catalogue === false && b.canonical_vehicle_id === null, b);
  check('with specs, marked as estimates with their version', b.horsepower === 375 && b.torque_nm === 365 && b.zero_to_hundred_seconds === 5.4 && b.engine === '4.0L V12' && b.specs_estimated === true && b.specs_version === '4.0 V12, manual', b);
  check('rarity from the server, year and generation line', b.rarity === 'legendary' && b.year_estimate === '1974' && b.generation === 'LP400 · 1974–1990' && b.recognition_source === 'haiku', b);
  check('one photo call, one specs call, no pipeline', claude('photo').length === 1 && claude('specs').length === 1 && pipelineCalls === 0);
  check('money reserved before each call', rpc('claude_reserve').map(c => [c.body.p_kind, c.body.p_micro]).join('|') === 'scan,2100|specs,3200', rpc('claude_reserve').map(c => c.body));
  check('and corrected to the real price', rpc('claude_settle').map(c => c.body.p_actual).join() === '400,520', rpc('claude_settle').map(c => c.body));
  check('default limits: $0.50 a day, $25 in total', rpc('claude_reserve')[0].body.p_daily_micro === 500000 && rpc('claude_reserve')[0].body.p_total_micro === 25000000);
  check('Haiku is the only model used', claude().length === 2 && claude().every(c => c.body.model === 'claude-haiku-5-5') && rpc('outside_specs_save')[0]?.body?.p_source === 'claude-haiku-5-5', claude().map(c => c.body.model));
  check('specs saved for everyone', rpc('outside_specs_save')[0]?.body?.p_specs?.horsepower === 375 && rpc('outside_specs_save')[0].body.p_year === 1974);
  const h = claude('photo')[0];
  check('the photo is sent once, not again for the specs', h.body.messages[0].content[0].type === 'image' && !JSON.stringify(claude('specs')[0].body).includes('"image"'));
  check('the key goes in the request header', (h.headers.get('x-api-key') ?? h.headers.get('authorization')?.replace('Bearer ', '')) === KEY, [...h.headers.keys()]);
  check('the key is in no response, database call or log', !JSON.stringify(b).includes(KEY) && !JSON.stringify(state.calls.map(c => c.body)).includes(KEY) && !logs.some(l => l.includes(KEY)), logs.filter(l => l.includes(KEY)));
  await scan(ON, { build: '40', img });
  check('the same photo again costs nothing', claude().length === 0);

  state.saved = { ...SPECS, zero_to_hundred_seconds: 5.4 };
  const again = await scan(ON);
  check('the next player gets the saved specs, no specs call', again.body.horsepower === 375 && again.body.specs_estimated === true && claude('specs').length === 0 && claude('photo').length === 1);
  state.saved = null;

  state.specs = says({ ...SPECS, known: false });
  const unknown = await scan(ON);
  check('a car Haiku does not know: no numbers, saved so it is not paid for again', unknown.body.horsepower === 0 && unknown.body.specs_estimated === false && rpc('outside_specs_save')[0]?.body?.p_specs?.horsepower === null, unknown.body);
  state.specs = () => json(529, { type: 'error', error: { type: 'overloaded_error', message: 'x' } });
  const down = await scan(ON);
  check('specs call fails: the card still comes, without specs, nothing charged or saved', down.body.model === 'Countach' && down.body.specs_estimated === false && rpc('claude_settle')[1]?.body?.p_actual === 0 && rpc('outside_specs_save').length === 0);

  state.specs = says(SPECS);
  for (const [name, env, build] of [['specs switched off', { ...ON, CLAUDE_SPECS_ENABLED: '' }, '40'], ['app build 39', ON, '39'], ['no app build', ON, undefined]] as const) {
    const s = await scan(env, { build });
    check(`${name}: the car is named, no specs are bought`, s.body.model === 'Countach' && s.body.specs_estimated === false && claude('specs').length === 0);
  }
  state.rarity = null;
  const unsaved = await scan(ON);
  check('answer not saved (migration missing): "try again", never the old scanner', unsaved.status === 503 && unsaved.body.code === 'SCANNER_BUSY' && pipelineCalls === 0, unsaved.body);
  state.rarity = 'legendary';
}

console.log('a car in the catalogue');
{
  state.haiku = says(car('Ferrari', 'LaFerrari', 'F150', '2013-2018'));
  const r = await scan(ON);
  answers.catalogue = r;
  check('LaFerrari is LaFerrari, with the catalogue specs and no specs call', r.body.canonical_vehicle_id === 'ferrari-laferrari' && r.body.collectible_eligible === true && r.body.horsepower > 900 && !r.body.specs_estimated && claude('specs').length === 0, r.body);
  state.haiku = says(car('Ferrari', 'LaFerrari', 'F150', '2013-2018', 'medium'));
  check('medium confidence is "probable"', (await scan(ON)).body.status === 'probable');
  state.haiku = says(car('BMW', 'M4', 'G82', '2021-', 'medium')); state.specs = says({ ...SPECS, horsepower: 480, engine: '3.0L I6' });
  const m4 = await scan(ON);
  check('BMW M4: not the CSL, and never the filler 450 hp', m4.body.canonical_vehicle_id === 'bmw-m4-m4' && m4.body.horsepower === 480 && m4.body.specs_estimated === true, m4.body);
  const m4off = await scan({ ...ON, CLAUDE_SPECS_ENABLED: '' });
  check('without estimates its specs are blank', m4off.body.horsepower === 0 && m4off.body.top_speed_kmh === 0 && m4off.body.engine === '', m4off.body);
}

console.log('no answer');
{
  state.haiku = says({ ...COUNTACH, confidence: 'low' });
  const low = await scan(ON);
  answers.unclear = low;
  check('low confidence asks for another photo, buys no specs', low.status === 200 && low.body.status === 'uncertain' && low.body.make === null && /another angle/.test(low.body.angle_instruction) && claude('specs').length === 0 && pipelineCalls === 0);
  state.haiku = says({ ...COUNTACH, model: 'Unknown' });
  check('a make without a model asks for another photo', (await scan(ON)).body.status === 'uncertain');
  state.haiku = says({ ...COUNTACH, is_car: false });
  const none = await scan(ON);
  check('no car in the photo', none.body.status === 'rejected' && none.body.is_car === false && claude('specs').length === 0);

  for (const [type, words] of [['screen', /photo of a screen/], ['toy', /toy or model car/], ['poster', /poster/]] as const) {
    state.haiku = says({ ...COUNTACH, photo_type: type });
    const f = await scan(ON);
    if (type === 'toy') answers.toy = f;
    check(`${type}: refused with the reason, no card, no specs, no pipeline`, f.status === 200 && f.body.status === 'rejected' && f.body.is_car === false && !f.body.make && words.test(f.body.reason) && claude('specs').length === 0 && rpc('claude_record_outside').length === 0 && pipelineCalls === 0, f.body);
  }
  state.haiku = says({ ...COUNTACH, is_car: false, photo_type: 'toy' });
  check('a toy that is "not a car" still gets the toy message', /toy/.test((await scan(ON)).body.reason));
  state.haiku = says({ ...COUNTACH, photo_type: 'unsure' });
  check('unsure whether it is real: the car still counts', (await scan(ON)).body.model === 'Countach');

  // Claude every time (2026-12-29): a failure is a 503 "try again", never the old scanner.
  const falls = async (name: string, extra: () => boolean = () => true) => {
    const r = await scan({ ...ON, CLAUDE_SCAN_TIMEOUT_MS: '2000' });
    check(`${name}: "try again", never the old scanner`, r.status === 503 && r.body.code === 'SCANNER_BUSY' && pipelineCalls === 0 && extra(), r.body);
  };
  state.haiku = says(COUNTACH);
  state.reserve = { ok: false, reason: 'daily_limit' };
  await falls('daily limit reached, nothing sent', () => claude().length === 0);
  state.reserve = null;
  await falls('spending record unavailable, nothing sent', () => claude().length === 0);
  state.reserve = { ok: true, day: '2026-12-22' };
  state.haiku = () => json(401, { type: 'error', error: { type: 'authentication_error', message: 'x' } });
  await falls('Claude refuses the key, not charged, not tried again', () => rpc('claude_settle')[0]?.body?.p_actual === 0 && claude().length === 1);
  state.haiku = says({ ...COUNTACH, photo_type: undefined });
  await falls('answer without photo_type, tried twice', () => claude().length === 2);
  state.haiku = says(COUNTACH, { stop: 'refusal' });
  await falls('Claude declines, not tried again', () => claude().length === 1);
  state.haiku = says(COUNTACH, { stop: 'max_tokens' });
  await falls('answer cut off, tried twice', () => claude().length === 2);
  state.haiku = () => new Promise<Response>(() => {});
  await falls('Claude too slow twice, its money stays reserved', () => claude().length === 2 && rpc('claude_settle').length === 0);
  await (async () => {
    const r = await scan({ CLAUDE_SCAN_ENABLED: 'true' });
    check('no key: "try again", nothing sent', r.status === 503 && r.body.code === 'SCANNER_BUSY' && pipelineCalls === 0 && claude().length === 0 && rpc('claude_reserve').length === 0, r.body);
  })();
  await (async () => {
    let first = true;
    state.haiku = (...a: any[]) => { if (first) { first = false; return json(529, { type: 'error', error: { type: 'overloaded_error', message: 'x' } }); } return (says(COUNTACH) as any)(...a); };
    const r = await scan(ON);
    check('Claude busy once, then answers: the second try makes the card', r.status === 200 && r.body.model === 'Countach' && claude('photo').length === 2 && pipelineCalls === 0, r.body);
    state.haiku = says(COUNTACH);
  })();
}

console.log('matching and cleaning');
{
  const id = (make: string, model: string, generation: string, years: string) => mod.matchCatalogue({ make, model, generation, years })?.id ?? null;
  const cases: Array<[string, string, string, string, string | null]> = [
    ['Ferrari', 'Daytona SP3', '', '2022-', 'ferrari-daytona-sp3'],
    ['Lamborghini', 'Countach', 'LP400', '1974-1990', null],
    ['Lamborghini', 'Countach LPI 800-4', '', '2021-2022', 'lamborghini-countach-lpi800-4'],
    ['Czinger', '21C', '', '2021-', null],
    ['Koenigsegg', 'Jesko', '', '2021-', 'koenigsegg-jesko'],
    ['Lamborghini', 'Huracán', '', '2014-2019', 'lamborghini-huracan-lp610-4'],
    ['Chevrolet', 'Corvette', 'C8', '2020-', 'chevrolet-corvette-c8-stingray'],
    ['BMW', 'M4 CSL', 'G82', '2022-2023', 'bmw-m4-csl-g82'],
    ['Bentley', 'Continental GT', '2nd gen', '2011-2017', null],
    ['Honda', 'Civic', 'EJ', '1992-1995', null],
    ['Hyundai', 'Tiburon', '', '2002-2008', null],
  ];
  const wrong = cases.filter(c => id(c[0], c[1], c[2], c[3]) !== c[4]).map(c => [c[0], c[1], id(c[0], c[1], c[2], c[3])]);
  check(`${cases.length} names go to the right record or to none`, wrong.length === 0, wrong);
  const filler = mod.canonicalVehicleRegistry.getAll().filter(mod.hasPlaceholderSpecs);
  check(`the ${filler.length} filler records are recognised and carry no made-up numbers`, filler.length > 0 && filler.every((r: any) => !r.horsepower && !r.torqueNm && !r.topSpeedKmH && !r.zeroToHundredSec && !r.kerbWeightKg)
    && !mod.canonicalVehicleRegistry.getAll().some((r: any) => r.horsepower === 450 && r.topSpeedKmH === 290 && r.torqueNm === 520));
  const c = mod.cleanSpecs({ horsepower: 90000, torque_nm: '400', top_speed_kmh: 250.4, zero_to_hundred_seconds: 0, kerb_weight_kg: 1500, engine: 'Unknown', version: '  2.0   TFSI ' });
  check('impossible values become blank', c.horsepower === null && c.torque_nm === null && c.zero_to_hundred_seconds === null && c.engine === null && c.top_speed_kmh === 250 && c.kerb_weight_kg === 1500 && c.version === '2.0 TFSI', c);
  const tester = fs.readFileSync(path.join(repo, 'scan-model-test/test-haiku.mjs'), 'utf8').replace(/\r\n/g, '\n');
  check('the photo test uses the same prompt and fields', tester.includes(mod.SCAN_PROMPT) && mod.SCAN_SCHEMA.required.every((f: string) => tester.includes(`"${f}"`)));
}

console.log('the app');
{
  const { applySpecs } = await import('../../src/features/cards/cardSpecs');
  const row = { card_id: 'a', ...SPECS } as any;
  const card = (o: any = {}) => ({ id: 'a', make: 'Lamborghini', model: 'Countach', serverRecorded: true, ...o });
  const got: any = applySpecs([card()], [row])?.[0];
  check('after a restart the specs come back, still marked as estimates', got?.torqueNm === 365 && got.engine === '4.0L V12' && got.specsEstimated === true && got.specsVersion === '4.0 V12, manual', got);
  check('verified specs are never replaced', applySpecs([card({ torqueNm: 500 })], [row]) === null);
  check('other cards and empty rows change nothing', applySpecs([card({ id: 'b' })], [row]) === null && applySpecs([card()], [{ ...row, engine: null, horsepower: null }]) === null);
}

fs.writeFileSync(path.join(path.dirname(out), 'answers.json'), JSON.stringify(answers));
console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
