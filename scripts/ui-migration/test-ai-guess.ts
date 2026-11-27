/**
 * Protected window 4 (proposals/PROTECTED_WINDOW_4.md): offline test of the "AI guess" outcome in the scan response.
 * Runs the same fixtures through the TypeScript source (src/api/analyze.ts) and the hand-edited bundle
 * (api/analyze.js) and checks both behave identically. No network (run with the no-network preload), no credentials.
 * Protected window 5 (proposals/PROTECTED_WINDOW_5.md): the guess needs a second model's agreement; the Scout call is
 * tested with a stub fetch only.
 * Run: node node_modules/tsx/dist/cli.mjs --import ./scripts/ui-migration/no-network.mjs scripts/ui-migration/test-ai-guess.ts
 */
for (const k of Object.keys(process.env)) if (/^(GEMINI_|CLOUDFLARE_|SUPABASE_|VITE_SUPABASE|GOOGLE_|VERCEL_)/i.test(k)) delete process.env[k];

let failed = 0;
const check = (ok: boolean, name: string, detail = '') => {
  if (ok) console.log(`  PASS ${name}`);
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
};

const conf = { make_score: 0.9, model_score: 0.3, generation_score: 0.1, variant_score: 0, overall_score: 0.6, abstentionReason: null };
const base = (canon: any, extra: any = {}) => ({ scanId: 'scan_fixture', traceId: 'trc_fixture', confidence: { totalScore: 0.6 }, canonicalResult: canon, ...extra });
const uncertain = (make: string, raw: string, extra: any = {}) => base({
  status: 'uncertain', vehicle_present: true, specificity_level: 'make', specificity_level_numeric: 0,
  identification: { make, model_family: null, generation: null, variant: null },
  raw_provider_identity: raw, discriminator_identity: `${make} (Model Family Uncertain)`, confidence: conf,
  candidates: [], contradictions: [], reason: 'Model family could not be confirmed.', needs_retake: true,
  canonical_identity: { make, modelFamily: null, canonicalId: null, specificityLevel: 0, displayName: make, specs: {} },
  ...extra,
});

const FIXTURES: Record<string, any> = {
  countach: uncertain('Lamborghini', 'Lamborghini Countach'),
  unknownRaw: uncertain('Lamborghini', 'Unknown'),
  otherMake: uncertain('Lamborghini', 'Ferrari F40'),
  uncertainText: uncertain('Lamborghini', 'Lamborghini Model Uncertain'),
  tooLong: uncertain('Porsche', 'Porsche ' + 'x'.repeat(70)),
  rejected: base({ status: 'rejected', vehicle_present: false, specificity_level: 'make', identification: { make: 'Unknown Make' }, raw_provider_identity: 'Unknown Make Bus', confidence: conf, reason: 'No car', needs_retake: false }),
  probableMakeOnly: base({ status: 'probable', vehicle_present: true, specificity_level: 'make', identification: { make: 'Koenigsegg', model_family: null }, raw_provider_identity: 'Koenigsegg Agera RS', confidence: conf, reason: 'make only', needs_retake: true }),
  identifiedCatalogue: base({
    status: 'identified', vehicle_present: true, specificity_level: 'model_family', specificity_level_numeric: 1,
    identification: { make: 'Ferrari', model_family: 'Daytona SP3', generation: null, variant: null },
    raw_provider_identity: 'Ferrari Daytona SP3', confidence: { ...conf, model_score: 0.92, overall_score: 0.92 },
    candidates: [], contradictions: [], reason: 'Vehicle successfully identified.', needs_retake: false,
    canonical_identity: { make: 'Ferrari', modelFamily: 'Daytona SP3', canonicalId: 'ferrari-daytona-sp3', specificityLevel: 1, displayName: 'Ferrari Daytona SP3', specs: {} },
  }),
  v2Result: { ...uncertain('Lamborghini', 'Lamborghini Countach'), v2Result: { status: 'uncertain', make: 'Lamborghini', model: null } },
};

async function main() {
  const src = await import('../../src/api/analyze');
  const bundlePath = new URL('../../api/analyze.js', import.meta.url).href;
  const bundle: any = await import(bundlePath);
  for (const [label, impl] of [['source', src], ['bundle', bundle]] as const) {
    console.log(`\n== ${label}`);
    const raw = (impl as any).formatScanResponse as (r: any, o?: any) => any;
    check(typeof raw === 'function', 'formatScanResponse is exported');
    // Window 4 cases, now with the second model's agreement (window 5)
    const f = (r: any) => raw(r, { aiGuessConfirmed: true });
    const c = f(FIXTURES.countach);
    check(c.status === 'not_in_catalogue' && c.model === 'Countach' && c.make === 'Lamborghini', 'Countach: AI guess shown as not_in_catalogue', JSON.stringify({ s: c.status, m: c.model }));
    check(String(c.reason).startsWith('AI guess: Lamborghini Countach. Two AI models agreed'), 'Countach: reason says AI guess, two models agreed', c.reason);
    check(c.horsepower === 0 && c.top_speed_kmh === 0 && c.torque_nm === 0 && c.zero_to_hundred_seconds === 0 && c.production_years === 'Unknown', 'Countach: no specs invented');
    check(c.rarity === 'common' && c.collectible_eligible === false && c.in_catalogue === false && c.canonical_vehicle_id === null, 'Countach: Common, not collectible, no catalogue id');
    for (const k of ['unknownRaw', 'otherMake', 'uncertainText', 'tooLong']) {
      const o = f(FIXTURES[k]);
      check(o.status === 'uncertain' && o.model === null, `${k}: stays uncertain (make only)`, JSON.stringify({ s: o.status, m: o.model }));
    }
    const rej = f(FIXTURES.rejected);
    check(rej.status === 'rejected', 'rejected: unchanged', rej.status);
    const pm = f(FIXTURES.probableMakeOnly);
    check(pm.status === 'not_in_catalogue' && pm.model === 'Agera RS', 'probable make-only: AI guess (Agera RS)', JSON.stringify({ s: pm.status, m: pm.model }));
    const id = f(FIXTURES.identifiedCatalogue);
    check(id.status === 'identified' && id.model === 'Daytona SP3' && !/AI guess/.test(id.reason), 'catalogue car: unchanged identified result', JSON.stringify({ s: id.status, m: id.model }));
    const v2 = f(FIXTURES.v2Result);
    check(v2.status === 'uncertain' && v2.model === null, 'v2 result: unchanged', JSON.stringify({ s: v2.status, m: v2.model }));

    // Window 5: without the second model's agreement there is no AI guess (make only, as before window 4)
    for (const opts of [undefined, {}, { aiGuessConfirmed: false }]) {
      const tag = JSON.stringify(opts ?? null);
      const n = raw(FIXTURES.countach, opts);
      check(n.status === 'uncertain' && n.model === null && n.make === 'Lamborghini' && !/AI guess/.test(n.reason), `Countach unconfirmed ${tag}: make only`, JSON.stringify({ s: n.status, m: n.model }));
      const p = raw(FIXTURES.probableMakeOnly, opts);
      check(p.status !== 'not_in_catalogue' && p.model === null, `Agera RS unconfirmed ${tag}: no guess`, JSON.stringify({ s: p.status, m: p.model }));
      const i = raw(FIXTURES.identifiedCatalogue, opts);
      check(JSON.stringify(i) === JSON.stringify(f(FIXTURES.identifiedCatalogue)), `catalogue car ${tag}: same as confirmed`);
    }

    // Agreement rule, pairs from the 2026-11-27 benchmarks
    const agrees = (impl as any).secondOpinionAgrees as (mk: string, md: string, s: any) => boolean;
    check(typeof agrees === 'function', 'secondOpinionAgrees is exported');
    const yes: [string, string, any][] = [
      ['Ferrari', 'F40', { make: 'Ferrari', model: 'F40' }],
      ['Bugatti', 'Type 57', { make: 'Bugatti', model: 'Type 57 SC Atlantic' }],
      ['Lamborghini', 'Sian', { make: 'Lamborghini', model: 'Sián' }],
      ['Mercedes-Benz', 'AMG One', { make: 'Mercedes-AMG', model: 'AMG One' }],
      ['Aston Martin', 'One-77', { make: 'Aston Martin', model: 'One 77' }],
      ['Czinger', '21C', { make: 'Czinger', model: 'Czinger 21C' }],
      ['Porsche', '911', { make: 'porsche', model: '911' }],
    ];
    for (const [mk, md, s] of yes) check(agrees(mk, md, s) === true, `agree: ${mk} ${md} / ${s.make} ${s.model}`);
    const no: [string, string, any][] = [
      ['Ferrari', 'LaFerrari', { make: 'Ferrari', model: '812 Superfast' }],
      ['Bugatti', 'Chiron', { make: 'Bugatti', model: 'La Voiture Noire' }],
      ['Koenigsegg', 'Agera RS', { make: 'Pagani', model: 'Huayra' }],
      ['Koenigsegg', 'Agera RS', { make: 'Koenigsegg', model: 'Regera' }],
      ['Ferrari', 'F8 Tributo', { make: 'Ferrari', model: 'SF90' }],
      ['Ferrari', 'F40', { make: 'Ferrari', model: 'unknown' }],
      ['Ferrari', 'F40', { make: 'unknown', model: 'F40' }],
      ['Ferrari', 'F40', { make: 'Ferrari', model: '' }],
      ['Ferrari', 'F40', { make: 'Ferrari', model: 'Model Uncertain' }],
      ['Ferrari', 'F40', null],
      ['Ferrari', 'F', { make: 'Ferrari', model: 'F 12' }],
    ];
    for (const [mk, md, s] of no) check(agrees(mk, md, s) === false, `disagree: ${mk} ${md} / ${s ? `${s.make} ${s.model}` : 'null'}`);

    // Second-opinion call with a stub fetch (no network)
    const ask = (impl as any).askSecondOpinion as (img: string, o: any) => Promise<any>;
    check(typeof ask === 'function' && (impl as any).SECOND_OPINION_MODEL === '@cf/meta/llama-4-scout-17b-16e-instruct', 'askSecondOpinion and the Scout model id are exported');
    const IMG = 'data:image/jpeg;base64,' + 'A'.repeat(200);
    const TOKEN = 'tok_fixture_secret_123';
    const logs: string[] = [];
    const origLog = console.log, origWarn = console.warn, origErr = console.error;
    const capture = (...a: any[]) => logs.push(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '));
    let seen: { url: string; body: any; auth: string } | null = null;
    const reply = (status: number, body: any) => (async (url: string, init: any) => {
      seen = { url, body: JSON.parse(init.body), auth: init.headers.Authorization };
      return { ok: status >= 200 && status < 300, status, json: async () => (typeof body === 'function' ? body() : body) } as any;
    });
    const opts = (fetchImpl: any, extra: any = {}) => ({ accountId: 'acc_fixture', token: TOKEN, timeoutMs: 2000, fetchImpl, ...extra });
    console.log = console.warn = console.error = capture;
    let r1, r2, r3, r4, r5, r6, r7, hangMs = 0, calls = 0;
    try {
      r1 = await ask(IMG, opts(reply(200, { choices: [{ message: { content: 'Here: {"make":"Lamborghini","model":"Countach"}' } }] })));
      const s1: any = seen;
      r2 = await ask(IMG, opts(reply(200, { choices: [{ message: { content: { make: 'Ferrari', model: 'F40' } } }] })));
      r3 = await ask(IMG, opts(reply(500, { errors: ['boom'] })));
      r4 = await ask(IMG, opts(reply(200, { choices: [{ message: { content: 'not json at all' } }] })));
      r5 = await ask(IMG, opts(reply(200, () => { throw new Error('bad body'); })));
      const t0 = Date.now();
      r6 = await ask(IMG, opts((_u: string, init: any) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))), { timeoutMs: 150 }));
      hangMs = Date.now() - t0;
      r7 = await ask(IMG, { ...opts(async () => { calls++; return {} as any; }), token: '' });
      await ask(IMG, { ...opts(async () => { calls++; return {} as any; }), accountId: undefined });
      console.log = origLog; console.warn = origWarn; console.error = origErr;
      check(JSON.stringify(r1) === JSON.stringify({ make: 'Lamborghini', model: 'Countach' }), 'Scout text reply parsed', JSON.stringify(r1));
      check(!!s1 && s1.url.endsWith('/accounts/acc_fixture/ai/v1/chat/completions') && s1.body.model === '@cf/meta/llama-4-scout-17b-16e-instruct' && s1.auth === `Bearer ${TOKEN}`, 'request goes to the Scout model on Cloudflare');
      check(!!s1 && s1.body.messages[0].content[1].image_url.url === IMG && s1.body.max_tokens === 60, 'request carries the photo, max_tokens 60');
      check(!!s1 && !/countach|lamborghini/i.test(JSON.stringify(s1.body.messages[0].content[0])), "prompt does not contain the first model's guess");
      check(JSON.stringify(r2) === JSON.stringify({ make: 'Ferrari', model: 'F40' }), 'Scout object reply accepted', JSON.stringify(r2));
      check(r3 === null, 'HTTP 500 -> null');
      check(r4 === null, 'no JSON in reply -> null');
      check(r5 === null, 'unreadable body -> null');
      check(r6 === null && hangMs < 1000, `hang past the time limit -> null in ${hangMs} ms`);
      check(r7 === null && calls === 0, 'no credentials -> null, no request made');
      check(!logs.some(l => l.includes(TOKEN) || l.includes('AAAAAAAA')), 'nothing logged with the token or the photo', String(logs.length));
    } finally {
      console.log = origLog; console.warn = origWarn; console.error = origErr;
    }
  }
  console.log('\n== source and bundle give identical responses');
  for (const [k, fx] of Object.entries(FIXTURES)) {
    for (const o of [undefined, { aiGuessConfirmed: true }]) {
      const a = JSON.stringify(src.formatScanResponse(fx, o));
      const b = JSON.stringify((bundle as any).formatScanResponse(fx, o));
      check(a === b, `identical: ${k} ${o ? 'confirmed' : 'unconfirmed'}`, a === b ? '' : `\n      src ${a.slice(0, 200)}\n      bun ${b.slice(0, 200)}`);
    }
  }
  const pairs: [string, string, any][] = [['Ferrari', 'F40', { make: 'Ferrari', model: 'F40' }], ['Bugatti', 'Type 57', { make: 'Bugatti', model: 'Type 57 SC Atlantic' }], ['Ferrari', 'LaFerrari', { make: 'Ferrari', model: '812' }], ['Mercedes-Benz', 'AMG One', { make: 'Mercedes-AMG', model: 'Project One' }], ['X', 'Y', null]];
  for (const [mk, md, s] of pairs) {
    check(src.secondOpinionAgrees(mk, md, s) === (bundle as any).secondOpinionAgrees(mk, md, s), `identical agreement: ${mk} ${md}`);
  }
  console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
  process.exitCode = failed ? 1 : 0;
  setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref?.();
}
main().catch(e => { console.error(e); process.exitCode = 1; });
