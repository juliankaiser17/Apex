/**
 * Looks (DECISIONS D62): animated profile banners and avatar decorations. The catalogue: every item, its tier, its set
 * and how it is earned. Pure. The server holds the same list (cosmetic_items in 2026-12-18_looks.sql) and decides;
 * this copy only drives the picker and its progress lines, so the two must keep the same ids and goals
 * (scripts/ui-migration/test-looks.ts compares them).
 *
 * - Free set (D49 line art): earned from facts the server can check: spots, the rarest card found, rank, accepted
 *   friends, cities spotted in. Kept for good once earned.
 * - Pro set: included with Apex Pro while subscribed (owner, 2026-12-18). Cosmetic only (C0: Pro never buys rank).
 */
import type { RankName } from '../../types/dbUpdate1';
import { RANK_NAMES } from '../rank/rankMath';

export type LookKind = 'fx' | 'banner';
export type LookSet = 'free' | 'pro';
export type LookTier = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';
export type RarityGoal = 'Epic' | 'Legendary' | 'Mythic';
export type LookGoal =
  | { kind: 'free' }
  | { kind: 'pro' }
  | { kind: 'spots'; n: number }
  | { kind: 'rarity'; tier: RarityGoal }
  | { kind: 'rank'; rank: RankName }
  | { kind: 'friends'; n: number }
  | { kind: 'cities'; n: number };
export type Look = { id: string; kind: LookKind; set: LookSet; tier: LookTier; name: string; desc: string; goal: LookGoal };

const free = (id: string, kind: LookKind, tier: LookTier, name: string, desc: string, goal: LookGoal): Look => ({ id, kind, set: 'free', tier, name, desc, goal });
const pro = (id: string, kind: LookKind, tier: LookTier, name: string, desc: string): Look => ({ id, kind, set: 'pro', tier, name, desc, goal: { kind: 'pro' } });

export const LOOKS: readonly Look[] = [
  // free avatar effects
  free('lap', 'fx', 'Common', 'Lap', 'One short arc laps the ring.', { kind: 'free' }),
  free('tread', 'fx', 'Uncommon', 'Tread', 'A tyre-tread ring turns slowly.', { kind: 'spots', n: 10 }),
  free('check', 'fx', 'Uncommon', 'Chequered', 'A chequered ring turns slowly.', { kind: 'rank', rank: 'Spotter' }),
  free('finder', 'fx', 'Rare', 'Viewfinder', 'Scanner corners breathe in and out.', { kind: 'spots', n: 50 }),
  free('orbit', 'fx', 'Rare', 'Orbit', 'One dot circles your avatar.', { kind: 'rarity', tier: 'Epic' }),
  free('sonar', 'fx', 'Epic', 'Sonar', 'Two rings ripple out and fade.', { kind: 'friends', n: 5 }),
  free('rev', 'fx', 'Epic', 'Rev Needle', 'A rev needle sweeps to the yellow redline.', { kind: 'rank', rank: 'Tracker' }),
  free('pin', 'fx', 'Legendary', 'Pinstripe', 'A gold arc and diamond turn slowly.', { kind: 'rarity', tier: 'Legendary' }),
  free('apex', 'fx', 'Mythic', 'Apex', 'Three yellow arcs turn against a dotted ring.', { kind: 'rarity', tier: 'Mythic' }),
  // free banners
  free('lanes', 'banner', 'Common', 'Lane lines', 'The centre line streams past.', { kind: 'free' }),
  free('flag', 'banner', 'Uncommon', 'Chequered flag', 'A chequered band drifts sideways.', { kind: 'spots', n: 25 }),
  free('contour', 'banner', 'Rare', 'Contours', 'Contour lines drift slowly.', { kind: 'cities', n: 3 }),
  free('speed', 'banner', 'Rare', 'Speed lines', 'Three layers of streaks at three speeds.', { kind: 'spots', n: 100 }),
  free('lights', 'banner', 'Epic', 'Start lights', 'Five lights come on one by one, then go out.', { kind: 'rank', rank: 'Hunter' }),
  free('circuit', 'banner', 'Epic', 'Circuit', 'A car laps an oval track.', { kind: 'rank', rank: 'Ace' }),
  free('pinstripe', 'banner', 'Legendary', 'Gold pinstripe', 'Fine gold stripes drift slowly.', { kind: 'rarity', tier: 'Legendary' }),
  free('apexline', 'banner', 'Mythic', 'Apex line', 'A car takes the racing line past the yellow apex.', { kind: 'rarity', tier: 'Mythic' }),
  // Pro avatar decorations
  pro('drift', 'fx', 'Legendary', 'Drift King', 'A red pop-up-light coupe drifts laps round you, smoke and tyre marks behind it.'),
  pro('nitro', 'fx', 'Mythic', 'Nitro', 'A ring of fire with a blue nitrous core, embers flying off the top.'),
  pro('turbo', 'fx', 'Epic', 'Turbo', 'A turbo spools up behind you: blue boost glow and a blow-off puff.'),
  pro('pursuit', 'fx', 'Epic', 'Pursuit', 'A light bar on your head: red and blue flashes, beacon beams sweeping.'),
  pro('podium', 'fx', 'Legendary', 'Podium', 'P1: you on the top step in a full gold laurel, confetti falling.'),
  pro('holo', 'fx', 'Mythic', 'Holo Card', 'You as a Mythic Apex card: it tilts, the holo foil shifts, glare and sparkles run over it.'),
  pro('premiere', 'fx', 'Epic', 'Premiere', 'A car-reveal night: spotlights sweep, city lights twinkle, camera flashes pop.'),
  pro('aura', 'fx', 'Mythic', 'Apex Aura', 'Gold rays turn behind a foil ring, sparks orbit, the Apex chevron floats on top.'),
  pro('wheelman', 'fx', 'Legendary', 'Wheelman', 'A 70s wood-rim racing wheel turns in your hands. You are the horn.'),
  pro('redline', 'fx', 'Epic', 'Redline', 'You sit in an 80s tachometer: the needle revs to the redline, the shift light flashes.'),
  // Pro banners
  pro('highway', 'banner', 'Epic', 'Midnight Highway', 'An 80s wedge heads out of the city at night, exhausts popping.'),
  pro('synthwave', 'banner', 'Legendary', 'Synthwave Drift', 'Outrun sunset: a black wedge with a neon edge slides over a racing grid.'),
  pro('nightdrive', 'banner', 'Mythic', 'Night Drive', 'From the driver’s seat: orange gauges, a cassette playing, fuzzy dice swinging.'),
  pro('digidash', 'banner', 'Legendary', 'Digital Dash', 'An 80s fluorescent dashboard: the tacho sweeps, the boost climbs, the tape plays.'),
  pro('launch', 'banner', 'Epic', 'Launch Control', 'Five red lights. Lights out: the pop-ups flip up and the coupe launches.'),
  pro('burnout', 'banner', 'Legendary', 'Burnout', 'A red 70s fastback lights up its rear tyre; smoke rolls over the banner.'),
  pro('rain', 'banner', 'Epic', 'Rain Run', 'A stainless gullwing through neon city rain, streetlights flying past.'),
  pro('golden', 'banner', 'Legendary', 'Golden Hour', 'A cream rear-engine classic cruises the coast road at sunset.'),
  pro('ascension', 'banner', 'Mythic', 'Apex Ascension', 'Gold rays turn behind a gold-lined wedge on gold mesh wheels.'),
];

const BY_ID = new Map(LOOKS.map(l => [l.id, l]));
export const lookById = (id: string | null | undefined): Look | null => (id ? BY_ID.get(id) ?? null : null);

/** Facts the picker shows progress from. The server checks its own copy of these when you claim or equip. */
export type LookFacts = {
  spots: number;
  /** best rarity found, lower case as tierOf() gives it ('mythic', 'legendary', …), null with no cards */
  best: string | null;
  rank: RankName | null;
  /** accepted friends, null while unknown */
  friends: number | null;
  cities: number;
  pro: boolean;
};

const RARITY_RANK: Record<string, number> = { common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5, mythic: 6 };

export type GoalProgress = { done: boolean; value: number; target: number; text: string };

/** How far the facts are from a goal, and the line the picker shows ("12 / 25 spots", "Spot a Legendary car"). */
export function goalProgress(goal: LookGoal, f: LookFacts): GoalProgress {
  switch (goal.kind) {
    case 'free':
      return { done: true, value: 1, target: 1, text: 'Free for everyone' };
    case 'pro':
      return { done: f.pro, value: f.pro ? 1 : 0, target: 1, text: 'Included with Apex Pro' };
    case 'spots':
      return { done: f.spots >= goal.n, value: Math.min(f.spots, goal.n), target: goal.n, text: `Spot ${goal.n} cars · ${Math.min(f.spots, goal.n)} / ${goal.n}` };
    case 'rarity': {
      const done = (RARITY_RANK[f.best ?? ''] ?? 0) >= RARITY_RANK[goal.tier.toLowerCase()];
      return { done, value: done ? 1 : 0, target: 1, text: `Spot ${goal.tier === 'Epic' ? 'an' : 'a'} ${goal.tier} car` };
    }
    case 'rank': {
      const have = f.rank ? RANK_NAMES.indexOf(f.rank) : -1, need = RANK_NAMES.indexOf(goal.rank);
      return { done: have >= need, value: Math.max(0, have + 1), target: need + 1, text: `Reach ${goal.rank} rank` };
    }
    case 'friends': {
      const n = f.friends ?? 0;
      return { done: n >= goal.n, value: Math.min(n, goal.n), target: goal.n, text: `Add ${goal.n} friends · ${Math.min(n, goal.n)} / ${goal.n}` };
    }
    case 'cities':
      return { done: f.cities >= goal.n, value: Math.min(f.cities, goal.n), target: goal.n, text: `Spot cars in ${goal.n} cities · ${Math.min(f.cities, goal.n)} / ${goal.n}` };
  }
}

/** The look a profile may really show: a Pro look only while that user has Pro; unknown ids show nothing. */
export function effectiveLook(id: string | null | undefined, kind: LookKind, hasPro: boolean): Look | null {
  const l = lookById(id);
  if (!l || l.kind !== kind) return null;
  if (l.set === 'pro' && !hasPro) return null;
  return l;
}
