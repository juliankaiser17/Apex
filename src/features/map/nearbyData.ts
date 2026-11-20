/**
 * Data for the Map's "Nearby cars" sheet (work queue item 8b; fix brief F08; png/MapSheet_Peek / Half / Full;
 * DECISIONS D18). Same sources as the old "Found nearby" panel: public cards with coordinates from the Feed and your
 * garage (MapScreen's `mapSpots`) and the active hunts. Distances from your live position; times are coarse on
 * purpose (never "Just now" or minutes), because a recent time next to a map position could show where a spotter is.
 */
import type { CarCard, Hunt } from '../../types/apex';
import { normalizeRarityTier } from '../../utils/userStats';

export type Tier = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type Filter = 'all' | 'hunts' | 'legendary' | 'epic' | 'rare' | 'uncommon' | 'common';
export type Snap = 'peek' | 'half' | 'full';

export const PEEK = 112; // handle + title + count (mockup 112; F08 "about 120 px")
// space left above the sheet at full: the mockup leaves 120 px for its search field; the Map keeps its old header
// (search + the Exact / ~1 km / Hidden switch, about 150 px, DECISIONS D11), so both stay visible
export const FULL_TOP = 164;
export const NEAR_KM = 3;

export interface SpotLike extends CarCard {
  lat: number;
  lng: number;
}

export interface NearbyRow {
  kind: 'spot' | 'hunt';
  key: string;
  title: string;
  tier: Tier;
  imageUrl: string | null;
  km: number | null;
  sub: string;
  spot?: SpotLike;
  hunt?: Hunt;
}

export const nearbyCopy = {
  title: 'Nearby cars',
  region: 'Nearby cars',
  expand: 'Show more of the list',
  collapse: 'Collapse the list',
  filters: 'Filter nearby cars',
  filter: { all: 'All', hunts: 'Hunts', legendary: 'Legendary+', epic: 'Epic', rare: 'Rare', uncommon: 'Uncommon', common: 'Common' } as Record<Filter, string>,
  count: (near: number | null, total: number, hunts: number, place?: string | null) =>
    [near === null ? `${total} on the map` : `${near} within ${NEAR_KM} km${place ? ` of ${place}` : ''}`, hunts > 0 ? `${hunts} ${hunts === 1 ? 'hunt' : 'hunts'} open` : null].filter(Boolean).join(' · '),
  empty: 'No cars on the map here yet. Scan a car to put it on the map.',
  emptyFilter: 'Nothing in this filter.',
  huntLeft: (mmss: string) => `Hunt open · ${mmss} left`,
  open: (title: string) => `${title}. Show on the map`,
  openHunt: (title: string) => `${title}. Open the hunt`,
} as const;

export const tierOf = (r: unknown): Tier => normalizeRarityTier(String(r ?? 'common')) as Tier;
export const tierLabel = (t: Tier) => t.charAt(0).toUpperCase() + t.slice(1);

/** km between two points (the same flat-earth formula the Map uses for its distances). */
export function distanceKm(a: { lat: number; lng: number } | null, b: { lat: number; lng: number }): number | null {
  if (!a || !a.lat || !a.lng || !b.lat || !b.lng) return null;
  const latRad = ((a.lat + b.lat) / 2) * (Math.PI / 180);
  const dx = (b.lng - a.lng) * Math.cos(latRad) * 111.32;
  const dy = (b.lat - a.lat) * 110.54;
  return Math.sqrt(dx * dx + dy * dy);
}

export const kmLabel = (km: number | null) => (km === null ? null : km < 0.1 ? 'Under 0.1 km' : `${km.toFixed(1)} km`);

/** Coarse age: "Under 1 h ago", "2 h ago", "3 d ago", "5 wk ago"; null when unknown. Never minutes. */
export function coarseAge(iso: string | undefined, now = Date.now()): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t) || t > now + 60000) return null;
  const h = Math.floor((now - t) / 3600000);
  if (h < 1) return 'Under 1 h ago';
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 14) return `${d} d ago`;
  return `${Math.floor(d / 7)} wk ago`;
}

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function buildRows(spots: SpotLike[], hunts: Hunt[], me: { lat: number; lng: number } | null, now = Date.now()): NearbyRow[] {
  const huntRows: NearbyRow[] = hunts
    .filter(h => h.status === 'active' && Date.parse(h.expiresAt) > now)
    .map(h => ({
      kind: 'hunt',
      key: `hunt-${h.id}`,
      title: h.carName || [h.make, h.model].filter(Boolean).join(' '),
      tier: tierOf(h.rarity),
      imageUrl: h.imageUrl || null,
      km: distanceKm(me, { lat: h.latApprox, lng: h.lngApprox }),
      sub: nearbyCopy.huntLeft(mmss(Date.parse(h.expiresAt) - now)),
      hunt: h,
    }));
  // a hunt's own card is shown once, as the hunt
  const hunted = new Set(huntRows.flatMap(r => (r.hunt ? [r.hunt.cardId, `map-spot-${r.hunt.cardId}`] : [])));
  const spotRows: NearbyRow[] = spots.filter(s => !hunted.has(s.id)).map(s => {
    const km = distanceKm(me, s);
    return {
      kind: 'spot',
      key: s.id,
      title: [s.make, s.model].filter(Boolean).join(' ') || 'Unknown car',
      tier: tierOf(s.rarity),
      imageUrl: s.imageUrl || null,
      km,
      sub: [kmLabel(km) ?? (s.city && s.city !== 'Location Unavailable' ? s.city : null), coarseAge(s.createdAt, now)].filter(Boolean).join(' · '),
      spot: s,
    };
  });
  // nearest first; unknown distances last
  spotRows.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
  return [...huntRows, ...spotRows];
}

export function applyFilter(rows: NearbyRow[], f: Filter): NearbyRow[] {
  if (f === 'all') return rows;
  if (f === 'hunts') return rows.filter(r => r.kind === 'hunt');
  if (f === 'legendary') return rows.filter(r => r.tier === 'legendary' || r.tier === 'mythic');
  return rows.filter(r => r.tier === f);
}

/** Snap heights in px for a container of height `h`. */
export function snapHeights(h: number): Record<Snap, number> {
  const full = Math.max(PEEK + 40, h - FULL_TOP);
  const half = Math.min(full - 20, Math.max(PEEK + 20, Math.round(h * 0.5)));
  return { peek: PEEK, half, full };
}

/** Where a drag ends: a fast flick goes one step in its direction; otherwise the nearest snap. */
export function snapAfterDrag(heights: Record<Snap, number>, visible: number, velocityY: number, from: Snap): Snap {
  const order: Snap[] = ['peek', 'half', 'full'];
  const i = order.indexOf(from);
  if (velocityY < -500) return order[Math.min(2, i + 1)];
  if (velocityY > 500) return order[Math.max(0, i - 1)];
  return order.reduce((best, s) => (Math.abs(heights[s] - visible) < Math.abs(heights[best] - visible) ? s : best), 'peek' as Snap);
}
