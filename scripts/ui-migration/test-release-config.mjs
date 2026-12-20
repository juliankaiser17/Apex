#!/usr/bin/env node
/**
 * D58 offline test of the release config check. Builds the web app into temporary folders with different settings
 * and checks that scripts/check-release-config.mjs passes only the release setup. No network; no keys printed.
 * Run: node scripts/ui-migration/test-release-config.mjs   (about a minute: four production builds)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkReleaseBundle } from '../check-release-config.mjs';

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config/release-android.json'), 'utf8'));
const release = Object.fromEntries(Object.entries(cfg).filter(([k]) => k.startsWith('VITE_')));
// Start every case from a clean environment: no VITE_* from the shell.
const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITE_')));

const cases = [
  { name: 'release config', env: release, expect: true },
  { name: 'release config with VITE_NEW_UI=false', env: { ...release, VITE_NEW_UI: 'false' }, expect: false, problem: /VITE_NEW_UI|tab list/ },
  { name: 'release config without Looks (VITE_LOOKS unset)', env: Object.fromEntries(Object.entries(release).filter(([k]) => k !== 'VITE_LOOKS')), expect: false, problem: /VITE_LOOKS/ },
  { name: 'release config with a test_ RevenueCat key', env: { ...release, VITE_REVENUECAT_ANDROID_KEY: 'test_0000000000000000000000000' }, expect: false, problem: /goog_/ },
  { name: 'plain build (only untracked .env files)', env: {}, expect: false, problem: /MONETIZATION|PRO_BILLING|RevenueCat|VITE_NEW_UI/ },
];

let failed = 0;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-release-check-'));
for (const [i, c] of cases.entries()) {
  const out = path.join(tmp, String(i));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'],
    { env: { ...base, ...c.env }, encoding: 'utf8', shell: process.platform === 'win32' });
  if (r.status !== 0) { failed++; console.log(`  FAIL ${c.name}: build failed\n${r.stderr}`); continue; }
  const res = checkReleaseBundle(out);
  const ok = res.ok === c.expect && (c.expect || res.problems.some(p => c.problem.test(p)));
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${c.name}: check ${res.ok ? 'passes' : 'fails'}${res.ok ? '' : ` (${res.problems.join('; ')})`}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} failed` : `\nall ${cases.length} passed`);
process.exit(failed ? 1 : 0);
