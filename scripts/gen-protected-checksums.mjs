#!/usr/bin/env node
// Writes docs/ui-migration/PROTECTED_CHECKSUMS.txt: SHA-256 of every protected file present in the
// working tree (tracked or untracked-but-not-ignored). Run once in Phase 0; re-verified by
// `npm run check:protected`. Regenerating it requires owner approval (it is a guard file).
// Usage: node scripts/gen-protected-checksums.mjs [--repo <dir>]
import fs from 'node:fs';
import path from 'node:path';
import { SCRIPT_REPO_ROOT, CHECKSUMS_TXT, loadMatchers, listWorkingFiles, hashFile, git } from './ui-migration/protected-lib.mjs';

const argv = process.argv.slice(2);
const repo = argv.includes('--repo') ? path.resolve(argv[argv.indexOf('--repo') + 1]) : SCRIPT_REPO_ROOT;
const { isProtected } = loadMatchers(repo);
const files = listWorkingFiles(repo).filter(isProtected).sort();
const head = git(repo, ['rev-parse', 'HEAD']).trim();
const lines = [
  `# SHA-256 of every protected file (text files hashed with CRLF->LF normalisation).`,
  `# Generated ${new Date().toISOString()} at HEAD ${head} by scripts/gen-protected-checksums.mjs`,
  `# Files: ${files.length}`,
  ...files.map(f => `${hashFile(path.join(repo, f))}  ${f}`),
];
fs.writeFileSync(path.join(repo, CHECKSUMS_TXT), lines.join('\n') + '\n');
console.log(`Wrote ${CHECKSUMS_TXT} with ${files.length} protected files.`);
