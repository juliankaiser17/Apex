/**
 * Window 6 golden and before/after measurement (offline, zero neurons). Replays the recorded 41-photo answers through the
 * handler under --root (the repo = baseline, or the scratch copy with window6.patch applied) and writes every full
 * response body, keyed by photo, to --out. Compare two outputs with --compare=<a.json>,<b.json>.
 *   BENCH_E2E_FAKE=scripts/scan-verify/replay-fake.mjs BENCH_STUB_RATELIMIT=off node node_modules/tsx/dist/cli.mjs \
 *     --import ./scripts/ui-migration/no-network.mjs --import ./scripts/scan-verify/bench/e2e/register.mjs \
 *     scripts/scan-verify/window6/golden.ts --root=<dir> --mode=off|shadow|on --out=<file.json>
 * Volatile fields (ids, timestamps, timings) are removed before comparing; the list is printed with the result.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO, loadLabels } from '../bench/lib/manifest.mjs';
import { prepareEnv } from '../bench/run-e2e.mjs';
import { scan } from '../replay.ts';

const argv = process.argv.slice(2);
const get = (k: string, d: string) => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
export const VOLATILE = new Set(['scan_id', 'trace_id', 'traceId', 'scanId', 'requestId', 'timestamp', 'created_at', 'analyzed_at', 'processing_time_ms', 'latency_ms', 'idempotency_key']);

export function strip(v: any): any {
  if (Array.isArray(v)) return v.map(strip);
  if (v && typeof v === 'object') {
    const o: any = {};
    for (const k of Object.keys(v).sort()) if (!VOLATILE.has(k)) o[k] = strip(v[k]);
    return o;
  }
  return v;
}

async function record() {
  const root = path.resolve(get('root', REPO));
  const mode = get('mode', 'off');
  const out = get('out', '');
  const fixtures = JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/scan-verify/fixtures/recorded-2026-11-27/answers.json'), 'utf8')).photos;
  const labels = [...loadLabels('scripts/scan-verify/labels-2026-11-27.json'), ...loadLabels('scripts/scan-verify/labels-rare-2026-11-27.json')];
  prepareEnv({ live: false, cred: null });
  if (mode === 'off') delete process.env.SCANNER_DECISION_V6; else process.env.SCANNER_DECISION_V6 = mode;
  const handler = (await import(pathToFileURL(path.join(root, 'src/api/analyze.ts')).href)).default;
  const bodies: Record<string, any> = {};
  const traces: Record<string, any[]> = {};
  for (const [idx, label] of labels.entries()) {
    const fx = fixtures[label.photo] || {};
    const cur = { llama: fx.llama32 || { make: 'unknown', model: 'unknown' }, scout: fx.scout || null, verify: 'echo', pairwise: 'raw', observations: null };
    const r = await scan(handler, label.photo, idx, 2, cur, true);
    bodies[label.photo] = { http: r.http, body: strip(r.body) };
    traces[label.photo] = r.logs.filter(l => l.includes('decision_v6'));
  }
  fs.writeFileSync(out, JSON.stringify({ root, mode, bodies, traces }, null, 1));
  console.log(`wrote ${out}: ${Object.keys(bodies).length} responses, ${Object.values(traces).filter(t => t.length).length} with a decision_v6 log line`);
}

function compare() {
  const [a, b] = get('compare', '').split(',');
  const A = JSON.parse(fs.readFileSync(a, 'utf8')), B = JSON.parse(fs.readFileSync(b, 'utf8'));
  const diffs: string[] = [];
  for (const k of Object.keys(A.bodies)) {
    const x = JSON.stringify(A.bodies[k]), y = JSON.stringify(B.bodies[k]);
    if (x !== y) diffs.push(k);
  }
  console.log(`${path.basename(a)} vs ${path.basename(b)}: ${Object.keys(A.bodies).length} photos, ${diffs.length} differ${diffs.length ? `: ${diffs.slice(0, 50).join(' | ')}` : ''}`);
  console.log(`volatile fields ignored: ${[...VOLATILE].join(', ')}`);
  process.exitCode = 0;
}

(get('compare', '') ? Promise.resolve(compare()) : record()).then(() => setTimeout(() => process.exit(process.exitCode ?? 0), 50)).catch(e => { console.error(e); process.exit(1); });
