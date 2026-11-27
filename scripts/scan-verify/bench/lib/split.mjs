// Vehicle-identity-aware dev / held-out split. All photos with the same vehicle_key (make + family + generation)
// go to the same set, so a held-out score never rewards memorising a photo's twin.
import { rng } from './stats.mjs';

export function vehicleKey(label) {
  if (label.vehicle_key) return label.vehicle_key;
  if ((label.expected || 'car') !== 'car') return `open:${label.photo}`;
  const k = [label.make, label.family, label.generation?.code || (label.generation?.years || []).join('-')]
    .map(s => String(s ?? '').toLowerCase().trim().replace(/\s+/g, '-')).join('|');
  return k;
}

/**
 * labels: array of v2 labels. Options:
 *   heldoutShare (0..1, default 1/3), seed, forceSet: { [vehicle_key]: 'dev' | 'heldout' } (e.g. the existing 41 stay dev),
 *   stratifyBy: label field (default 'category'), so each category gets about the same held-out share.
 * Returns { assignment: { [photo]: set }, groups, check } where check.disjoint must be true.
 */
export function splitByIdentity(labels, { heldoutShare = 1 / 3, seed = 20261127, forceSet = {}, stratifyBy = 'category' } = {}) {
  const groups = new Map();
  for (const l of labels) {
    const k = vehicleKey(l);
    if (!groups.has(k)) groups.set(k, { key: k, stratum: l[stratifyBy] ?? l.expected ?? 'other', photos: [] });
    groups.get(k).photos.push(l.photo);
  }
  const byStratum = new Map();
  for (const g of groups.values()) {
    if (!byStratum.has(g.stratum)) byStratum.set(g.stratum, []);
    byStratum.get(g.stratum).push(g);
  }
  const r = rng(seed);
  const groupSet = new Map();
  for (const [, gs] of [...byStratum.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])))) {
    const free = gs.filter(g => !forceSet[g.key]).sort((a, b) => a.key.localeCompare(b.key));
    for (const g of gs) if (forceSet[g.key]) groupSet.set(g.key, forceSet[g.key]);
    // Fisher-Yates with the seeded RNG, then take the first share as held-out
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
    const nHeld = Math.round(free.length * heldoutShare);
    free.forEach((g, i) => groupSet.set(g.key, i < nHeld ? 'heldout' : 'dev'));
  }
  const assignment = {};
  for (const g of groups.values()) for (const p of g.photos) assignment[p] = groupSet.get(g.key);
  return { assignment, groups: [...groups.values()].map(g => ({ ...g, set: groupSet.get(g.key) })), check: checkDisjoint(labels, assignment), seed };
}

/** True when no vehicle_key has photos in both sets. */
export function checkDisjoint(labels, assignment) {
  const seen = new Map();
  const leaks = [];
  for (const l of labels) {
    const k = vehicleKey(l);
    const s = assignment[l.photo] ?? l.set;
    if (seen.has(k) && seen.get(k) !== s) leaks.push(k);
    seen.set(k, s);
  }
  return { disjoint: leaks.length === 0, leaks: [...new Set(leaks)] };
}
