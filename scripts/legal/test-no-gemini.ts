/**
 * Legal sprint A1 (docs/legal/PROGRAM_LOG.md): with GEMINI_API_KEY removed, no scanner path may reach Gemini
 * (Gemini API terms: no unpaid use for UK/EEA/CH users, none in services likely used by under-18s).
 * Offline: global fetch is replaced by a recorder; Cloudflare answers from a recorded response or fails on demand.
 * Read-only use of the protected scanner modules (imported, never changed).
 * Run: node node_modules/tsx/dist/cli.mjs scripts/legal/test-no-gemini.ts
 */
for (const k of Object.keys(process.env)) if (/^(GEMINI_|GOOGLE_|SUPABASE_|VITE_SUPABASE|VERCEL_)/.test(k)) delete process.env[k];
delete process.env.ALLOW_MOCK_FALLBACK;
delete process.env.VLM_FIRST_ENABLED;
process.env.VISION_PROVIDER = 'cloudflare';
process.env.CLOUDFLARE_ACCOUNT_ID = 'test-account-0000';
process.env.CLOUDFLARE_AUTH_TOKEN = 'test-token-0000000';

type Call = { host: string; url: string };
const calls: Call[] = [];
const allHosts = new Set<string>();
let cloudflareMode: 'ok' | 'fail' = 'ok';
const CF_OK = {
  success: true,
  result: {
    response: '```json\n' + JSON.stringify({
      status: 'identified', vehicle_present: true, rejection_reason: null,
      image_quality: { usable: true, score: 0.9, issues: [] }, viewpoint: 'front_3q',
      visual_evidence: { body_style: 'Coupe' }, make: 'Porsche', model: '911', generation: '992', variant: 'Carrera',
      year_range: '2019-2024', confidence: 0.9, candidates: [],
    }) + '\n```',
  },
};
globalThis.fetch = (async (input: any) => {
  const url = typeof input === 'string' ? input : input?.url ?? String(input);
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  calls.push({ host, url });
  allHosts.add(host);
  if (host.endsWith('cloudflare.com')) {
    return cloudflareMode === 'ok'
      ? new Response(JSON.stringify(CF_OK), { status: 200, headers: { 'content-type': 'application/json' } })
      : new Response(JSON.stringify({ success: false, errors: [{ code: 5000, message: 'FIXTURE outage' }] }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
  return new Response('{"error":"unexpected host in offline test"}', { status: 599 });
}) as typeof fetch;

let failed = 0;
const check = (ok: boolean, name: string, detail = '') => {
  if (ok) console.log(`  PASS ${name}`);
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
};
const geminiCalls = () => calls.filter(c => /generativelanguage|googleapis|aiplatform/.test(c.host));
const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';

async function main() {
  const { AIProviderRouter } = await import('../../src/ai-engine/providers/providerRouter');
  const { constrainedVlmAdjudicator } = await import('../../src/ai-engine/v2/stageC_constrainedAdjudicator');
  const { vlmFirstEngine } = await import('../../src/ai-engine/v2/vlmFirstEngine');

  console.log('1. v1 router (Cloudflare primary, no Gemini key)');
  const router = new AIProviderRouter();
  check((router as any).fallbackProvider?.name !== 'GeminiProvider', 'fallback is not Gemini', (router as any).fallbackProvider?.name);
  const req = { scanId: 'legal_a1_1', traceId: 'trc_legal_a1_1', imageDataUrl: IMG, candidates: [] } as any;
  cloudflareMode = 'ok'; calls.length = 0;
  const ok = await router.routeIdentification(req);
  check(calls.some(c => c.host.endsWith('cloudflare.com')), 'Cloudflare was called');
  check(geminiCalls().length === 0, 'no Gemini request (Cloudflare ok)', JSON.stringify(geminiCalls()));
  check(ok.success === true, 'Cloudflare answer returned as the result', JSON.stringify({ success: ok.success, err: (ok as any).errorType }));
  cloudflareMode = 'fail'; calls.length = 0;
  const bad = await new AIProviderRouter().routeIdentification({ ...req, scanId: 'legal_a1_2', traceId: 'trc_legal_a1_2' });
  check(geminiCalls().length === 0, 'no Gemini request (Cloudflare down)', JSON.stringify(geminiCalls()));
  check(bad.success === false, 'Cloudflare down → honest failure, no mock success', JSON.stringify({ success: bad.success, provider: (bad as any).providerUsed ?? (bad as any).provider }));

  console.log('2. v2 Stage C chain [cloudflare, gemini, retrieval_only]');
  const cands = [
    { canonicalId: 'porsche_911_992', make: 'Porsche', model: '911', generation: '992', variant: null, displayName: 'Porsche 911 (992)', similarityScore: 0.8, viewpointAlignment: 0.9, distinguishingFeatures: [] },
    { canonicalId: 'porsche_911_991', make: 'Porsche', model: '911', generation: '991', variant: null, displayName: 'Porsche 911 (991)', similarityScore: 0.78, viewpointAlignment: 0.9, distinguishingFeatures: [] },
  ];
  cloudflareMode = 'fail'; calls.length = 0;
  let stageC: any;
  try { stageC = await constrainedVlmAdjudicator.adjudicate({ candidates: cands, viewpoint: 'front_3q', imageDataUrl: IMG } as any); }
  catch (e) { stageC = { threw: String(e) }; }
  check(geminiCalls().length === 0, 'no Gemini request (Stage C, Cloudflare down)', JSON.stringify(geminiCalls()));
  check(stageC?.outcome !== 'successful_identification', 'Stage C does not invent an identification', JSON.stringify({ outcome: stageC?.outcome, threw: stageC?.threw }));

  console.log('3. vlm-first engine (Gemini-only path)');
  calls.length = 0;
  let vlm: any;
  try { vlm = await vlmFirstEngine.execute({ imageDataUrl: IMG, traceId: 'trc_legal_a1_3' }); } catch (e) { vlm = { threw: String(e) }; }
  check(geminiCalls().length === 0, 'no Gemini request (vlm-first, no key)', JSON.stringify(geminiCalls()));
  const status = vlm?.status ?? vlm?.identificationStatus ?? vlm?.threw;
  check(!/^identified/.test(String(status)), 'vlm-first ends uncertain / error, not identified', String(status));

  console.log(`hosts contacted in 1-3: ${[...allHosts].join(', ') || '(none)'}`);

  console.log('4. control: WITH a (fake) key the recorder does catch Gemini (proves the check can fail)');
  process.env.GEMINI_API_KEY = 'fake-key-for-control-only';
  calls.length = 0; cloudflareMode = 'fail';
  const ctl = new AIProviderRouter();
  await ctl.routeIdentification({ ...req, scanId: 'legal_a1_ctl', traceId: 'trc_legal_a1_ctl' }).catch(() => undefined);
  check((ctl as any).fallbackProvider?.name === 'GeminiProvider', 'control: fallback becomes Gemini when a key exists');
  check(geminiCalls().length > 0, 'control: the Gemini request is recorded', JSON.stringify(calls.map(c => c.host)));
  delete process.env.GEMINI_API_KEY;
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED: no Gemini request on any scanner path without GEMINI_API_KEY');
  process.exitCode = failed ? 1 : 0;
}
main().catch(e => { console.error(e); process.exitCode = 1; });
