// Looks (DECISIONS D62): offline unit tests. No network, no browser, no Supabase.
// - the app's catalogue (src/features/looks/catalog.ts) matches the server's seed (2026-12-18_looks.sql) item by item;
// - goal progress maths; effectiveLook;
// - the generated art: every item has art, ids are per copy (__U__) or shared lk- ids, no script, every keyframe
//   animates only transform / opacity, and a rebuild gives the same files.
// Run: npm run test:looks
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LOOKS, effectiveLook, goalProgress, lookById, type LookFacts } from '../../src/features/looks/catalog';
import { backdropOf } from '../../src/features/looks/art/backdrop';
import { FREE_BANNERS, FREE_FX, LOOK_DEFS, PRO_BANNERS, PRO_FX } from '../../src/features/looks/art/looks.generated';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sql = fs.readFileSync(path.join(repo, 'docs/ui-migration/db/migrations/2026-12-18_looks.sql'), 'utf8');

// ---- catalogue vs server seed ----
const seed = new Map<string, { kind: string; set: string; tier: string; goal: unknown }>();
for (const m of sql.matchAll(/\('([a-z0-9]+)',\s*'(fx|banner)',\s*'(free|pro)',\s*'(\w+)',\s*'(\{[^']*\})',\s*\d+\)/g)) {
  seed.set(m[1], { kind: m[2], set: m[3], tier: m[4], goal: JSON.parse(m[5]) });
}
check('the server seeds 36 looks', seed.size === 36, String(seed.size));
check('the app lists 36 looks: 17 free, 19 Pro', LOOKS.length === 36 && LOOKS.filter(l => l.set === 'free').length === 17 && LOOKS.filter(l => l.set === 'pro').length === 19);
check('ids are unique', new Set(LOOKS.map(l => l.id)).size === LOOKS.length);
const mismatch = LOOKS.filter(l => {
  const s = seed.get(l.id);
  return !s || s.kind !== l.kind || s.set !== l.set || s.tier !== l.tier || JSON.stringify(s.goal) !== JSON.stringify(l.goal);
}).map(l => l.id);
check('every look has the same kind, set, tier and goal on both sides', mismatch.length === 0, mismatch.join(', '));
check('Pro looks have the pro goal, free looks never do', LOOKS.every(l => (l.set === 'pro') === (l.goal.kind === 'pro')));
check('the free Rev Needle and the Pro Redline are different items', lookById('rev')?.set === 'free' && lookById('redline')?.set === 'pro' && lookById('rev')?.name !== lookById('redline')?.name);

// ---- goal progress ----
const f = (o: Partial<LookFacts> = {}): LookFacts => ({ spots: 0, best: null, rank: null, friends: null, cities: 0, pro: false, ...o });
check('free goal is always met', goalProgress({ kind: 'free' }, f()).done);
check('spots: 24 of 25 not met, text shows progress', (() => { const g = goalProgress({ kind: 'spots', n: 25 }, f({ spots: 24 })); return !g.done && g.text === 'Spot 25 cars · 24 / 25'; })());
check('spots: over the goal caps at the target', (() => { const g = goalProgress({ kind: 'spots', n: 10 }, f({ spots: 40 })); return g.done && g.value === 10 && g.text.endsWith('10 / 10'); })());
check('rarity: legendary meets Epic and Legendary, not Mythic', goalProgress({ kind: 'rarity', tier: 'Epic' }, f({ best: 'legendary' })).done && goalProgress({ kind: 'rarity', tier: 'Legendary' }, f({ best: 'legendary' })).done && !goalProgress({ kind: 'rarity', tier: 'Mythic' }, f({ best: 'legendary' })).done);
check('rarity text: "an Epic", "a Mythic"', goalProgress({ kind: 'rarity', tier: 'Epic' }, f()).text === 'Spot an Epic car' && goalProgress({ kind: 'rarity', tier: 'Mythic' }, f()).text === 'Spot a Mythic car');
check('rank: Hunter meets Spotter and Hunter, not Tracker', goalProgress({ kind: 'rank', rank: 'Spotter' }, f({ rank: 'Hunter' })).done && goalProgress({ kind: 'rank', rank: 'Hunter' }, f({ rank: 'Hunter' })).done && !goalProgress({ kind: 'rank', rank: 'Tracker' }, f({ rank: 'Hunter' })).done);
check('rank: no rank yet is not met', !goalProgress({ kind: 'rank', rank: 'Spotter' }, f()).done);
check('friends: unknown count reads as 0', (() => { const g = goalProgress({ kind: 'friends', n: 5 }, f()); return !g.done && g.text === 'Add 5 friends · 0 / 5'; })());
check('cities: 3 of 3 met', goalProgress({ kind: 'cities', n: 3 }, f({ cities: 3 })).done);
check('pro goal follows Pro', goalProgress({ kind: 'pro' }, f({ pro: true })).done && !goalProgress({ kind: 'pro' }, f()).done);
check('effectiveLook: a Pro look needs Pro; wrong kind and unknown ids are none',
  effectiveLook('nightdrive', 'banner', true)?.id === 'nightdrive' && effectiveLook('nightdrive', 'banner', false) === null &&
  effectiveLook('nightdrive', 'fx', true) === null && effectiveLook('nope', 'banner', true) === null && effectiveLook('lanes', 'banner', false)?.id === 'lanes');

// ---- generated art ----
const art = (id: string, kind: string, set: string) =>
  set === 'pro' ? (kind === 'fx' ? (PRO_FX[id] ? PRO_FX[id].back + PRO_FX[id].front : '') : PRO_BANNERS[id]) : kind === 'fx' ? FREE_FX[id] : FREE_BANNERS[id];
const missing = LOOKS.filter(l => !art(l.id, l.kind, l.set)).map(l => l.id);
check('every look has art', missing.length === 0, missing.join(', '));
const all = [LOOK_DEFS, ...LOOKS.map(l => art(l.id, l.kind, l.set) ?? '')].join('');
check('no script, no event handler, no javascript: in the art', !/<script|\son[a-z]+=|javascript:/i.test(all));
const ids = [...all.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
check('every id is a shared lk- id or a per-copy id (__U__)', ids.every(id => id.startsWith('lk-')), ids.filter(id => !id.startsWith('lk-')).slice(0, 5).join(', '));
const defIds = new Set([...LOOK_DEFS.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
const itemIds = ids.filter(id => !defIds.has(id));
check('ids inside items are per copy', itemIds.every(id => id.includes('__U__')), itemIds.filter(id => !id.includes('__U__')).slice(0, 5).join(', '));
const refs = [...all.matchAll(/(?:url\(#|href="#)([^)"]+)/g)].map(m => m[1]);
const known = new Set(ids);
check('every url(#…) / href="#…" points at an id that exists', refs.every(r => known.has(r)), refs.filter(r => !known.has(r)).slice(0, 5).join(', '));
const css = fs.readFileSync(path.join(repo, 'src/features/looks/art/looks.generated.css'), 'utf8');
const bad: string[] = [];
for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)) {
  const props = [...m[2].matchAll(/([a-z-]+)\s*:/g)].map(p => p[1]).filter(p => p !== 'animation-timing-function');
  if (props.some(p => p !== 'transform' && p !== 'opacity')) bad.push(m[1]);
}
check('every generated keyframe animates only transform / opacity', bad.length === 0, bad.join(', '));
const body = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').replace(/@media[^{]+\{/g, '');
const selectors = [...body.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap(m => m[1].split(',').map(x => x.trim())).filter(Boolean);
const unscoped = selectors.filter(x => !/^(:root\[data-theme="dark"\] )?\.lk-[pf](\b|$)/.test(x));
check(`every generated selector is scoped to .lk-p / .lk-f (${selectors.length} selectors)`, selectors.length > 50 && unscoped.length === 0, unscoped.slice(0, 5).join(' | '));
check('every keyframe is renamed lkp- / lkf-', !/@keyframes (?!lk[pf]-)/.test(css));

const proBanners = LOOKS.filter(l => l.set === 'pro' && l.kind === 'banner');
const noBackdrop = proBanners.filter(l => !/^#[0-9a-f]{3,8}$/i.test(backdropOf(PRO_BANNERS[l.id]) ?? '')).map(l => l.id);
check(`every Pro banner gives a solid colour for the strip above it on a taller cover (${proBanners.length})`, proBanners.length === 9 && noBackdrop.length === 0, noBackdrop.join(', '));
check('backdrop: first stop of a linear gradient, outer stop of a radial one', backdropOf('<div class="full" style="background:linear-gradient(#111 0%,#222 50%)"></div>') === '#111' && backdropOf('<div class="full" style="background:radial-gradient(ellipse at 50% 40%,#0d1424 0,#05070d 75%)"></div>') === '#05070d' && backdropOf('<svg></svg>') === undefined);

// ---- rebuild is stable ----
const before = [fs.readFileSync(path.join(repo, 'src/features/looks/art/looks.generated.ts'), 'utf8'), css];
execFileSync(process.execPath, [path.join(repo, 'scripts/looks/build-looks.mjs')], { cwd: repo, stdio: 'ignore' });
const after = [fs.readFileSync(path.join(repo, 'src/features/looks/art/looks.generated.ts'), 'utf8'), fs.readFileSync(path.join(repo, 'src/features/looks/art/looks.generated.css'), 'utf8')];
check('a rebuild gives the same files (the committed art matches its sources)', before[0] === after[0] && before[1] === after[1]);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
