// Shared helpers for the Scanner AI protection tooling (Phase 0, UI migration).
// Reads the fenced ```protected / ```guard blocks from docs/ui-migration/PROTECTED_FILES.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SCRIPT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PROTECTED_MD = 'docs/ui-migration/PROTECTED_FILES.md';
export const CHECKSUMS_TXT = 'docs/ui-migration/PROTECTED_CHECKSUMS.txt';
export const BASELINE_MD = 'docs/ui-migration/BASELINE.md';

export function git(repo, args, opts = {}) {
  return execFileSync('git', ['-c', 'core.quotepath=off', ...args], {
    cwd: repo, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], ...opts,
  });
}

/** Parse one fenced block (```<name>) into a list of glob patterns. */
export function readBlock(repo, name) {
  const md = fs.readFileSync(path.join(repo, PROTECTED_MD), 'utf8').replace(/\r\n/g, '\n');
  const re = new RegExp('```' + name + '\\n([\\s\\S]*?)```', 'm');
  const m = md.match(re);
  if (!m) throw new Error(`No \`\`\`${name} block found in ${PROTECTED_MD}`);
  return m[1].split('\n').map(l => l.replace(/#.*$/, '').trim()).filter(Boolean);
}

export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else { re += '.*'; }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}

export function loadMatchers(repo = SCRIPT_REPO_ROOT) {
  const protectedGlobs = readBlock(repo, 'protected');
  const guardGlobs = readBlock(repo, 'guard');
  const p = protectedGlobs.map(globToRegExp);
  const g = guardGlobs.map(globToRegExp);
  return {
    protectedGlobs, guardGlobs,
    isProtected: rel => p.some(r => r.test(rel)),
    isGuard: rel => g.some(r => r.test(rel)),
    // a directory path is "protected" if any protected glob can match something beneath it
    dirTouchesProtected: rel => {
      const pre = rel.replace(/\/+$/, '') + '/';
      return protectedGlobs.some(gl => gl.startsWith(pre) || globToRegExp(gl).test(pre + 'x') ) ||
        p.some(r => r.test(rel));
    },
  };
}

export function readBaseline(repo = SCRIPT_REPO_ROOT) {
  const md = fs.readFileSync(path.join(repo, BASELINE_MD), 'utf8');
  const base = (md.match(/BASE_COMMIT:\s*`?([0-9a-f]{40})`?/) || [])[1];
  const guard = (md.match(/GUARD_COMMIT:\s*`?([0-9a-f]{40})`?/) || [])[1];
  if (!base) throw new Error(`BASE_COMMIT not found in ${BASELINE_MD}`);
  return { base, guard };
}

/** All files present in the working tree that git knows or would track (tracked + untracked, not ignored). */
export function listWorkingFiles(repo) {
  const out = git(repo, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  return [...new Set(out.split('\0').filter(Boolean))].filter(f => fs.existsSync(path.join(repo, f)));
}

/** SHA-256 of file content; text files (no NUL byte) are hashed with CRLF normalised to LF so core.autocrlf cannot cause false alarms. */
export function hashFile(abs) {
  let b = fs.readFileSync(abs);
  if (!b.includes(0)) b = Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
  return crypto.createHash('sha256').update(b).digest('hex');
}

/** Normalise a user/tool-supplied path to a repo-relative POSIX path, or null if outside the repo. */
export function toRepoRel(repo, p, cwd = repo) {
  if (!p) return null;
  let s = String(p).trim().replace(/^['"]|['"]$/g, '');
  s = s.replace(/\\/g, '/');
  // Git-Bash style /c/Dev/... -> C:/Dev/...
  const gb = s.match(/^\/([a-zA-Z])\/(.*)$/);
  if (gb) s = `${gb[1]}:/${gb[2]}`;
  const abs = path.resolve(cwd, s);
  const rel = path.relative(repo, abs).split(path.sep).join('/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel;
}
