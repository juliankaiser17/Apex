#!/usr/bin/env node
// Old-UI CSS isolation check (UI migration P1, DECISIONS D-P1-1).
// Compiles src/index.css with Tailwind twice, with and without the `@import "./ui/theme.css"` line, using the same
// class candidates, and fails (exit 1) if the import adds or changes anything other than `.apex-ui…` blocks.
// Offline: uses the installed Tailwind packages only; reads files, writes nothing.
// Usage: node scripts/ui-migration/check-css-isolation.mjs [--index <path to an index.css to check instead>]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const req = createRequire(path.join(repo, 'package.json'));
const { Scanner } = await import(pathToFileURL(req.resolve('@tailwindcss/oxide')).href);
const { compile } = await import(pathToFileURL(req.resolve('@tailwindcss/node')).href);

const candidates = [...new Set(new Scanner({ sources: [{ base: repo, pattern: '**/*', negated: false }] }).scan())];
const argv = process.argv.slice(2);
const indexPath = argv.includes('--index') ? path.resolve(argv[argv.indexOf('--index') + 1]) : path.join(repo, 'src', 'index.css');
const css = fs.readFileSync(indexPath, 'utf8');
const without = css.split(/\r?\n/).filter(l => !/@import\s+["'][^"']*theme\.css["']/.test(l)).join('\n');
if (without === css) {
  console.error(`check-css-isolation: no theme.css import in ${indexPath}`);
  process.exit(1);
}
const opts = { base: path.join(repo, 'src'), onDependency() {} };
// compare innermost rules (selector { declarations }); the :root theme block is compared per declaration
const parts = out => {
  const res = [];
  for (const raw of out.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) || []) {
    const r = raw.replace(/\s+/g, ' ').trim();
    const m = r.match(/^:root, :host \{([^}]*)\}$/);
    if (m) m[1].split(';').map(s => s.trim()).filter(Boolean).forEach(d => res.push(`:root ${d}`));
    else res.push(r);
  }
  return res;
};
const a = parts((await compile(css, opts)).build(candidates));
const b = parts((await compile(without, opts)).build(candidates));
const sa = new Set(a), sb = new Set(b);
const added = a.filter(r => !sb.has(r));
const removed = b.filter(r => !sa.has(r));
// allowed additions: .apex-ui blocks, `ui-` utilities (e.g. .bg-ui-accent, generated whenever a source or doc mentions
// one), and the matching `--*-ui-*` theme aliases on :root. None of these names exists in the old UI.
const allowed = r =>
  /^\.apex-ui[\s.[:{]/.test(r) ||
  /^:root --(color|font|radius)-ui-[\w-]+:/.test(r) ||
  /^\.([\w-]+:)*[\w-]*-ui-[\w-]+[\s{:]/.test(r.replace(/\\/g, ''));
const foreign = added.filter(r => !allowed(r));

console.log(`check-css-isolation: ${candidates.length} class candidates; the import adds ${added.length} block(s), removes ${removed.length}`);
for (const r of added) console.log(`  + ${r.slice(0, 120)}${r.length > 120 ? '…' : ''}`);
for (const r of removed) console.log(`  - ${r.slice(0, 120)}${r.length > 120 ? '…' : ''}`);
if (foreign.length || removed.length) {
  console.error(`FAIL: the new UI's theme import changes CSS outside .apex-ui (${foreign.length} added, ${removed.length} removed).`);
  process.exit(1);
}
console.log('OK: the import only adds .apex-ui blocks and ui- utilities/aliases; the old UI\'s CSS is unchanged.');
