/**
 * Legal sprint A6: offline test for the map provider settings and the Nominatim gate.
 * Run: node node_modules/tsx/dist/cli.mjs scripts/legal/test-map-provider.ts
 */
// a tiny localStorage for Node (the geocode cache uses it)
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k) };

let failed = 0;
const check = (ok: boolean, name: string, detail = '') => {
  if (ok) console.log(`  PASS ${name}`);
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
};

const calls: { url: string; at: number }[] = [];
globalThis.fetch = (async (input: any) => {
  const url = typeof input === 'string' ? input : String(input?.url ?? input);
  calls.push({ url, at: Date.now() });
  if (url.includes('/search?')) return new Response(JSON.stringify([{ lat: '22.3193', lon: '114.1694', display_name: 'Hong Kong, China' }]), { status: 200 });
  if (url.includes('/reverse?')) return new Response(JSON.stringify({ address: { city: 'Hong Kong', country: 'China' } }), { status: 200 });
  if (url.includes('bigdatacloud')) return new Response('{}', { status: 500 });
  return new Response('{}', { status: 404 });
}) as typeof fetch;

async function main() {
  const { mapTiles } = await import('../../src/features/map/mapProvider');
  const { geocodeCity, nominatimFetch, reverseGeocodeCity } = await import('../../src/utils/geolocation');

  console.log('1. tile provider settings');
  const d = mapTiles({});
  check(d.isOsmDefault && d.url.includes('tile.openstreetmap.org') && /OpenStreetMap/.test(d.attribution), 'default: OSM with its attribution');
  const k = mapTiles({ VITE_MAP_TILE_URL: 'https://tiles.example.com/{z}/{x}/{y}.png?key=K', VITE_MAP_ATTRIBUTION: '© Example © OpenStreetMap contributors', VITE_MAP_MAX_ZOOM: '18' });
  check(!k.isOsmDefault && k.url.startsWith('https://tiles.example.com') && k.maxZoom === 18 && k.attribution.includes('Example'), 'env switches the provider');
  check(/OpenStreetMap/.test(mapTiles({ VITE_MAP_TILE_URL: 'https://x/{z}/{x}/{y}.png' }).attribution), 'a provider without attribution text still credits OpenStreetMap');

  console.log('2. Nominatim: one request at a time, at least 1.1 s apart');
  calls.length = 0;
  await Promise.all([1, 2, 3].map(i => nominatimFetch(`https://nominatim.openstreetmap.org/search?q=t${i}&format=json&limit=1`, 5000)));
  const gaps = calls.slice(1).map((c, i) => c.at - calls[i].at);
  check(calls.length === 3 && gaps.every(g => g >= 1090), 'three parallel calls are spaced ≥1.1 s', JSON.stringify(gaps));

  console.log('3. forward lookups are cached');
  calls.length = 0;
  const a = await geocodeCity('Hong Kong');
  const b = await geocodeCity('hong kong');
  check(a.lat === 22.3193 && b.lat === 22.3193, 'result returned');
  check(calls.filter(c => c.url.includes('/search?')).length === 1, 'second lookup served from the cache (1 request)', String(calls.length));

  console.log('4. reverse lookups go through the gate too');
  calls.length = 0;
  const t0 = Date.now();
  await Promise.all([reverseGeocodeCity(22.3, 114.1), reverseGeocodeCity(51.5, -0.12)]);
  const nom = calls.filter(c => c.url.includes('nominatim'));
  check(nom.length === 2 && nom[1].at - nom[0].at >= 1090, 'two reverse lookups spaced ≥1.1 s', JSON.stringify(nom.map(c => c.at - t0)));

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
  process.exitCode = failed ? 1 : 0;
}
main().catch(e => { console.error(e); process.exitCode = 1; });
