// Offline test of harness B: the unmodified /api/analyze handler runs end to end against a FAKE Cloudflare.
// No network at all (no-network preload + the bench allowlist in fake mode). Proves the mock req / res, the
// Supabase stub, the call recorder and the raw-vs-final interpretation before any live run is approved.
// Run:
//   BENCH_E2E_FAKE=scripts/scan-verify/bench/test/fake-cloudflare.mjs node node_modules/tsx/dist/cli.mjs \
//     --import ./scripts/ui-migration/no-network.mjs --import ./scripts/scan-verify/bench/e2e/register.mjs \
//     scripts/scan-verify/bench/test/test-e2e-offline.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { runE2E } from '../run-e2e.mjs';
import { REPO } from '../lib/manifest.mjs';

let failed = 0, passed = 0;
const check = (ok, name, detail = '') => { if (ok) { passed++; console.log(`  PASS ${name}`); } else { failed++; console.log(`  FAIL ${name} ${detail}`); } };

const protectedFiles = ['src/api/analyze.ts', 'src/ai-engine', 'api'];
const diffBefore = execFileSync('git', ['diff', '--stat', '--', ...protectedFiles], { cwd: REPO, encoding: 'utf8' });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-e2e-test-'));
const folder = path.join(tmp, 'photos');
fs.mkdirSync(folder);
// A busy, colourful 900x560 JPEG (well above the handler's 1 KB minimum)
const noise = Buffer.alloc(900 * 560 * 3);
for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761 >>> 24) & 255;
fs.writeFileSync(path.join(folder, 'countach.jpg'), await sharp(noise, { raw: { width: 900, height: 560, channels: 3 } }).jpeg({ quality: 80 }).toBuffer());
fs.writeFileSync(path.join(folder, 'toy.jpg'), await sharp(noise, { raw: { width: 900, height: 560, channels: 3 } }).flip().jpeg({ quality: 80 }).toBuffer());
const labelsFile = path.join(tmp, 'labels.json');
fs.writeFileSync(labelsFile, JSON.stringify({ photos: {
  'countach.jpg': { schema: 'v2', expected: 'car', set: 'dev', make: 'Lamborghini', family: 'Countach', category: 'classic', in_catalogue: false },
} }));

const runDir = path.join(tmp, 'run');
fs.mkdirSync(runDir);
console.log('\n== handler end to end against fake Cloudflare');
const quiet = () => {};
const dry = await runE2E({ labels: [labelsFile], folders: [folder], set: 'dev', pilot: 0, cap: 3000, resume: '', paceMs: 0, pass: 't', live: false }, { log: quiet });
check(dry.dryRun === true && globalThis.__benchCalls.length === 0, 'dry run: nothing sent');

const out = await runE2E({ labels: [labelsFile], folders: [folder], set: 'dev', pilot: 0, cap: 3000, resume: '', paceMs: 0, pass: 't', live: false, fakeOk: true }, { log: quiet, runDir });
const row = out.rows[0];
console.log(`  (final status from the real pipeline: ${row?.final?.status} ${row?.final?.make} ${row?.final?.model ?? ''}; calls ${row?.callKinds?.join('+')})`);
check(row && row.httpStatus === 200 && !row.thrown, 'handler answered 200', JSON.stringify({ http: row?.httpStatus, thrown: row?.thrown, body: JSON.stringify(row?.response).slice(0, 300) }));
check(row.calls.length >= 1 && row.callKinds.includes('main'), 'the main identification call was recorded', JSON.stringify(row.callKinds));
check(row.calls.every(c => c.endpoint.startsWith('https://api.cloudflare.com/') && c.endpoint.includes('accounts/<account>/')), 'every call went to Cloudflare, account id redacted');
check(row.calls.every(c => c.image?.sha256?.length === 64 && c.promptSha256?.length === 64), 'every call has prompt and image hashes');
check(row.calls.find(c => c.kind === 'main').settings.max_tokens === 1024 && row.calls.find(c => c.kind === 'main').model === '@cf/meta/llama-3.2-11b-vision-instruct', 'main call: production model and max_tokens 1024');
check(row.rawMain?.make === 'Lamborghini' && row.rawMain?.model === 'Countach' && row.scoreRawMain.exact === true, 'raw main-call answer extracted and scored');
check(row.response?.make === 'Lamborghini', 'final response names the make');
check(['uncertain', 'not_in_catalogue', 'identified', 'probable'].includes(row.final.status), 'final status interpreted', row.final.status);
check(row.final.status !== 'not_in_catalogue' || row.callKinds.includes('second_opinion'), 'an AI guess is only returned after the window 5 second opinion');
check(row.supabaseCalls.includes('check_and_consume_rate_limit') && row.supabaseCalls.includes('consume_scan_quota'), 'Supabase stub served the rate limit and quota calls', JSON.stringify(row.supabaseCalls));
check((globalThis.__benchBlocked || []).length === 0, 'no network outside the fake was attempted', JSON.stringify(globalThis.__benchBlocked));
check(row.neurons > 0 && row.neuronsMeasured === true, 'neurons computed from the recorded token counts');
const resultsText = fs.readFileSync(path.join(runDir, 'results.json'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(runDir, 'manifest.json'), 'utf8'));
check(!resultsText.includes('bench-token') && !resultsText.includes('Bearer'), 'no token or Authorization header in the results');
check(manifest.kind === 'e2e' && manifest.mode === 'fake' && manifest.photos['countach.jpg']?.sha256Sent?.length === 64, 'manifest written (fake mode, image hash)');

let threw = false;
try { await runE2E({ labels: [labelsFile], folders: [folder], set: 'dev', pilot: 0, cap: 3000, resume: '', paceMs: 0, pass: 't', live: true }, { log: quiet, cred: { accountId: 'x', token: 'y' } }); } catch (e) { threw = /BENCH_E2E_MODE=live/.test(e.message); }
check(threw, '--live without BENCH_E2E_MODE=live is refused');

const diffAfter = execFileSync('git', ['diff', '--stat', '--', ...protectedFiles], { cwd: REPO, encoding: 'utf8' });
check(diffAfter === diffBefore, 'no protected scanner file changed');

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} FAILED, ${passed} passed` : `\nALL PASSED (${passed})`);
process.exitCode = failed ? 1 : 0;
setTimeout(() => process.exit(process.exitCode ?? 0), 50);
