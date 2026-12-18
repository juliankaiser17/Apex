// Builds the in-app art for Looks (animated profile banners and avatar decorations) from the sources in
// scripts/looks/source/: the Pro set generator (premium.mjs) and the free set (free-frame / free-banner .dc.html and
// free.css, the approved canvas files). Offline and deterministic. Writes, and the app commits:
//   src/features/looks/art/looks.generated.ts   per-item markup, the shared SVG defs
//   src/features/looks/art/looks.generated.css  the item styles, scoped under .lk-p (Pro) and .lk-f (free)
// Run: node scripts/looks/build-looks.mjs
//
// What it changes on the way:
// - every CSS selector is scoped (.lk-p / .lk-f) and every keyframe renamed (lkp- / lkf-), so nothing collides with
//   the app's own classes or Tailwind's keyframes (`pulse`, `spin`);
// - shared SVG ids (gradients, filters, car symbols) get an `lk-` prefix; ids that belong to one item instance get
//   the token __U__, which LookArt replaces with an id per rendered copy, so two copies never share a clip path;
// - each Pro decoration is split into the layers behind the avatar and the layers in front of it;
// - the preview pages' own rules (page, stage, placeholder avatar, still pose) are dropped: looks.css owns those.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { premium } from './source/premium.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const src = f => fs.readFileSync(path.join(here, 'source', f), 'utf8');
const outDir = path.join(repo, 'src/features/looks/art');

/* ---------------------------------------------------------------- ids */
const swapIds = (html, ids, to) => {
  for (const id of ids) {
    const n = to(id);
    html = html.split(`id="${id}"`).join(`id="${n}"`).split(`url(#${id})`).join(`url(#${n})`).split(`href="#${id}"`).join(`href="#${n}"`);
  }
  return html;
};
const idsIn = html => [...new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]))];

const defIds = idsIn(premium.defs);
const globalize = html => swapIds(html, defIds, id => `lk-${id}`);
const localize = html => { const own = idsIn(html).filter(id => !defIds.includes(id)); return swapIds(html, own, id => `lk-${id}-__U__`); };

/* ------------------------------------------------- top-level element split */
function topLevel(html) {
  const out = []; const re = /<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g; let depth = 0, start = -1, m;
  while ((m = re.exec(html))) {
    const [tag, close, , self] = m;
    if (depth === 0 && !close) start = m.index;
    if (close) depth--; else if (!self) depth++;
    if (depth === 0) out.push(html.slice(start, m.index + tag.length));
    if (depth < 0) throw new Error('unbalanced markup near ' + html.slice(m.index, m.index + 80));
  }
  if (depth !== 0) throw new Error('unbalanced markup');
  return out;
}
const isFront = el => /^<[^>]*\sclass="(?:[^"]*\s)?fr(?:\s[^"]*)?"/.test(el);

/* ----------------------------------------------------------------- CSS */
function scopeCss(css, { scope, kf, drop = [], map = {} }) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => m[1]);
  css = css.replace(/@keyframes\s+([\w-]+)/g, (_, n) => `@keyframes ${kf}${n}`);
  css = css.replace(/(animation(?:-name)?\s*:)([^;}]*)/g, (_, k, v) => k + v.replace(/[\w-]+/g, w => (names.includes(w) ? kf + w : w)));
  const rule = sel => {
    const parts = sel.split(',').map(s => s.trim()).filter(Boolean).filter(s => !drop.includes(s));
    return parts.map(s => (map[s] ? map[s] : `${scope} ${s}`)).join(',');
  };
  let i = 0, out = '';
  const block = (end) => {
    let res = '';
    while (i < end) {
      const open = css.indexOf('{', i);
      if (open < 0 || open >= end) { i = end; break; }
      const prelude = css.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (depth && j < css.length) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
      const body = css.slice(open + 1, j - 1);
      if (prelude.startsWith('@keyframes')) res += `${prelude}{${body.trim()}}\n`;
      else if (prelude.startsWith('@media')) { if (!/prefers-reduced-motion/.test(prelude)) { const save = i; i = open + 1; const inner = block(j - 1); i = save; res += `${prelude}{${inner}}\n`; } }
      else { const s = rule(prelude); if (s) res += `${s}{${body.trim()}}\n`; }
      i = j;
    }
    return res;
  };
  out = block(css.length);
  return out;
}

const proCss = scopeCss(premium.css, {
  scope: '.lk-p', kf: 'lkp-',
  drop: ['.pp', '.pp *', '.st', '.stw', '.stw>.st', '.av', '.bn', '.still *', '.rm .st *', '.rm .bn *'],
});
const freeCss = scopeCss(src('free.css').replace(/\.dark \{[^}]*\}/, '.dark { --cover: #1c1c1c; color: #f5f5f5; }'), {
  scope: '.lk-f', kf: 'lkf-',
  drop: ['.fx-av', '.still *', '.rm .fx-root *', '.rm .bn-root *'],
  map: { '.dark': ':root[data-theme="dark"] .lk-f' },
});

/* ---------------------------------------------------------------- items */
const PRO_FX = {}, PRO_BANNERS = {};
for (const d of premium.decos) {
  const els = topLevel(localize(globalize(d.html)));
  PRO_FX[d.id] = { back: els.filter(e => !isFront(e)).join(''), front: els.filter(isFront).join('') };
}
for (const b of premium.banners) PRO_BANNERS[b.id] = localize(globalize(b.html));

const blocks = html => { const m = {}; const re = /<sc-if value="\{\{(\w+)\}\}"[^>]*>([\s\S]*?)<\/sc-if>/g; let r; while ((r = re.exec(html))) m[r[1]] = r[2].trim().replace(/\n\s*/g, ''); return m; };
const fb = blocks(src('free-frame.dc.html')), bb = blocks(src('free-banner.dc.html'));
const FREE_FX_KEYS = { lap: 'isLap', tread: 'isTread', check: 'isCheck', finder: 'isFinder', orbit: 'isOrbit', sonar: 'isSonar', rev: 'isRedline', pin: 'isPin', apex: 'isApex' };
const FREE_BN_KEYS = { lanes: 'isLanes', flag: 'isFlag', contour: 'isContour', speed: 'isSpeed', lights: 'isLights', circuit: 'isCircuit', pinstripe: 'isPinstripe', apexline: 'isApexLine' };
const FREE_FX = {}, FREE_BANNERS = {};
for (const [id, k] of Object.entries(FREE_FX_KEYS)) { if (!fb[k]) throw new Error('free fx missing ' + k); FREE_FX[id] = localize(fb[k]); }
for (const [id, k] of Object.entries(FREE_BN_KEYS)) { if (!bb[k]) throw new Error('free banner missing ' + k); FREE_BANNERS[id] = localize(bb[k]); }

/* ---------------------------------------------------------------- checks */
const all = [...Object.values(PRO_FX).flatMap(v => [v.back, v.front]), ...Object.values(PRO_BANNERS), ...Object.values(FREE_FX), ...Object.values(FREE_BANNERS)];
for (const h of all) {
  if (/<script|\son\w+=|javascript:/i.test(h)) throw new Error('unexpected script in art');
  const bad = [...h.matchAll(/(?:url\(#|href="#)([^)"]+)/g)].map(m => m[1]).filter(id => !id.startsWith('lk-'));
  if (bad.length) throw new Error('unprefixed svg reference: ' + bad.join(', '));
}
const css = `/* generated by scripts/looks/build-looks.mjs from scripts/looks/source: do not edit */\n${proCss}${freeCss}`;
for (const m of css.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?\})\s*\}/g)) {
  const props = [...m[1].matchAll(/([a-z-]+)\s*:/g)].map(p => p[1]).filter(p => p !== 'animation-timing-function');
  const off = props.filter(p => p !== 'transform' && p !== 'opacity');
  if (off.length) throw new Error('keyframe animates ' + off.join(', '));
}

/* ---------------------------------------------------------------- write */
fs.mkdirSync(outDir, { recursive: true });
const ts = `// generated by scripts/looks/build-looks.mjs from scripts/looks/source: do not edit.
// Static art drawn in code for Apex (no user content). __U__ is replaced per rendered copy (LookArt).
/* eslint-disable */
export const LOOK_DEFS = ${JSON.stringify(globalize(premium.defs).replace(/\n\s*/g, ''))};
export const PRO_FX: Record<string, { back: string; front: string }> = ${JSON.stringify(PRO_FX)};
export const PRO_BANNERS: Record<string, string> = ${JSON.stringify(PRO_BANNERS)};
export const FREE_FX: Record<string, string> = ${JSON.stringify(FREE_FX)};
export const FREE_BANNERS: Record<string, string> = ${JSON.stringify(FREE_BANNERS)};
`;
fs.writeFileSync(path.join(outDir, 'looks.generated.ts'), ts);
fs.writeFileSync(path.join(outDir, 'looks.generated.css'), css);
console.log(`looks: ${Object.keys(PRO_FX).length} pro fx, ${Object.keys(PRO_BANNERS).length} pro banners, ${Object.keys(FREE_FX).length} free fx, ${Object.keys(FREE_BANNERS).length} free banners; ts ${ts.length} chars, css ${css.length} chars`);
