#!/usr/bin/env node
// P1 token checks (brief §10, 4.1):
//  1. WCAG AA contrast for the text/background pairs the new UI uses (4.5:1 for normal text; 3:1 only where noted).
//  2. Drift: every value in src/ui/tokens.ts equals the variable in src/ui/theme.css / motion.css.
// Offline, reads only. Exit 1 on any failure. Usage: node scripts/ui-migration/check-contrast.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SCRIPT_REPO_ROOT as REPO } from './protected-lib.mjs';

const css = name => fs.readFileSync(path.join(REPO, 'src', 'ui', name), 'utf8');
const vars = (text, re = /\.apex-ui\s*\{([\s\S]*?)\n\}/) => {
  const block = text.match(re)?.[1] ?? '';
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
};
// Both themes (DECISIONS D49): light (`.apex-ui`, the default) and dark (`:root[data-theme="dark"] .apex-ui`).
const light = vars(css('theme.css'));
const dark = { ...light, ...vars(css('theme.css'), /:root\[data-theme="dark"\]\s*\.apex-ui\s*\{([\s\S]*?)\n\}/) };
const THEMES = [['light', light, '#ffffff'], ['dark', dark, '#000000']];
let theme = light;
let BASE = '#ffffff';
const motionVars = vars(css('motion.css'));
const tokens = await import(pathToFileURL(path.join(REPO, 'src', 'ui', 'tokens.ts')).href);

// ── colour maths ──
function parse(c) {
  c = c.trim();
  let m = c.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = c.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const p = m[1].split(',').map(s => parseFloat(s));
    return [p[0], p[1], p[2], p[3] ?? 1];
  }
  throw new Error(`cannot parse colour ${c}`);
}
const over = (fg, bg) => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
const lum = ([r, g, b]) => {
  const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (fgC, bgC, base = BASE) => {
  const bg = over(parse(bgC), parse(base));
  const fg = over(parse(fgC), bg);
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};
const v = name => theme[name] ?? (() => { throw new Error(`missing ${name} in theme.css`); })();

const pairs = [
  // [label, foreground var, background var, minimum, note]
  ['text on bg', '--text', '--bg', 4.5],
  ['text on surface', '--text', '--surface', 4.5],
  ['text on surface-raised', '--text', '--surface-raised', 4.5],
  ['muted on bg', '--text-muted', '--bg', 4.5],
  ['muted on surface', '--text-muted', '--surface', 4.5],
  ['muted on surface-raised', '--text-muted', '--surface-raised', 4.5],
  ['on-accent on accent (primary button)', '--on-accent', '--accent', 4.5],
  ['on-accent on success (button success)', '--on-accent', '--success', 4.5],
  ['on-accent on danger (button error)', '--on-accent', '--danger', 4.5],
  ['accent on bg (active tab, links)', '--accent', '--bg', 4.5],
  ['accent on surface', '--accent', '--surface', 4.5],
  ['danger on bg (Delete account)', '--danger', '--bg', 4.5],
  ['success on bg', '--success', '--bg', 4.5],
  ['warn on bg (Hard quests)', '--warn', '--bg', 4.5],
  ['streak pill text on pill', '--streak-pill-text', '--streak-pill-bg', 4.5],
  ['text on accent-soft (selected chip)', '--text', '--accent-soft', 4.5],
  ['text on segmented thumb', '--text', '--segmented-thumb', 4.5],
  ...['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'].map(t => [`${t} label on bg`, `--rarity-${t}`, '--bg', 4.5]),
  // non-text (WCAG 1.4.11, 3:1): what shows the switch state. On: the accent track against the page.
  // Off: the knob against the dark track. (Knob on the accent track is ~1.2:1, but that is not the state indicator.)
  ['switch on: accent track vs bg (non-text)', '--accent', '--bg', 3],
  ['switch off: knob vs off track (non-text)', '--text', '--switch-off', 3],
  ['radio selected ring vs bg (non-text)', '--accent', '--bg', 3],
  ['focus ring (accent) vs surface (non-text)', '--accent', '--surface', 3],
];

let fail = 0;
for (const [name, t, base] of THEMES) {
  theme = t;
  BASE = base;
  console.log(`Contrast (WCAG 2.x), ${name} theme:`);
  for (const [label, fg, bg, min, note] of pairs) {
    const r = ratio(v(fg), v(bg));
    const ok = r >= min;
    if (!ok) fail++;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  (min ${min})  ${label}${note ? `  [${note}]` : ''}`);
  }
}

console.log('\nDrift tokens.ts ↔ CSS:');
const norm = s => String(s).replace(/\s+/g, '').toLowerCase();
let drift = 0;
for (const [label, colors, rarity, t] of [['color', tokens.color, tokens.rarity, light], ['colorDark', tokens.colorDark, tokens.rarityDark, dark]]) {
  for (const [key, cssVar] of Object.entries(tokens.colorVar)) {
    const a = colors[key], b = t[cssVar];
    if (norm(a) !== norm(b)) { drift++; console.log(`  FAIL  ${label}.${key} = ${a}  vs  ${cssVar}: ${b}`); }
  }
  for (const [key, val] of Object.entries(rarity)) {
    if (norm(val) !== norm(t[`--rarity-${key}`])) { drift++; console.log(`  FAIL  ${label} rarity.${key} = ${val} vs ${t[`--rarity-${key}`]}`); }
  }
}
if (norm(tokens.highlight) !== norm(light['--highlight'])) { drift++; console.log('  FAIL  highlight'); }
for (const [key, cssVar] of Object.entries(tokens.durationVar)) {
  const a = `${tokens.motion.duration[key]}ms`, b = motionVars[cssVar];
  if (norm(a) !== norm(b)) { drift++; console.log(`  FAIL  motion.duration.${key} = ${a}  vs  ${cssVar}: ${b}`); }
}
for (const k of ['out', 'spring', 'in']) {
  if (norm(tokens.motion.ease[k]) !== norm(motionVars[`--ease-${k}`])) { drift++; console.log(`  FAIL  motion.ease.${k}`); }
}
console.log(drift ? `  ${drift} drifted value(s)` : `  OK: ${Object.keys(tokens.colorVar).length} colors, 6 rarity, ${Object.keys(tokens.durationVar).length} durations, 3 easings match`);

const total = fail + drift;
console.log(`\n${total ? 'FAIL' : 'OK'}: ${pairs.length * THEMES.length - fail}/${pairs.length * THEMES.length} contrast pairs pass (both themes); ${drift} drift.`);
process.exit(total ? 1 : 0);
