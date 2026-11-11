#!/usr/bin/env node
// Offline Scanner AI regression suite (npm run test:scanner).
// - strips AI/Supabase/provider credentials from the environment
// - preloads no-network.mjs so any non-local fetch/http/net call throws (and is counted)
// - runs every test even if an earlier one fails; records exit code, duration, PASS/FAIL line counts
// - with --compare <summary.json>, exits 1 if the pass/fail set differs from that baseline
// Usage: node scripts/ui-migration/run-scanner-tests.mjs [--out <dir>] [--compare <summary.json>]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCRIPT_REPO_ROOT as REPO } from './protected-lib.mjs';

export const SCANNER_TESTS = [
  'scripts/test_web_crypto.ts',
  'scripts/test_sha256_verification.ts',
  'scripts/test_cross_scan_independence.ts',
  'scripts/test_cloudflare_provider.ts',
  'src/ai-engine/evaluation/evaluate_accuracy.ts',
  'scripts/test_m4_csl_collapse_prevention.ts',
  'scripts/test_real_world_forensics_regression.ts',
  'scripts/test_registry_and_prompt_invariants.ts',
  'scripts/test_fine_grained_regression.ts',
  'scripts/test_empty_model_regression.ts',
  'scripts/test_targeted_release_matrix.ts',
  'scripts/test_candidate_coverage_audit.ts',
  'scripts/smoke_critical_cases.ts',
  'scripts/test_verified_specs_only.ts',
  'scripts/runTests.ts',
];

const argv = process.argv.slice(2);
const opt = n => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.resolve(REPO, opt('--out') || `docs/ui-migration/test-runs/scanner-${stamp}`);
fs.mkdirSync(outDir, { recursive: true });

const env = { ...process.env };
const stripped = [];
for (const k of Object.keys(env)) {
  if (/^(GEMINI_|CLOUDFLARE_|EMBEDDING_SERVICE|OPENAI|ANTHROPIC_API|SUPABASE_|VITE_SUPABASE|GOOGLE_|VERCEL_)/i.test(k)) {
    stripped.push(k); delete env[k];
  }
}
env.FORCE_COLOR = '0';
env.NO_COLOR = '1';

const tsxCli = path.join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const preload = 'file:///' + path.join(REPO, 'scripts', 'ui-migration', 'no-network.mjs').replace(/\\/g, '/');
const results = [];
for (const test of SCANNER_TESTS) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [tsxCli, '--import', preload, test], {
    cwd: REPO, env, encoding: 'utf8', timeout: 10 * 60 * 1000, maxBuffer: 64 * 1024 * 1024,
  });
  const ms = Date.now() - t0;
  const output = `${r.stdout || ''}${r.stderr ? '\n--- stderr ---\n' + r.stderr : ''}`;
  const name = path.basename(test).replace(/\.ts$/, '');
  fs.writeFileSync(path.join(outDir, `${name}.log`), output);
  const blockedNetwork = (output.match(/\[no-network\] BLOCKED/g) || []).length;
  const passLines = (output.match(/\b(PASS|PASSED)\b|✅|✓/g) || []).length;
  const failLines = (output.match(/\b(FAIL|FAILED)\b|❌|✗/g) || []).length;
  const exit = r.status ?? (r.signal ? `signal:${r.signal}` : 'error');
  results.push({ test, exit, pass: r.status === 0, ms, blockedNetwork, passLines, failLines, timedOut: r.error?.code === 'ETIMEDOUT' });
  console.log(`${r.status === 0 ? 'PASS' : 'FAIL'}  exit=${String(exit).padEnd(3)} ${String(ms).padStart(6)}ms  net-blocked=${blockedNetwork}  pass/fail lines=${passLines}/${failLines}  ${test}`);
}

const summary = {
  ranAt: new Date().toISOString(), node: process.version, strippedEnvVars: stripped,
  total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass).length, results,
};
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`\n${summary.passed}/${summary.total} scanner tests passed. Logs: ${path.relative(REPO, outDir)}`);
if (stripped.length) console.log(`Stripped env vars: ${stripped.join(', ')}`);

const cmp = opt('--compare');
if (cmp) {
  const base = JSON.parse(fs.readFileSync(path.resolve(REPO, cmp), 'utf8'));
  const diffs = [];
  for (const r of results) {
    const b = base.results.find(x => x.test === r.test);
    if (!b) { diffs.push(`${r.test}: not in baseline`); continue; }
    if (b.pass !== r.pass) diffs.push(`${r.test}: baseline ${b.pass ? 'PASS' : 'FAIL'} -> now ${r.pass ? 'PASS' : 'FAIL'}`);
    if (b.failLines !== r.failLines || b.passLines !== r.passLines)
      diffs.push(`${r.test}: PASS/FAIL line counts ${b.passLines}/${b.failLines} -> ${r.passLines}/${r.failLines}`);
  }
  for (const b of base.results) if (!results.find(r => r.test === b.test)) diffs.push(`${b.test}: missing (was in baseline)`);
  if (diffs.length) { console.error(`\nDIFFERS FROM BASELINE (${cmp}):\n  ${diffs.join('\n  ')}`); process.exit(1); }
  console.log(`Matches baseline ${cmp}.`);
  process.exit(0);
}
process.exit(summary.failed ? 1 : 0);
