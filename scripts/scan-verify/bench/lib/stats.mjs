// Statistics for the recognition benchmark (phase 1, measurement only). Pure functions, no I/O.

/** Seeded PRNG (mulberry32) so bootstraps and splits are reproducible. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Wilson score interval for k successes in n trials (default 95 %). */
export function wilson(k, n, z = 1.959963984540054) {
  if (!n) return { p: null, lo: null, hi: null, k, n };
  const p = k / n;
  const z2 = z * z;
  const den = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / den;
  return { p, lo: Math.max(0, centre - half), hi: Math.min(1, centre + half), k, n };
}

function logChoose(n, k) {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/**
 * Exact McNemar test on paired outcomes. b = A right & B wrong, c = A wrong & B right.
 * Two-sided p = 2 * P(X <= min(b, c)), X ~ Binomial(b + c, 0.5), capped at 1.
 */
export function mcnemarExact(b, c) {
  const n = b + c;
  if (n === 0) return { b, c, n, p: 1 };
  const m = Math.min(b, c);
  let tail = 0;
  for (let i = 0; i <= m; i++) tail += Math.exp(logChoose(n, i) - n * Math.LN2);
  return { b, c, n, p: Math.min(1, 2 * tail) };
}

/** Paired McNemar from two boolean arrays aligned by photo. */
export function pairedMcnemar(a, bArr) {
  let b = 0, c = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] && !bArr[i]) b++;
    else if (!a[i] && bArr[i]) c++;
  }
  return mcnemarExact(b, c);
}

/**
 * Paired bootstrap of a statistic difference. items: per-photo records; stat(itemsSubset) -> number.
 * Returns the observed difference statA - statB and a percentile interval.
 */
export function bootstrapDiff(itemsA, itemsB, stat, { B = 10000, seed = 20261127, alpha = 0.05 } = {}) {
  if (itemsA.length !== itemsB.length) throw new Error('bootstrapDiff needs paired arrays of equal length');
  const n = itemsA.length;
  const obs = stat(itemsA) - stat(itemsB);
  if (!n) return { diff: null, lo: null, hi: null, B };
  const r = rng(seed);
  const diffs = new Float64Array(B);
  const sa = Array.from({ length: n }), sb = Array.from({ length: n });
  for (let k = 0; k < B; k++) {
    for (let i = 0; i < n; i++) {
      const j = Math.floor(r() * n);
      sa[i] = itemsA[j];
      sb[i] = itemsB[j];
    }
    diffs[k] = stat(sa) - stat(sb);
  }
  diffs.sort();
  return { diff: obs, lo: quantileSorted(diffs, alpha / 2), hi: quantileSorted(diffs, 1 - alpha / 2), B, seed };
}

/** Holm step-down adjustment. Returns adjusted p-values in the input order. */
export function holm(pvals) {
  const idx = pvals.map((p, i) => [p, i]).sort((x, y) => x[0] - y[0]);
  const m = pvals.length;
  const out = Array.from({ length: m });
  let running = 0;
  idx.forEach(([p, i], rank) => {
    running = Math.max(running, Math.min(1, (m - rank) * p));
    out[i] = running;
  });
  return out;
}

function quantileSorted(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Quantile with linear interpolation (q in [0,1]). Ignores null / NaN. */
export function quantile(values, q) {
  const v = values.filter(x => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  return quantileSorted(v, q);
}

/**
 * Expected calibration error with equal-width bins over [0,1].
 * conf: predicted probability of being right; correct: booleans. Returns ece and the reliability table.
 */
export function ece(conf, correct, bins = 10) {
  const table = Array.from({ length: bins }, (_, i) => ({ lo: i / bins, hi: (i + 1) / bins, n: 0, confSum: 0, right: 0 }));
  let n = 0;
  conf.forEach((c, i) => {
    if (typeof c !== 'number' || !Number.isFinite(c)) return;
    const cc = Math.min(1, Math.max(0, c));
    const b = table[Math.min(bins - 1, Math.floor(cc * bins))];
    b.n++; b.confSum += cc; if (correct[i]) b.right++;
    n++;
  });
  let e = 0;
  for (const b of table) {
    b.meanConf = b.n ? b.confSum / b.n : null;
    b.accuracy = b.n ? b.right / b.n : null;
    if (b.n) e += (b.n / n) * Math.abs(b.accuracy - b.meanConf);
    delete b.confSum;
  }
  return { ece: n ? e : null, n, table };
}
