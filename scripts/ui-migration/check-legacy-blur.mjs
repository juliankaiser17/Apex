// Offline check (OPEN_QUESTIONS B-15): can the public point from applySpatialOffset (src/utils/privacyPipeline.ts,
// protected; its math is copied verbatim below, the file itself is not imported or changed) be turned back into the
// true position? Pure math, no network. Run: node scripts/ui-migration/check-legacy-blur.mjs
// Result on 2026-11-20: 5/5 recovered; the true spot is among 5-16 candidates, the nearest 2-6 m away, ~0.2 s each.
function seedStringToRatio(seed, salt = 0) {
  let hash = salt;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash % 100000) / 100000;
}
function applySpatialOffset(lat, lng, seedId) {
  const effectiveSeed = seedId || `coord_${lat.toFixed(4)}_${lng.toFixed(4)}`;
  const angleRatio = seedStringToRatio(effectiveSeed, 1337);
  const distanceRatio = seedStringToRatio(effectiveSeed, 42);
  const distanceMeters = 1500 + distanceRatio * 700;
  const bearingRadians = angleRatio * 2 * Math.PI;
  const R = 6371000;
  const latRad = (lat * Math.PI) / 180, lngRad = (lng * Math.PI) / 180, d = distanceMeters / R;
  const nLat = Math.asin(Math.sin(latRad) * Math.cos(d) + Math.cos(latRad) * Math.sin(d) * Math.cos(bearingRadians));
  const nLng = lngRad + Math.atan2(Math.sin(bearingRadians) * Math.sin(d) * Math.cos(latRad), Math.cos(d) - Math.sin(latRad) * Math.sin(nLat));
  return { latApprox: Number(((nLat * 180) / Math.PI).toFixed(5)), lngApprox: Number(((nLng * 180) / Math.PI).toFixed(5)) };
}
const dist = (a, b, c, e) => { const r = Math.PI / 180, R = 6371000; const x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((e - b) * r) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

// Attacker sees only P (the stored public point) and knows the public algorithm.
function invert(P) {
  const step = 0.0001, spanLat = 2300 / 111320, spanLng = 2300 / (111320 * Math.cos((P.latApprox * Math.PI) / 180));
  let best = [];
  for (let la = Math.round((P.latApprox - spanLat) / step) * step; la <= P.latApprox + spanLat; la += step) {
    for (let ln = Math.round((P.lngApprox - spanLng) / step) * step; ln <= P.lngApprox + spanLng; ln += step) {
      const q = applySpatialOffset(la, ln);
      const e = dist(q.latApprox, q.lngApprox, P.latApprox, P.lngApprox);
      if (e < 12) best.push({ la, ln, e });
    }
  }
  return best;
}

const trials = [
  [51.507351, -0.127758], [22.302711, 114.177216], [40.712776, -74.005974], [35.689487, 139.691711], [53.480759, -2.242631],
];
let ok = 0;
for (const [la, ln] of trials) {
  const P = applySpatialOffset(la, ln);
  const t0 = Date.now();
  const cands = invert(P);
  const errs = cands.map(c => dist(c.la, c.ln, la, ln)).sort((x, y) => x - y);
  const hit = errs.length && errs[0] < 25;
  if (hit) ok++;
  console.log(`true ${la},${ln} -> public ${P.latApprox},${P.lngApprox} (${Math.round(dist(la, ln, P.latApprox, P.lngApprox))} m away); candidates ${cands.length}; nearest candidate to the true spot ${errs.length ? Math.round(errs[0]) : '-'} m; farthest candidate ${errs.length ? Math.round(errs[errs.length - 1]) : '-'} m; ${Date.now() - t0} ms`);
}
console.log(`${ok}/${trials.length} true positions recovered to within 25 m from the public point alone`);
