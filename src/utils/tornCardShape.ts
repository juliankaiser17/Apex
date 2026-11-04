/**
 * Card silhouette generator: a "shield" shape — rounded top corners,
 * straight sides, tapering to a single point at the bottom center — with a
 * jagged, torn-edge texture over the whole perimeter. This is one fixed
 * outline (jagged bites included) shared by every card, not randomized per
 * card — the exact same jagged silhouette, in the exact same places, on
 * every instance.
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

/** Points approximating a circular arc, from startAngle to endAngle (degrees, clockwise from +x axis). */
function arcPoints(cx: number, cy: number, r: number, startAngleDeg: number, endAngleDeg: number, segments: number): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = startAngleDeg + ((endAngleDeg - startAngleDeg) * i) / segments;
    const rad = (t * Math.PI) / 180;
    pts.push([cx + r * Math.cos(rad), cy + r * Math.sin(rad)]);
  }
  return pts;
}

interface CardShapeOptions {
  /** Radius of the two top corners. */
  cornerRadius?: number;
  /** How far down (0–1 of height) the straight sides run before tapering to the bottom point. */
  taperStart?: number;
  /** How many extra points to insert per edge segment before jittering — more = finer teeth. */
  segmentsPerEdge?: number;
  /** Min/max jitter magnitude per subdivided point (direction is randomized in/out), in design-space px. */
  jitterMin?: number;
  jitterMax?: number;
}

/**
 * Subdivides each edge of a closed polygon into a few long segments and
 * bumps each inserted point in/out along that edge's own normal by a signed
 * random amount — large, sparse facets (a "hand-cut crystal" edge) rather
 * than a fine fuzzy fringe. Corner/vertex points themselves are left in
 * place so the overall silhouette stays recognizable.
 */
function jaggedifyPerimeter(points: Point[], rand: () => number, segmentsPerEdge: number, jitterMin: number, jitterMax: number): Point[] {
  const n = points.length;
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const from = points[i];
    const to = points[(i + 1) % n];
    out.push(from);
    const ex = to[0] - from[0];
    const ey = to[1] - from[1];
    const len = Math.hypot(ex, ey) || 1;
    // Unit normal to this edge — the jitter direction. Sign is randomized per
    // point below, so it doesn't matter which side of the edge this points to.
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

/** Fixed seed for the jagged bite pattern — every card uses this exact same outline. */
const FIXED_EDGE_SEED = 'apex-card-fixed-edge-v1';

/**
 * The card's outline, in the 300x440 design box: a rounded-top, pointed-
 * bottom shield silhouette with a jagged torn-edge texture. The bite
 * pattern is generated from a single fixed seed, not per-card — calling
 * this always returns the exact same point list, so the jagged lines land
 * in the exact same place on every card.
 */
export function generateCardPoints(options: CardShapeOptions = {}): Point[] {
  const { cornerRadius = 36, taperStart = 0.82, segmentsPerEdge = 2, jitterMin = 3, jitterMax = 10 } = options;
  const w = TORN_CARD_W;
  const h = TORN_CARD_H;
  const taperStartY = h * taperStart;

  const basePts: Point[] = [
    [0, cornerRadius],
    ...arcPoints(cornerRadius, cornerRadius, cornerRadius, 180, 270, 4),
    [w - cornerRadius, 0],
    ...arcPoints(w - cornerRadius, cornerRadius, cornerRadius, 270, 360, 4),
    [w, taperStartY],
    [w / 2, h],
    [0, taperStartY],
  ];

  const rand = seededRandom(FIXED_EDGE_SEED);
  return jaggedifyPerimeter(basePts, rand, segmentsPerEdge, jitterMin, jitterMax);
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
