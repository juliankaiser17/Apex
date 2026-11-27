/**
 * Protected window 4 (proposals/PROTECTED_WINDOW_4.md): offline test of the "AI guess" outcome in the scan response.
 * Runs the same fixtures through the TypeScript source (src/api/analyze.ts) and the hand-edited bundle
 * (api/analyze.js) and checks both behave identically. No network (run with the no-network preload), no credentials.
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
    const f = (impl as any).formatScanResponse as (r: any) => any;
    check(typeof f === 'function', 'formatScanResponse is exported');
    const c = f(FIXTURES.countach);
    check(c.status === 'not_in_catalogue' && c.model === 'Countach' && c.make === 'Lamborghini', 'Countach: AI guess shown as not_in_catalogue', JSON.stringify({ s: c.status, m: c.model }));
    check(/^AI guess: Lamborghini Countach\./.test(c.reason), 'Countach: reason says AI guess', c.reason);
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
  }
  console.log('\n== source and bundle give identical responses');
  for (const [k, fx] of Object.entries(FIXTURES)) {
    const a = JSON.stringify(src.formatScanResponse(fx));
    const b = JSON.stringify(bundle.formatScanResponse(fx));
    check(a === b, `identical: ${k}`, a === b ? '' : `\n      src ${a.slice(0, 200)}\n      bun ${b.slice(0, 200)}`);
  }
  console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
  process.exitCode = failed ? 1 : 0;
  setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref?.();
}
main().catch(e => { console.error(e); process.exitCode = 1; });
