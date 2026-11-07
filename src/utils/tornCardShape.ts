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

/** Fixed seed for the distressed-edge texture — every card uses this exact same bite pattern. */
const FIXED_EDGE_SEED = 'apex-shield-edge-v2';

/**
 * Subdivides each edge of a closed polygon and nudges each inserted point
 * in/out along that edge's own normal by a small signed random amount — a
 * faint "burnt paper" roughness, not a dramatic torn/zigzag edge. Corner
 * vertices are left untouched so the chamfered-shield silhouette stays
 * crisp; only the straight runs between them get the texture.
 */
function distressPerimeter(points: Point[], rand: () => number, segmentsPerEdge: number, jitterMin: number, jitterMax: number): Point[] {
  const n = points.length;
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const from = points[i];
    const to = points[(i + 1) % n];
    out.push(from);
    const ex = to[0] - from[0];
    const ey = to[1] - from[1];
    const len = Math.hypot(ex, ey) || 1;
    const nx = -ey / len;
    const ny = ex / len;
    for (let s = 1; s < segmentsPerEdge; s++) {
      const t = s / segmentsPerEdge;
      const x = from[0] + ex * t;
      const y = from[1] + ey * t;
      const sign = rand() < 0.5 ? -1 : 1;
      const mag = (jitterMin + rand() * (jitterMax - jitterMin)) * sign;
      out.push([x + nx * mag, y + ny * mag]);
    }
  }
  return out;
}

/**
 * The card's outline, in the 300x465 design box — a 7-point chamfered
 * shield (polygon(15% 0%, 85% 0%, 100% 9.5%, 100% 84%, 50% 100%, 0% 84%,
 * 0% 9.5%)) with a faint distressed-edge texture over the perimeter. One
 * fixed shape, same bite pattern on every card.
 */
export function generateCardPoints(): Point[] {
  const w = TORN_CARD_W;
  const h = TORN_CARD_H;
  const pct = (x: number, y: number): Point => [(x / 100) * w, (y / 100) * h];
  const basePts: Point[] = [
    pct(15, 0),
    pct(85, 0),
    pct(100, 9.5),
    pct(100, 84),
    pct(50, 100),
    pct(0, 84),
    pct(0, 9.5),
  ];
  const rand = seededRandom(FIXED_EDGE_SEED);
  return distressPerimeter(basePts, rand, 5, 0.6, 2.2);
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
