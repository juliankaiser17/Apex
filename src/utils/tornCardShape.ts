/**
 * Card silhouette: a 7-point elongated shield — flat top edge with 45°
 * chamfered top corners, straight vertical sides, a shallow V-point at the
 * bottom centre. One fixed polygon shared by every card; rarity is conveyed
 * by glow color only, not the silhouette.
 */

// 234 x 363 reference aspect (0.6446) scaled to a clean 300-wide design box.
export const TORN_CARD_W = 300;
export const TORN_CARD_H = 465;

type Point = [number, number];

/** Tiny deterministic PRNG (mulberry32), seeded from a string hash — used for ember/particle placement. */
export function seededRandom(seed: string): () => number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
  }
  let a = h >>> 0 || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The card's outline, in the 300x465 design box:
 * polygon(15% 0%, 85% 0%, 100% 9.5%, 100% 84%, 50% 100%, 0% 84%, 0% 9.5%)
 */
export function generateCardPoints(): Point[] {
  const w = TORN_CARD_W;
  const h = TORN_CARD_H;
  const pct = (x: number, y: number): Point => [(x / 100) * w, (y / 100) * h];
  return [
    pct(15, 0),
    pct(85, 0),
    pct(100, 9.5),
    pct(100, 84),
    pct(50, 100),
    pct(0, 84),
    pct(0, 9.5),
  ];
}

/** Moves every point toward the shape's center by a fixed pixel amount — an approximate inset/parallel outline. */
export function insetPoints(points: Point[], insetPx: number): Point[] {
  const cx = TORN_CARD_W / 2;
  const cy = TORN_CARD_H / 2;
  return points.map(([x, y]) => {
    const dx = cx - x;
    const dy = cy - y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    return [x + ux * insetPx, y + uy * insetPx] as Point;
  });
}

export function pointsToPathD(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ') + ' Z';
}

/** CSS clip-path value, e.g. clipPath: cssPathFromPoints(points) */
export function cssPathFromPoints(points: Point[]): string {
  return `path("${pointsToPathD(points)}")`;
}
