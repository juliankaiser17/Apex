#!/usr/bin/env node
// Fails (exit 1) if any Scanner AI protected path changed since the Phase 0 base commit.
// Checks, in order:
//   1. committed changes   git diff --name-status -M <BASE>...HEAD
//   2. uncommitted changes git diff --name-status -M HEAD   (staged + unstaged)
//   3. untracked files under protected or guard globs
//   4. guard tooling changed since GUARD_COMMIT (fails if guard files exist but GUARD_COMMIT is missing)
//   5. SHA-256 of every protected file vs docs/ui-migration/PROTECTED_CHECKSUMS.txt
// Usage: node scripts/check-protected-diff.mjs [--repo <dir>] [--base <hash>] [--no-checksums] [--quiet]
import fs from 'node:fs';
import path from 'node:path';
import {
  SCRIPT_REPO_ROOT, CHECKSUMS_TXT, BASELINE_MD, loadMatchers, readBaseline, listWorkingFiles, hashFile, git,
} from './ui-migration/protected-lib.mjs';

const argv = process.argv.slice(2);
const opt = n => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
const repo = opt('--repo') ? path.resolve(opt('--repo')) : SCRIPT_REPO_ROOT;
const quiet = argv.includes('--quiet');
const { isProtected, isGuard } = loadMatchers(repo);
const baseline = readBaseline(repo);
const base = opt('--base') || baseline.base;
const log = (...a) => { if (!quiet) console.log(...a); };

function parseNameStatusZ(out) {
  const parts = out.split('\0').filter(s => s !== '');
  const res = [];
  for (let i = 0; i < parts.length;) {
    const status = parts[i++];
    if (/^[RC]/.test(status)) res.push({ status, paths: [parts[i++], parts[i++]] });
    else res.push({ status, paths: [parts[i++]] });
  }
  return res;
}

const violations = [];
const add = (kind, status, p) => violations.push({ kind, status, path: p });

// 1 + 2
const committed = parseNameStatusZ(git(repo, ['diff', '--name-status', '-z', '-M', `${base}...HEAD`]));
const uncommitted = parseNameStatusZ(git(repo, ['diff', '--name-status', '-z', '-M', 'HEAD']));
for (const [kind, list] of [['committed', committed], ['uncommitted', uncommitted]])
  for (const e of list) for (const p of e.paths) if (isProtected(p)) add(kind, e.status, p);

// 3
const untracked = git(repo, ['ls-files', '-z', '--others', '--exclude-standard']).split('\0').filter(Boolean);
for (const p of untracked) {
  if (isProtected(p)) add('untracked', '??', p);
  else if (isGuard(p)) add('guard-tooling', '??', p); // a new file under a guard glob is not seen by the GUARD_COMMIT diff
}

// 4
if (baseline.guard) {
  const guardDiff = parseNameStatusZ(git(repo, ['diff', '--name-status', '-z', '-M', baseline.guard]));
  for (const e of guardDiff) for (const p of e.paths) if (isGuard(p)) add('guard-tooling', e.status, p);
} else {
  // guard files present but no GUARD_COMMIT: fail, so the guard cannot be switched off by deleting the record
  const guardFiles = listWorkingFiles(repo).filter(isGuard);
  if (guardFiles.length) add('guard-tooling', 'NO-GUARD_COMMIT', `${BASELINE_MD} (GUARD_COMMIT missing; ${guardFiles.length} guard files present)`);
  else log('note: no guard files and no GUARD_COMMIT; guard-tooling check skipped.');
}

// 5
let checksumSummary = 'skipped (--no-checksums)';
if (!argv.includes('--no-checksums')) {
  const manifestPath = path.join(repo, CHECKSUMS_TXT);
  if (!fs.existsSync(manifestPath)) { add('checksum', 'MISSING-MANIFEST', CHECKSUMS_TXT); checksumSummary = 'manifest missing'; }
  else {
    const manifest = new Map();
    for (const line of fs.readFileSync(manifestPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([0-9a-f]{64}) {2}(.+)$/);
      if (m) manifest.set(m[2], m[1]);
    }
    const present = new Set(listWorkingFiles(repo).filter(isProtected));
    let ok = 0;
    for (const [p, h] of manifest) {
      const abs = path.join(repo, p);
      if (!fs.existsSync(abs)) add('checksum', 'DELETED', p);
      else if (hashFile(abs) !== h) add('checksum', 'HASH-MISMATCH', p);
      else ok++;
    }
    for (const p of present) if (!manifest.has(p)) add('checksum', 'NOT-IN-MANIFEST', p);
    checksumSummary = `${ok}/${manifest.size} protected files match PROTECTED_CHECKSUMS.txt`;
  }
}

log(`check:protected  repo=${repo}`);
log(`  base=${base}  head=${git(repo, ['rev-parse', 'HEAD']).trim()}`);
log(`  committed changes: ${committed.length}, uncommitted: ${uncommitted.length}, untracked: ${untracked.length}`);
log(`  checksums: ${checksumSummary}`);
if (violations.length) {
  console.error(`\nPROTECTED PATHS CHANGED (${violations.length}). Revert them with: git checkout ${base} -- <path>`);
  for (const v of violations) console.error(`  [${v.kind}] ${v.status}\t${v.path}`);
  process.exit(1);
}
log('  OK: no protected path changed.');
