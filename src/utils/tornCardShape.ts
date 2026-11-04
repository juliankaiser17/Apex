/**
 * Deterministic torn/burnt-parchment card silhouette generator.
 *
 * Produces point sets (in a fixed 300x440 "design box", aspect ~0.68) with
 * diagonally notched top corners and ragged, irregular bites along the
 * remaining edges. Randomness is seeded from the card's own id so the tear
 * pattern is stable across re-renders but unique per card.
 */

export const TORN_CARD_W = 300;
export const TORN_CARD_H = 440;

type Point = [number, number];

/** Tiny deterministic PRNG (mulberry32), seeded from a string hash. */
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

function jitterEdgePoints(
  rand: () => number,
  from: Point,
  to: Point,
  count: number,
  inwardDir: Point,
  jitterMin: number,
  jitterMax: number
): Point[] {
  const pts: Point[] = [];
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const x = from[0] + (to[0] - from[0]) * t;
    const y = from[1] + (to[1] - from[1]) * t;
    const mag = jitterMin + rand() * (jitterMax - jitterMin);
    pts.push([x + inwardDir[0] * mag, y + inwardDir[1] * mag]);
  }
  return pts;
}

interface TornPathOptions {
  cornerNotch?: number;
  pointsPerEdge?: number;
  jitterMin?: number;
  jitterMax?: number;
}

/** Raw jagged perimeter points, in the 300x440 design box. ~70 points. */
export function generateTornCardPoints(seed: string, options: TornPathOptions = {}): Point[] {
  const {
    cornerNotch = 20,
    pointsPerEdge = 16,
    jitterMin = 2,
    jitterMax = 7,
  } = options;

  const rand = seededRandom(seed);
  const w = TORN_CARD_W;
  const h = TORN_CARD_H;
  const pts: Point[] = [];

  pts.push([cornerNotch, 0]);
  pts.push(...jitterEdgePoints(rand, [cornerNotch, 0], [w - cornerNotch, 0], 5, [0, 1], 0.5, 2.5));
  pts.push([w - cornerNotch, 0]);
  pts.push([w, cornerNotch]);
  pts.push(...jitterEdgePoints(rand, [w, cornerNotch], [w, h], pointsPerEdge, [-1, 0], jitterMin, jitterMax));
  pts.push(...jitterEdgePoints(rand, [w, h], [0, h], pointsPerEdge, [0, -1], jitterMin, jitterMax));
  pts.push(...jitterEdgePoints(rand, [0, h], [0, cornerNotch], pointsPerEdge, [1, 0], jitterMin, jitterMax));
  pts.push([0, cornerNotch]);

  return pts;
}

/** Moves every point toward the shape's center by a fixed pixel amount — an approximate inset/parallel outline, used to draw the inner body layer inside the outer gold-edge layer. */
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
