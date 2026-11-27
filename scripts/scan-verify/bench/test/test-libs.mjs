// Offline tests for the recognition bench libraries and the provider-only harness (stub fetch only).
// Run: node --import ./scripts/ui-migration/no-network.mjs scripts/scan-verify/bench/test/test-libs.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { wilson, mcnemarExact, pairedMcnemar, holm, ece, bootstrapDiff, quantile, rng } from '../lib/stats.mjs';
import { scoreAnswer, normaliseAnswer, parseAnswer, makeMatches } from '../lib/score.mjs';
import { dhash, hamming, nearDuplicates, prepareImage, sha256 } from '../lib/hashes.mjs';
import { splitByIdentity, checkDisjoint } from '../lib/split.mjs';
import { summarise, agreement, vote, answersAgree, bySegment } from '../lib/metrics.mjs';
import { fitPolicy, evaluatePolicy } from '../lib/policy.mjs';
import { MODELS, EMBEDDERS, buildRequest, callModel, describeRequest, readResponse } from '../lib/adapters.mjs';
import { PROMPTS, verifyPrompt } from '../lib/prompts.mjs';
import { loadLabels, buildManifest, REPO } from '../lib/manifest.mjs';
import { runProvider, planRun, formatCheck } from '../run-provider.mjs';

let failed = 0, passed = 0;
const check = (ok, name, detail = '') => { if (ok) { passed++; console.log(`  PASS ${name}`); } else { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const near = (a, b, tol = 1e-3) => a !== null && Math.abs(a - b) <= tol;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-bench-test-'));

console.log('\n== stats');
{
  const w = wilson(5, 10);
  check(near(w.lo, 0.2366) && near(w.hi, 0.7634), 'Wilson 5/10 = 0.2366-0.7634', JSON.stringify(w));
  const z = wilson(0, 10);
  check(z.lo === 0 && near(z.hi, 0.2775), 'Wilson 0/10 upper 0.2775', JSON.stringify(z));
  const w41 = wilson(29, 41);
  check(near(w41.lo, 0.5560, 2e-3) && near(w41.hi, 0.8245, 2e-3), 'Wilson 29/41 about 0.556-0.824 (the earlier benchmark)', JSON.stringify(w41));
  check(wilson(0, 0).p === null, 'Wilson with n = 0 is null, not 0');
  check(near(mcnemarExact(0, 5).p, 0.0625), 'McNemar exact b=0 c=5 -> 0.0625');
  check(near(mcnemarExact(1, 9).p, 0.021484, 1e-5), 'McNemar exact b=1 c=9 -> 0.0215');
  check(mcnemarExact(3, 3).p === 1, 'McNemar symmetric -> 1');
  check(pairedMcnemar([true, true, false, false], [true, false, true, true]).b === 1 && pairedMcnemar([true, true, false, false], [true, false, true, true]).c === 2, 'paired McNemar counts discordant pairs');
  const h = holm([0.01, 0.04, 0.03]);
  check(near(h[0], 0.03) && near(h[1], 0.06) && near(h[2], 0.06), 'Holm adjustment', JSON.stringify(h));
  const e = ece([0.9, 0.9, 0.1, 0.1], [true, false, false, false]);
  check(near(e.ece, 0.25), 'ECE on a 4-point example = 0.25', String(e.ece));
  check(quantile([1, 2, 3, 4], 0.5) === 2.5 && quantile([1, 2, 3, 4, null], 0.95) !== null, 'quantile with interpolation, nulls ignored');
  const a = [1, 0, 1, 1, 0, 1].map(Boolean), b = [1, 0, 0, 1, 0, 0].map(Boolean);
  const acc = xs => xs.filter(Boolean).length / xs.length;
  const b1 = bootstrapDiff(a, b, acc, { B: 2000, seed: 7 }), b2 = bootstrapDiff(a, b, acc, { B: 2000, seed: 7 });
  check(b1.lo === b2.lo && b1.hi === b2.hi && near(b1.diff, 2 / 6), 'bootstrap is reproducible with a seed', JSON.stringify(b1));
  check(bootstrapDiff(a, a, acc, { B: 500 }).hi === 0, 'bootstrap of identical configs is 0');
  const r1 = rng(1), r2 = rng(1);
  check(r1() === r2() && r1() === r2(), 'seeded RNG repeats');
}

console.log('\n== scoring');
{
  const [roma] = loadLabels('scripts/scan-verify/labels-2026-11-27.json').filter(l => /roma/i.test(l.display || ''));
  check(roma && roma.make === 'ferrari' && roma.family === 'roma', 'v1 labels convert to v2 (Ferrari Roma)', JSON.stringify(roma));
  check(scoreAnswer(roma, { make: 'Ferrari', model: 'Roma' }).exact === true, 'right answer is exact');
  const s812 = scoreAnswer(roma, { make: 'Ferrari', model: '812 Superfast' });
  check(s812.make === true && s812.family === false, 'same make, wrong model: make only');
  const golf = { photo: 'g', expected: 'car', make: 'Volkswagen', family: 'Golf', generation: { code: 'Mk8', years: [2019, null] } };
  check(scoreAnswer(golf, { make: 'VW', model: 'Golf GTI' }).family === true, 'make alias VW = Volkswagen');
  check(scoreAnswer(golf, { make: 'VW', model: 'Golf', generation_or_variant: 'Mk8' }).generation === true, 'generation by code');
  check(scoreAnswer(golf, { make: 'VW', model: 'Golf', year_range: '2020-2023' }).generation === true, 'generation by year range inside');
  check(scoreAnswer(golf, { make: 'VW', model: 'Golf', year_range: '2013-2019' }).generation === false, 'one shared facelift year is not the generation');
  check(scoreAnswer(golf, { make: 'unknown', model: 'unknown' }).make === false, 'unknown is never right');
  const notCar = { photo: 'n', expected: 'not_car' };
  check(scoreAnswer(notCar, { make: 'unknown' }).correctAbstain === true, 'open set: abstaining on a toy is right');
  check(scoreAnswer(notCar, { make: 'Honda', model: 'Civic' }).falseIdentification === true, 'open set: naming a car on a toy is a false identification');
  check(scoreAnswer(notCar, { make: 'Fiat', is_car: false }).correctAbstain === true, 'open set: is_car false counts as abstaining');
  const p1 = normaliseAnswer({ is_car: true, retake: false, levels: { make: { value: 'Toyota', confidence: 0.95 }, family: { value: 'Corolla', confidence: 0.9 }, model: { value: 'Corolla Hatchback', confidence: 0.7 }, generation: { value: 'E210', confidence: 0.6 } }, year_range: '2019-2024', candidates: [{ make: 'Toyota', model: 'Corolla', generation: 'E210', confidence: 0.7 }, { make: 'Toyota', model: 'Auris', confidence: 0.2 }] });
  check(p1.make === 'Toyota' && /Corolla/.test(p1.model) && p1.generation_or_variant === 'E210' && p1.confidence === 0.7 && p1.candidates.length === 2, 'P1 hierarchical answer normalised', JSON.stringify(p1));
  const corolla = { photo: 'c', expected: 'car', make: 'Toyota', family: 'Corolla' };
  check(scoreAnswer(corolla, { make: 'Toyota', model: 'Auris', candidates: [{ make: 'Toyota', model: 'Corolla' }] }).top3 === true, 'top-3 counts a right second candidate');
  check(parseAnswer('Sure! {"make":"BMW","model":"M3"} hope this helps').model === 'M3' && parseAnswer({ make: 'x' }).make === 'x' && parseAnswer('no json') === null, 'parseAnswer: prose, object, none');
  check(makeMatches({ make: 'Mercedes-Benz' }, 'Mercedes-AMG', 'GT') === true, 'Mercedes-AMG counts as Mercedes-Benz');
}

console.log('\n== hashes, near-duplicates, split');
{
  const grad = await sharp({ create: { width: 320, height: 200, channels: 3, background: '#000' } }).composite([{ input: Buffer.from(`<svg width="320" height="200"><defs><linearGradient id="g"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><circle cx="90" cy="100" r="50" fill="#f00"/></svg>`) }]).png().toBuffer();
  const smaller = await sharp(grad).resize(160).jpeg({ quality: 70 }).toBuffer();
  const other = await sharp({ create: { width: 320, height: 200, channels: 3, background: '#000' } }).composite([{ input: Buffer.from(`<svg width="320" height="200"><rect width="320" height="200" fill="#000"/><rect x="0" y="0" width="40" height="200" fill="#fff"/><rect x="80" y="0" width="40" height="200" fill="#fff"/><rect x="160" y="0" width="40" height="200" fill="#fff"/><rect x="240" y="0" width="40" height="200" fill="#fff"/></svg>`) }]).png().toBuffer();
  const [h1, h2, h3] = [await dhash(grad), await dhash(smaller), await dhash(other)];
  check(hamming(h1, h2) <= 6, `resized re-encoded copy is a near-duplicate (distance ${hamming(h1, h2)})`);
  check(hamming(h1, h3) > 12, `different picture is not (distance ${hamming(h1, h3)})`);
  const dups = nearDuplicates([{ id: 'a', dhash: h1, set: 'dev' }, { id: 'b', dhash: h2, set: 'heldout' }, { id: 'c', dhash: h3, set: 'dev' }]);
  check(dups.length === 1 && dups[0].crossSet === true, 'near-duplicate across sets is flagged as leakage');
  fs.writeFileSync(path.join(tmp, 'img.png'), grad);
  const prep = await prepareImage(path.join(tmp, 'img.png'));
  const prep2 = await prepareImage(path.join(tmp, 'img.png'));
  check(prep.sha256Sent === prep2.sha256Sent && prep.sha256Sent === sha256(prep.bytes) && prep.dataUrl.startsWith('data:image/jpeg;base64,'), 'prepared bytes are deterministic and hashed');

  const labels = [];
  const ids = ['toyota|corolla|e210', 'honda|civic|11', 'vw|golf|mk8', 'ford|f-150|14', 'tesla|model-3|1', 'bmw|m3|g80', 'kia|ev6|1', 'ram|1500|dt', 'mazda|mx-5|nd'];
  ids.forEach((k, i) => { labels.push({ photo: `${i}a.jpg`, vehicle_key: k, category: i % 2 ? 'everyday' : 'sports', expected: 'car' }); labels.push({ photo: `${i}b.jpg`, vehicle_key: k, category: i % 2 ? 'everyday' : 'sports', expected: 'car' }); });
  labels.push({ photo: 'toy.jpg', expected: 'not_car', category: 'open' });
  const s1 = splitByIdentity(labels, { seed: 3, forceSet: { 'toyota|corolla|e210': 'dev' } });
  const s2 = splitByIdentity(labels, { seed: 3, forceSet: { 'toyota|corolla|e210': 'dev' } });
  check(s1.check.disjoint, 'split: no vehicle identity in both sets');
  check(ids.every((k, i) => s1.assignment[`${i}a.jpg`] === s1.assignment[`${i}b.jpg`]), 'split: both photos of a vehicle go to the same set');
  check(JSON.stringify(s1.assignment) === JSON.stringify(s2.assignment), 'split: same seed, same split');
  check(s1.assignment['0a.jpg'] === 'dev', 'split: forced identities stay where they are put');
  const held = Object.values(s1.assignment).filter(v => v === 'heldout').length;
  check(held > 0 && held < labels.length, `split: some photos held out (${held}/${labels.length})`);
  check(!checkDisjoint(labels, { ...s1.assignment, '1b.jpg': s1.assignment['1a.jpg'] === 'dev' ? 'heldout' : 'dev' }).disjoint, 'split check catches a leak');
}

console.log('\n== metrics, agreement, vote, policy');
{
  const L = (photo, extra = {}) => ({ photo, expected: 'car', make: 'Ferrari', family: 'F40', category: 'super', ...extra });
  const mk = (config, photo, answer, label = L(photo), ms = 1000, neurons = 30) => ({ config, photo, label, answer, score: scoreAnswer(label, answer), ms, neurons, promptTokens: 6500, outputTokens: 50, ok: true });
  const A = [mk('A', 'p1', { make: 'Ferrari', model: 'F40', confidence: 0.9 }), mk('A', 'p2', { make: 'Ferrari', model: 'F50', confidence: 0.4 }), mk('A', 'p3', { make: 'Ferrari', model: 'F40', confidence: 0.8 }), mk('A', 'toy', { make: 'Ferrari', model: 'F40', confidence: 0.3 }, { photo: 'toy', expected: 'not_car', category: 'open' })];
  const Bs = [mk('B', 'p1', { make: 'Ferrari', model: 'F40' }), mk('B', 'p2', { make: 'Ferrari', model: 'F50' }), mk('B', 'p3', { make: 'Ferrari', model: '288 GTO' }), mk('B', 'toy', { make: 'unknown' }, { photo: 'toy', expected: 'not_car', category: 'open' })];
  const C = [mk('C', 'p1', { make: 'Ferrari', model: 'F40' }), mk('C', 'p2', { make: 'Ferrari', model: 'Enzo' }), mk('C', 'p3', { make: 'Ferrari', model: 'F40 LM' }), mk('C', 'toy', { make: 'unknown' }, { photo: 'toy', expected: 'not_car', category: 'open' })];
  const sA = summarise(A);
  check(sA.nCar === 3 && sA.exact.k === 2 && sA.openFalseIdentification.k === 1, 'summary counts exact and open-set false identifications');
  check(sA.falseConfident.k === 2 && sA.falseConfident.n === 4, 'false confident = wrong shown (F50 + toy) over all photos', JSON.stringify(sA.falseConfident));
  check(sA.neurons.perCorrectExact === 60, 'cost per correct identification', String(sA.neurons.perCorrectExact));
  check(sA.latencyMs.p50 === 1000 && sA.coverage.k === 3, 'latency and coverage');
  const ag = agreement(A, Bs);
  check(ag.nPairs === 3 && ag.agreeRate.k === 2 && ag.bothWrongGivenAgree.k === 1, 'agreement: F50/F50 is agreement on a wrong answer', JSON.stringify(ag.agreeButWrong));
  check(ag.correctGivenAgree.k === 1 && ag.aCorrectGivenDisagree.k === 1, 'correctness given agreement and given disagreement are both reported');
  check(answersAgree({ make: 'Ferrari', model: 'F40' }, { make: 'Ferrari', model: 'F40 LM' }) && !answersAgree({ make: 'Ferrari', model: 'F40' }, { make: 'Porsche', model: 'F40' }), 'answersAgree: family containment, make must match');
  const v = vote([A, Bs, C], { need: 2 });
  check(v.find(r => r.photo === 'p1').score.exact && v.find(r => r.photo === 'p3').score.exact && v.find(r => r.photo === 'p2').answer.make === 'Ferrari', 'vote 2 of 3', JSON.stringify(v.map(r => r.answer.model)));
  check(v.find(r => r.photo === 'toy').score.correctAbstain === true && v[0].neurons === 90, 'vote: open set abstains, costs add up');
  const seg = bySegment(A);
  check(seg.category.super.n === 3 && seg.category.super.tooSmall === true, 'segments keep their n and flag small ones');
  const partner = new Map(Bs.map(r => [r.photo, r]));
  const fit = fitPolicy(A, { target: 0, partnerByPhoto: partner });
  check(fit && fit.counts.wrongShown === 0 && fit.counts.exactRight >= 1, 'policy meets a 0 % false confident target on dev', JSON.stringify(fit?.policy));
  const loose = evaluatePolicy({ tExact: 0, tBroader: 0.5, requireAgree: false, minMargin: null }, A);
  check(loose.counts.wrongShown === 2, 'a policy with no threshold shows the wrong ones');
}

console.log('\n== adapters and prompts');
{
  const settings = { max_tokens: 300, temperature: 0.1, seed: 42 };
  const args = { accountId: 'acc', prompt: 'hi', imageDataUrl: 'data:image/jpeg;base64,AAAA', settings };
  const r1 = buildRequest(MODELS.llama32, 'run-image', args);
  check(r1.endpoint.endsWith('/ai/run/@cf/meta/llama-3.2-11b-vision-instruct') && r1.body.image && r1.body.prompt === 'hi' && r1.body.seed === 42, 'run-image request (production shape)');
  const r2 = buildRequest(MODELS.gemma4, 'openai-image', args);
  check(r2.endpoint.endsWith('/ai/v1/chat/completions') && r2.body.model === '@cf/google/gemma-4-26b-a4b-it' && r2.body.messages[0].content[1].image_url.url === args.imageDataUrl, 'openai-image request');
  const r3 = buildRequest(MODELS.moondream, 'moondream-query', args);
  check(r3.body.task === 'query' && r3.body.question === 'hi' && r3.body.image, 'moondream query request');
  const r4 = buildRequest(EMBEDDERS.embgemma2, 'embed-messages', args);
  check(r4.body.messages[0].content[0].type === 'image_url' && !r4.body.prompt, 'embedding request carries the image only');
  const d = describeRequest(r1, { promptId: 'P0', promptText: 'hi' });
  check(!JSON.stringify(d).includes('AAAA') && d.endpoint.includes('accounts/<account>/') && d.promptSha256 === sha256('hi'), 'request description has no image bytes and no account id');
  check(readResponse('openai-image', { choices: [{ message: { content: 'x' } }], usage: { prompt_tokens: 3 } }).text === 'x' && readResponse('run-image', { result: { response: 'y' } }).text === 'y', 'responses read from both shapes');
  check(MODELS.mistral31.needsFormatCheck === true && EMBEDDERS.qwen3vlemb.unverified === true && EMBEDDERS.embgemma2.unverified === true, 'Mistral and both embedders are marked as not yet verified');

  const cred = { accountId: 'acc', token: 'tok_secret_123' };
  const seen = [];
  const stub = (responses) => async (url, init) => { seen.push({ url, auth: init.headers.Authorization }); const r = responses.shift(); return { ok: r.status < 300, status: r.status, json: async () => r.body }; };
  let res = await callModel(MODELS.gemma4, { fetchImpl: stub([{ status: 400, body: { errors: ['bad shape'] } }, { status: 200, body: { result: { response: '{"make":"Kia"}', usage: { prompt_tokens: 10 } } } }]), cred, prompt: 'p', imageDataUrl: args.imageDataUrl, settings });
  check(res.ok && res.shape === 'run-messages-image' && res.rejectedShapes.includes('openai-image'), 'rejected shape falls back once and is recorded', JSON.stringify({ ok: res.ok, shape: res.shape, rej: res.rejectedShapes }));
  res = await callModel(MODELS.llama32, { fetchImpl: stub([{ status: 503, body: {} }, { status: 200, body: { result: { response: 'ok' } } }]), cred, prompt: 'p', imageDataUrl: args.imageDataUrl, settings, retries: 1 });
  check(res.ok && res.retries === 1, 'a 503 is retried when retries = 1');
  res = await callModel(MODELS.llama32, { fetchImpl: stub([{ status: 503, body: {} }]), cred, prompt: 'p', imageDataUrl: args.imageDataUrl, settings });
  check(!res.ok && res.retries === 0, 'no retry by default');
  const t0 = Date.now();
  res = await callModel(MODELS.llama32, { fetchImpl: (_u, init) => new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))), cred, prompt: 'p', imageDataUrl: args.imageDataUrl, settings, timeoutMs: 100 });
  check(!res.ok && /timeout/.test(res.error) && Date.now() - t0 < 1000, 'timeout is recorded, not thrown');
  check(seen.every(s => s.auth === 'Bearer tok_secret_123') && !JSON.stringify(res).includes('tok_secret_123'), 'token only in the Authorization header, never in the record');

  const bench = fs.readFileSync(path.join(REPO, 'scripts/scan-verify/benchmark-open.mjs'), 'utf8');
  const m = bench.match(/const PROMPT = ('[\s\S]*?');\n/);
  const old = m ? Function(`return ${m[1]}`)() : null;
  check(old === PROMPTS.P0.text, 'P0 is byte-identical to the 2026-11-27 benchmark prompt');
  check(PROMPTS.P0.sha256 === sha256(PROMPTS.P0.text) && PROMPTS.P1.sha256 !== PROMPTS.P0.sha256, 'prompt hashes recorded');
  check(!/huracan|911|superleggera|650s/i.test(PROMPTS.P1.text), 'P1 has no example car names');
  const ab = verifyPrompt('Ferrari F40', 'Ferrari F50', 'AB'), ba = verifyPrompt('Ferrari F40', 'Ferrari F50', 'BA');
  check(ab.indexOf('F40') < ab.indexOf('F50') && ba.indexOf('F50') < ba.indexOf('F40'), 'verification prompt order is counterbalanced');
}

console.log('\n== provider harness (stub fetch, temp folder)');
{
  const folder = path.join(tmp, 'photos');
  fs.mkdirSync(folder);
  const img = await sharp({ create: { width: 400, height: 260, channels: 3, background: '#c33' } }).jpeg().toBuffer();
  for (const f of ['a.jpg', 'b.jpg', 'c.jpg', 'h.jpg']) fs.writeFileSync(path.join(folder, f), img);
  const labelsFile = path.join(tmp, 'labels.json');
  fs.writeFileSync(labelsFile, JSON.stringify({ photos: {
    'a.jpg': { schema: 'v2', expected: 'car', set: 'dev', make: 'Ferrari', family: 'F40', category: 'super' },
    'b.jpg': { schema: 'v2', expected: 'car', set: 'dev', make: 'Toyota', family: 'Corolla', category: 'everyday' },
    'c.jpg': { schema: 'v2', expected: 'not_car', set: 'dev', category: 'open' },
    'h.jpg': { schema: 'v2', expected: 'car', set: 'heldout', make: 'Kia', family: 'EV6', category: 'EV' },
    'missing.jpg': { schema: 'v2', expected: 'car', set: 'dev', make: 'X', family: 'Y' },
  } }));
  const base = { labels: [labelsFile], folders: [folder], models: ['llama32', 'gemma4'], prompts: ['P0'], set: 'dev', pilot: 0, cap: 3000, perModelCap: 0, resume: '', live: false, retries: 0, timeoutMs: 5000 };
  let calls = 0;
  const fetchImpl = async (url, init) => { calls++; JSON.parse(init.body); const isRun = url.includes('/run/'); const content = '{"make":"Ferrari","model":"F40","confidence":0.9}'; return { ok: true, status: 200, json: async () => (isRun ? { result: { response: content, usage: { prompt_tokens: 6400, completion_tokens: 20 } } } : { choices: [{ message: { content } }], usage: { prompt_tokens: 1800, completion_tokens: 20 } }) }; };
  const quiet = () => {};
  const before = fs.readdirSync(path.join(REPO, 'docs/ui-migration/test-runs')).length;
  const dry = await runProvider(base, { fetchImpl, log: quiet });
  check(dry.dryRun && calls === 0 && dry.plan.jobs.length === 6 && dry.plan.missing.length === 1, 'dry run: plans 3 photos x 2 models, sends nothing', JSON.stringify({ calls, jobs: dry.plan.jobs.length }));
  check(fs.readdirSync(path.join(REPO, 'docs/ui-migration/test-runs')).length === before, 'dry run writes nothing');
  const fc = await formatCheck(base, { fetchImpl, log: quiet });
  check(fc.dryRun && calls === 0, 'format check dry run sends nothing');
  let threw = false; try { planRun({ ...base, set: 'heldout' }); } catch { threw = true; }
  check(threw, 'held-out set refuses to run without --final-heldout');
  check(planRun({ ...base, set: 'heldout', finalHeldout: true }).jobs.length === 2, 'held-out runs with --final-heldout');
  const runDir = path.join(tmp, 'run1');
  fs.mkdirSync(runDir);
  const cred = { accountId: 'acc', token: 'tok_secret_456' };
  const live = await runProvider({ ...base, live: true, pilot: 2 }, { fetchImpl, cred, log: quiet, runDir });
  check(calls === 4 && live.rows.length === 4, 'live with stub fetch: pilot 2 photos x 2 models', String(calls));
  const manifest = JSON.parse(fs.readFileSync(path.join(runDir, 'manifest.json'), 'utf8'));
  const results = fs.readFileSync(path.join(runDir, 'results.json'), 'utf8');
  check(manifest.prompts.P0.sha256 === PROMPTS.P0.sha256 && manifest.configs.some(c => c.modelId === MODELS.gemma4.id) && Object.values(manifest.photos).every(p => /^[0-9a-f]{64}$/.test(p.sha256Sent) && /^[0-9a-f]{64}$/.test(p.sha256Source)), 'manifest: prompt hash, model ids, image hashes');
  check(manifest.harness && 'head' in manifest.harness && manifest.budget.used > 0, 'manifest: harness commit and neurons used');
  check(!results.includes('tok_secret_456') && !fs.readFileSync(path.join(runDir, 'manifest.json'), 'utf8').includes('tok_secret_456'), 'no token in results or manifest');
  const rowA = live.rows.find(r => r.photo === 'a.jpg' && r.model === 'llama32');
  check(rowA.score.exact === true && rowA.neuronsMeasured && rowA.request.promptSha256 === PROMPTS.P0.sha256 && rowA.imageSha256Sent, 'row: scored, measured neurons, hashes');
  check(live.rows.find(r => r.photo === 'b.jpg').score.make === false, 'row: wrong answer scored wrong');
  const resumed = await runProvider({ ...base, live: true, resume: runDir }, { fetchImpl, cred, log: quiet });
  check(calls === 6 && resumed.rows.length === 6, 'resume: only the missing photo x model rows are sent', String(calls));
  const capped = await runProvider({ ...base, live: true, cap: 40 }, { fetchImpl, cred, log: quiet, runDir: fs.mkdtempSync(path.join(tmp, 'cap-')) });
  check(capped.stopped && capped.rows.length < 6, 'cap stops before the estimate passes it', capped.stopped);
  const pm = await runProvider({ ...base, models: ['llama32', 'qwen38'], live: true, perModelCap: 300 }, { fetchImpl, cred, log: quiet, runDir: fs.mkdtempSync(path.join(tmp, 'pm-')) });
  check(pm.rows.filter(r => r.model === 'llama32').length === 3 && pm.rows.filter(r => r.model === 'qwen38').length === 0, 'per-model cap stops only the expensive model', JSON.stringify(pm.rows.map(r => r.model)));
  const m2 = buildManifest({ kind: 't', args: {}, configs: [], prompts: PROMPTS, photos: {}, budget: {} });
  check(m2.prompts.P1.sha256 === PROMPTS.P1.sha256 && m2.node === process.version, 'buildManifest');
}

console.log('\n== dataset preparation (offline)');
{
  const { prepareDataset } = await import('../prepare-dataset.mjs');
  const folder = path.join(tmp, 'ds');
  fs.mkdirSync(folder);
  const base = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#000' } }).composite([{ input: Buffer.from('<svg width="300" height="200"><rect width="150" height="200" fill="#fff"/><circle cx="220" cy="100" r="40" fill="#f00"/></svg>') }]).jpeg().toBuffer();
  const other = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#000' } }).composite([{ input: Buffer.from('<svg width="300" height="200"><rect width="40" height="200" fill="#fff"/><rect x="80" width="40" height="200" fill="#fff"/><rect x="160" width="40" height="200" fill="#fff"/><rect x="240" width="40" height="200" fill="#fff"/></svg>') }]).jpeg().toBuffer();
  fs.writeFileSync(path.join(folder, 'old1.jpg'), base);
  fs.writeFileSync(path.join(folder, 'new1.jpg'), await sharp(base).resize(200).jpeg({ quality: 60 }).toBuffer()); // a re-encoded twin of old1
  fs.writeFileSync(path.join(folder, 'new2.jpg'), other);
  fs.writeFileSync(path.join(folder, 'new3.jpg'), other); // exact duplicate file of new2
  const oldLabels = path.join(tmp, 'old.json');
  fs.writeFileSync(oldLabels, JSON.stringify({ photos: { 'old1.jpg': { make: ['ferrari'], model: ['f40'], label: 'Ferrari F40' } } }));
  const newLabels = path.join(tmp, 'new.json');
  const src = { url: 'https://commons.wikimedia.org/wiki/File:x.jpg', licence: 'CC0', author: 'x' };
  fs.writeFileSync(newLabels, JSON.stringify({ photos: {
    'new1.jpg': { schema: 'v2', expected: 'car', make: 'Ferrari', family: 'F40', category: 'super', region: 'EU', source: src },
    'new2.jpg': { schema: 'v2', expected: 'car', make: 'Kia', family: 'EV6', category: 'EV', region: 'other', source: src },
    'new3.jpg': { schema: 'v2', expected: 'car', make: 'Kia', family: 'EV6', category: 'EV', region: 'other', source: src },
  } }));
  const out = path.join(tmp, 'prepared.json');
  const r = await prepareDataset({ labelsFile: newLabels, folders: [folder], out, keepDev: [oldLabels], heldoutShare: 0.5 });
  check(r.split.check.disjoint && r.result.photos['new1.jpg'].set === 'dev', 'a new photo of a kept identity stays in dev (no leak)', JSON.stringify(r.split.assignment));
  check(r.result.photos['new2.jpg'].set === r.result.photos['new3.jpg'].set, 'same identity, same set');
  check(r.exactDups.length === 1 && r.dups.some(d => [d.a, d.b].sort().join() === 'new1.jpg,old1.jpg'), 'exact and near-duplicates found (re-encoded twin of an existing photo)', JSON.stringify(r.dups));
  check(/^[0-9a-f]{16}$/.test(r.result.photos['new2.jpg'].dhash) && r.result.split.seed === 20261127 && fs.existsSync(out), 'prepared labels carry hashes and the split seed');
}

console.log('\n== analyse (report tables from stored rows)');
{
  const { analyse, downgradeTable, retest } = await import('../analyze-results.mjs');
  const labels = ['p1', 'p2', 'p3', 'p4'].map(p => ({ photo: p, expected: 'car', make: 'Ferrari', family: 'F40', set: p === 'p4' ? 'heldout' : 'dev', category: 'super' }))
    .concat([{ photo: 'toy', expected: 'not_car', set: 'dev', category: 'open' }]);
  const row = (config, photo, make, model, confidence = 0.9) => ({ config, photo, answer: { make, model, confidence }, ms: 1000, neurons: 30, ok: true });
  const providerRows = [
    ...['p1', 'p2', 'p3', 'p4'].map(p => row('m1/P0', p, 'Ferrari', p === 'p2' ? 'F50' : 'F40', p === 'p2' ? 0.4 : 0.9)), row('m1/P0', 'toy', 'unknown', null),
    ...['p1', 'p2', 'p3', 'p4'].map(p => row('m2/P0', p, 'Ferrari', p === 'p3' ? 'Enzo' : 'F40')), row('m2/P0', 'toy', 'Fiat', '500'),
    ...['p1', 'p2', 'p3', 'p4'].map(p => row('m3/P0', p, 'Ferrari', 'F40')), row('m3/P0', 'toy', 'unknown', null),
    row('m1/P0', 'p1', null, null), // an earlier failed row for the same photo: the answered one must win
  ];
  const e2eRows = [
    { photo: 'p1', pass: 'a', httpStatus: 200, ms: 9000, neurons: 160, rawMain: { make: 'Ferrari', model: 'F40' }, final: { status: 'uncertain', make: 'Ferrari', model: null }, callKinds: ['main'] },
    { photo: 'p1', pass: 'b', httpStatus: 200, ms: 9000, neurons: 160, rawMain: { make: 'Ferrari', model: 'F40' }, final: { status: 'identified', make: 'Ferrari', model: 'F40' }, callKinds: ['main', 'pairwise'] },
    { photo: 'p2', pass: 'a', httpStatus: 200, ms: 9000, neurons: 160, rawMain: { make: 'Ferrari', model: 'F50' }, final: { status: 'identified', make: 'Ferrari', model: 'F40' }, callKinds: ['main', 'verify_a'] },
  ];
  const { out, markdown } = analyse({ labels, providerRows, e2eRows, partner: 'm3/P0', target: 0.25 });
  check(out.provider['m1/P0'].exact.k === 3 && out.provider['m1/P0'].nCar === 4, 'dedupe keeps the answered row (m1 3/4 exact)', JSON.stringify(out.provider['m1/P0'].exact));
  check(out.provider['m2/P0'].openFalseIdentification.k === 1, 'open-set false identification counted (Fiat 500 on a toy)');
  check(out.pairs.length === 3 && out.pairs.every(p => p.pHolm >= p.p), 'pairwise McNemar for 3 configs, Holm-adjusted');
  check(out.votes.length === 1 && out.votes[0].summary.exact.k === 4, 'vote of the top three');
  check(out.e2e['e2e:raw-main'] && out.downgrade.rawRightFinalMakeOnly === 1 && out.downgrade.rawWrongFinalRight === 1, 'e2e: raw vs final downgrade table', JSON.stringify(out.downgrade));
  check(retest(e2eRows).flips === 1 && retest(e2eRows).pairs === 1, 'test-retest flips counted');
  check(out.policy && out.policy.dev && out.policy.heldout && out.policy.heldout.counts.n === 1, 'policy fitted on dev, applied to held-out', JSON.stringify(out.policy?.dev?.policy));
  check(/## A\. Provider-only/.test(markdown) && /## B\. End-to-end/.test(markdown) && /too small to conclude/.test(markdown), 'report has separate provider and e2e sections and flags small segments');
  check(downgradeTable([], labels).n === 0, 'empty e2e input is handled');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} FAILED, ${passed} passed` : `\nALL PASSED (${passed})`);
process.exitCode = failed ? 1 : 0;
