#!/usr/bin/env node
// Offline tests for the public post link api/p/[id].js (work queue item 8; F09; DECISIONS D17).
// `fetch` is replaced by a local stub: nothing leaves this machine. Run: node scripts/ui-migration/test-post-preview.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const mod = await import(pathToFileURL(path.resolve('api/p/[id].js')).href);
const handler = mod.default;
const STORE = 'https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/u/1.jpg';
const ID = '11111111-2222-4333-8444-555555555555';

let failures = 0;
const test = async (name, fn) => {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${name}\n      ${e.message}`);
  }
};
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
const run = async (id, reply, method = 'GET') => {
  const calls = [];
  const fetchStub = async (url, init) => {
    calls.push({ url, init });
    if (reply instanceof Error) throw reply;
    return { ok: reply.status < 400, status: reply.status, json: async () => reply.body };
  };
  const headers = {};
  const res = { statusCode: 0, body: '', setHeader: (k, v) => (headers[k.toLowerCase()] = v), end: b => (res.body = b ?? '') };
  await handler({ method, query: { id } }, res, fetchStub);
  return { res, headers, calls };
};
const post = (o = {}) => ({ id: ID, caption: 'FIXTURE caption', media_type: 'image', media_url: STORE, thumbnail_url: STORE, allow_sharing: true, profiles: { username: 'fixture_spotter' }, garage: { make: 'Ferrari', model: 'F40', rarity: 'legendary' }, ...o });

await test('a shareable post: 200, preview, link-preview tags, cached', async () => {
  const { res, headers, calls } = await run(ID, { status: 200, body: [post()] });
  assert(res.statusCode === 200, `status ${res.statusCode}`);
  assert(calls.length === 1 && calls[0].url.includes(`/rest/v1/posts?id=eq.${ID}`) && calls[0].init.headers.apikey, 'REST read with the anon key');
  assert(!/user_id|location|email/.test(decodeURIComponent(calls[0].url)), 'reads a private column');
  assert(res.body.includes('<meta property="og:image" content="' + STORE + '">'), 'og:image');
  assert(res.body.includes('@fixture_spotter spotted a Ferrari F40 on Apex') && res.body.includes('Legendary'), 'title / car');
  assert(headers['cache-control'].startsWith('public') && headers['content-type'].startsWith('text/html'), 'headers');
});
await test('caption and handle are escaped (no script injection)', async () => {
  const { res } = await run(ID, { status: 200, body: [post({ caption: '<script>alert(1)</script>"x"', profiles: { username: '<b>me</b>' } })] });
  assert(!res.body.includes('<script>alert') && res.body.includes('&lt;script&gt;alert(1)&lt;/script&gt;&quot;x&quot;') && res.body.includes('@&lt;b&gt;me&lt;/b&gt;'), 'not escaped');
});
await test('images from other hosts are never used', async () => {
  const { res } = await run(ID, { status: 200, body: [post({ media_url: 'https://evil.example/x.jpg', thumbnail_url: 'javascript:alert(1)' })] });
  assert(!res.body.includes('evil.example') && !res.body.includes('javascript:') && !res.body.includes('og:image'), 'foreign image used');
});
await test('a video uses its thumbnail only', async () => {
  const thumb = STORE.replace('1.jpg', '1_thumb.jpg');
  const { res } = await run(ID, { status: 200, body: [post({ media_type: 'video', media_url: STORE.replace('.jpg', '.mp4'), thumbnail_url: thumb })] });
  assert(res.body.includes(`og:image" content="${thumb}"`) && !res.body.includes('.mp4'), 'video preview');
});
await test('allow_sharing = false: 404 "not available"', async () => {
  const { res, headers } = await run(ID, { status: 200, body: [post({ allow_sharing: false })] });
  assert(res.statusCode === 404 && res.body.includes("This post isn't available") && !res.body.includes('FIXTURE caption') && headers['cache-control'] === 'no-store', 'shown');
});
await test('not visible to the public (RLS) or deleted: 404', async () => {
  const { res } = await run(ID, { status: 200, body: [] });
  assert(res.statusCode === 404 && res.body.includes("This post isn't available"), `status ${res.statusCode}`);
});
await test('Get Apex links to the Play Store listing on both pages; the unavailable page is calm, not an error', async () => {
  const ok = await run(ID, { status: 200, body: [post()] });
  const gone = await run(ID, { status: 200, body: [] });
  const play = '<a class="btn" href="https://play.google.com/store/apps/details?id=org.juliankaiser.apex">Get Apex</a>';
  assert(ok.res.body.includes(play) && gone.res.body.includes(play), 'Get Apex missing');
  assert(gone.res.body.includes("<h1>This post isn't available</h1>") && gone.res.body.includes('It may have been deleted or made private.'), 'unavailable copy');
  const visible = gone.res.body.replace(/<style>[\s\S]*?<\/style>/, '');
  assert(!/error|failed|404|503|wrong/i.test(visible), 'the unavailable page reads like an error');
  const down = await run(ID, new Error('offline'));
  assert(down.res.body.includes("This post isn't available") && down.res.body.includes(play), 'a failed read shows a different page');
});
await test('no location and no time anywhere, even if the database sent them', async () => {
  const leak = post({ created_at: '2026-11-19T18:42:07.123Z', updated_at: '2026-11-19T18:43:00Z', location_label: 'Shoreditch, London', location_precision: 'exact', location_visible_at: '2026-11-19T18:57:07Z', latitude: 51.52, longitude: -0.08 });
  const { res, calls } = await run(ID, { status: 200, body: [leak] });
  const select = decodeURIComponent(calls[0].url.split('select=')[1]);
  assert(!/created_at|updated_at|location|latitude|longitude|city/.test(select), `reads ${select}`);
  assert(!/Shoreditch|London|51\.52|2026-11-19|18:42|18:57|published_time|<time/.test(res.body), 'a location or time is on the page');
});
await test('a malformed id never reaches the database', async () => {
  const { res, calls } = await run("x' or 1=1", { status: 200, body: [post()] });
  assert(res.statusCode === 404 && calls.length === 0, 'queried');
});
await test('database error: 503, honest page, not cached', async () => {
  const a = await run(ID, { status: 500, body: { message: 'x' } });
  const b = await run(ID, new Error('offline'));
  assert(a.res.statusCode === 503 && b.res.statusCode === 503 && a.headers['cache-control'] === 'no-store', 'status');
});
await test('POST is refused', async () => {
  const { res, calls } = await run(ID, { status: 200, body: [post()] }, 'POST');
  assert(res.statusCode === 405 && calls.length === 0, 'accepted');
});

await test('per-IP limit: 60 a minute, then 429 without a database read; other IPs unaffected (A3.3)', async () => {
  mod.resetRateLimit();
  const req = ip => ({ method: 'GET', query: { id: ID }, headers: { 'x-vercel-forwarded-for': ip } });
  const call = async ip => {
    const calls = [];
    const headers = {};
    const res = { statusCode: 0, body: '', setHeader: (k, v) => (headers[k.toLowerCase()] = v), end: b => (res.body = b ?? '') };
    await handler(req(ip), res, async u => (calls.push(u), { ok: true, status: 200, json: async () => [post()] }));
    return { res, headers, calls };
  };
  for (let i = 0; i < mod.RATE.max; i++) {
    const r = await call('203.0.113.5');
    assert(r.res.statusCode === 200, `call ${i + 1}: ${r.res.statusCode}`);
  }
  const over = await call('203.0.113.5');
  assert(over.res.statusCode === 429 && over.calls.length === 0, `over: ${over.res.statusCode}, reads ${over.calls.length}`);
  assert(over.headers['retry-after'] === '60' && over.headers['cache-control'] === 'no-store', 'headers');
  assert(over.res.body.includes("This post isn't available") && !over.res.body.includes('FIXTURE caption'), 'page');
  assert((await call('198.51.100.1')).res.statusCode === 200, 'another IP was limited');
  assert(mod.clientIp({ headers: { 'x-forwarded-for': '192.0.2.1, 10.0.0.1' } }) === '192.0.2.1' && mod.clientIp({}) === 'unknown', 'ip parsing');
  assert(mod.overLimit('x', 0) === false && mod.overLimit('x', mod.RATE.windowMs + 1) === false, 'window resets');
  mod.resetRateLimit();
});

console.log(`\n${12 - failures}/12 post-link tests passed`);
process.exit(failures ? 1 : 0);
