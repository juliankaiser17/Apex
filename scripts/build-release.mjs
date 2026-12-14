#!/usr/bin/env node
/**
 * Android release web build (D58). The release flags come from the committed config/release-android.json, never from
 * an untracked file: they are set in the process environment, which Vite gives priority over .env / .env.local.
 * Then: tsc -b, vite build, the client-bundle audit, and the release config check on dist/. Any failure exits non-zero.
 *
 * Usage: npm run build:release      (then `npx cap sync android` and the signed bundle in the release shell)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config/release-android.json'), 'utf8'));
const env = { ...process.env };
for (const [k, v] of Object.entries(cfg)) if (k.startsWith('VITE_')) env[k] = String(v);

const run = (cmd, args) => {
  console.log(`\n[build-release] ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error(`[build-release] FAILED: ${cmd} ${args.join(' ')}`); process.exit(r.status || 1); }
};

run('npx', ['tsc', '-b']);
run('npx', ['vite', 'build']);
run('node', ['scripts/check-client-bundle.mjs']);
run('node', ['scripts/check-release-config.mjs', 'dist']);
console.log('\n[build-release] done: dist/ is the Android release web build. Next: npx cap sync android');
