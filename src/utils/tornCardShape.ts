/**
 * Card silhouette generator: a "shield" shape — rounded top corners,
 * straight sides, tapering to a single point at the bottom center — with a
 * jagged, torn-edge texture over the whole perimeter. The silhouette is the
 * same for every card; the jagged bite pattern is seeded per card (from its
 * id) so each card's wear looks unique but stays stable across re-renders.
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
  /** Min/max inward jitter per subdivided point, in design-space px. */
  jitterMin?: number;
  jitterMax?: number;
}

/**
 * Subdivides each edge of a closed polygon and nudges every inserted point a
 * random amount toward the shape's centroid, turning clean straight/curved
 * edges into a ragged, torn-paper-style perimeter. Corner/vertex points
 * themselves are left in place so the overall silhouette stays recognizable.
 */
function jaggedifyPerimeter(points: Point[], rand: () => number, segmentsPerEdge: number, jitterMin: number, jitterMax: number): Point[] {
  const cx = TORN_CARD_W / 2;
  const cy = TORN_CARD_H / 2;
  const n = points.length;
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const from = points[i];
    const to = points[(i + 1) % n];
    out.push(from);
    for (let s = 1; s < segmentsPerEdge; s++) {
      const t = s / segmentsPerEdge;
      const x = from[0] + (to[0] - from[0]) * t;
      const y = from[1] + (to[1] - from[1]) * t;
      const dx = cx - x;
      const dy = cy - y;
      const dist = Math.hypot(dx, dy) || 1;
      const mag = jitterMin + rand() * (jitterMax - jitterMin);
      out.push([x + (dx / dist) * mag, y + (dy / dist) * mag]);
    }
  }
  return out;
}

/**
 * The card's outline, in the 300x440 design box: a rounded-top, pointed-
 * bottom shield silhouette with a jagged torn-edge texture seeded from the
 * card's own id, so the bite pattern is unique per card but stable across
 * re-renders. Pass the same seed (e.g. card.id) to get the same shape back.
 */
export function generateCardPoints(seed: string, options: CardShapeOptions = {}): Point[] {
  const { cornerRadius = 36, taperStart = 0.82, segmentsPerEdge = 3, jitterMin = 1.5, jitterMax = 6 } = options;
  const w = TORN_CARD_W;
  const h = TORN_CARD_H;
  const taperStartY = h * taperStart;

  const basePts: Point[] = [
    [0, cornerRadius],
    ...arcPoints(cornerRadius, cornerRadius, cornerRadius, 180, 270, 10),
    [w - cornerRadius, 0],
    ...arcPoints(w - cornerRadius, cornerRadius, cornerRadius, 270, 360, 10),
    [w, taperStartY],
    [w / 2, h],
    [0, taperStartY],
  ];

  const rand = seededRandom(seed);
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
