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
  assert(res.statusCode === 404 && res.body.includes('Post not available') && !res.body.includes('FIXTURE caption') && headers['cache-control'] === 'no-store', 'shown');
});
await test('not visible to the public (RLS) or deleted: 404', async () => {
  const { res } = await run(ID, { status: 200, body: [] });
  assert(res.statusCode === 404 && res.body.includes('Post not available'), `status ${res.statusCode}`);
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

console.log(`\n${9 - failures}/9 post-link tests passed`);
process.exit(failures ? 1 : 0);
