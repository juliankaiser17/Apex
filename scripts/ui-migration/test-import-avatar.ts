/**
 * Item 4 (1.1.1, OQ-27): Google photo import. Offline: a fake fetch serves images made here with sharp, a fake
 * Supabase holds the profile, the import record and storage. No network.
 * Run: tsx scripts/ui-migration/test-import-avatar.ts (npm run test:avatar)
 */
import sharp from 'sharp';
// @ts-expect-error plain JS endpoint, no types
import handler, { googlePictureUrl, sniffImage, fetchCapped, publicAvatarUrl, MAX_BYTES } from '../../api/account/import-avatar.js';
import { shouldImportGoogleAvatar, isFinalImportStatus } from '../../src/features/profile/importGoogleAvatar.rules';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};

const U = '00000000-0000-4000-8000-0000000000aa';
const GOOD = 'https://lh3.googleusercontent.com/a/ACg8ocJxyz=s96-c';

/** The profile guard's photo rule (2026-11-21_cost_guards.sql apex_avatar_allowed), in JS. */
function avatarAllowed(url: string, uid: string): boolean {
  return url.length <= 400 && !url.includes('..') && !/[\s?#]/.test(url) && !url.includes('\\') &&
    url.startsWith(`https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/${uid}/`);
}

const png = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 200, g: 30, b: 30 } } })
  .withMetadata({ exif: { IFD0: { Copyright: 'secret-owner', Artist: 'Someone' } } }).png().toBuffer();
const jpgWithExif = await sharp(png).withMetadata({ exif: { IFD0: { Artist: 'Someone Private' } } }).jpeg().toBuffer();

type Resp = { status: number; body?: Buffer; headers?: Record<string, string> };
function fakeFetch(r: Resp | ((url: string, init: any) => Resp | Promise<Resp>)) {
  const calls: { url: string; init: any }[] = [];
  const impl = async (url: string, init: any) => {
    calls.push({ url, init });
    const x = typeof r === 'function' ? await r(url, init) : r;
    const body = x.body ?? Buffer.alloc(0);
    return {
      status: x.status,
      headers: { get: (k: string) => (x.headers || {})[k.toLowerCase()] ?? null },
      body: new ReadableStream({ start(c) { for (let i = 0; i < body.length; i += 64 * 1024) c.enqueue(new Uint8Array(body.subarray(i, i + 64 * 1024))); c.close(); } }),
      arrayBuffer: async () => body,
    };
  };
  return { impl, calls };
}

function world(o: { avatar?: string | null; imported?: string | null; meta?: any; uploadError?: boolean; raceAvatar?: string; badToken?: boolean; noAdmin?: boolean } = {}) {
  const db = { avatar: o.avatar ?? null as string | null, imported: o.imported ?? null as string | null, uploads: [] as { path: string; bytes: Buffer }[], removed: [] as string[], records: [] as string[] };
  const q = (table: string) => {
    const st: any = { table, op: 'select', filters: [] as string[] };
    const run = async () => {
      if (st.table === 'profiles' && st.op === 'select') return { data: { avatar_url: db.avatar }, error: null };
      if (st.table === 'apex_avatar_imports' && st.op === 'select') return { data: db.imported ? { status: db.imported } : null, error: null };
      if (st.table === 'profiles' && st.op === 'update') {
        if (o.raceAvatar) db.avatar = o.raceAvatar; // the user picked a photo while the import ran
        const empty = db.avatar == null || db.avatar === '';
        if (!st.filters.includes('or:avatar_url.is.null,avatar_url.eq.')) return { data: null, error: { message: 'unguarded update' } };
        if (empty) db.avatar = st.values.avatar_url;
        return { data: empty ? [{ id: U }] : [], error: null };
      }
      return { data: null, error: { message: 'unexpected' } };
    };
    const b: any = {
      select: () => b, eq: (c: string, v: string) => { st.filters.push(`${c}=${v}`); return b; },
      or: (f: string) => { st.filters.push(`or:${f}`); return b; },
      update: (v: any) => { st.op = 'update'; st.values = v; return b; },
      upsert: async (rows: any[]) => { db.imported = rows[0].status; db.records.push(rows[0].status); return { error: null }; },
      maybeSingle: run, then: (res: any, rej: any) => run().then(res, rej),
    };
    return b;
  };
  const adminClient = {
    from: q,
    auth: { admin: { getUserById: async () => ({ data: { user: { id: U, user_metadata: o.meta ?? { picture: GOOD } } }, error: null }) } },
    storage: { from: () => ({
      upload: async (path: string, bytes: Buffer) => { if (o.uploadError) return { error: { message: 'boom' } }; db.uploads.push({ path, bytes }); return { error: null }; },
      remove: async (paths: string[]) => { db.removed.push(...paths); return { error: null }; },
    }) },
  };
  const userClient = { auth: { getUser: async () => (o.badToken ? { data: { user: null }, error: { message: 'jwt' } } : { data: { user: { id: U } }, error: null }) } };
  return { db, adminClient: o.noAdmin ? null : adminClient, userClient };
}

async function call(w: ReturnType<typeof world>, f: ReturnType<typeof fakeFetch>, opts: { method?: string; auth?: string; body?: any } = {}) {
  const out: { status: number; json: any } = { status: 0, json: null };
  const res: any = { setHeader() {}, status(s: number) { out.status = s; return res; }, json(j: any) { out.json = j; return res; }, end() { return res; } };
  const req = { method: opts.method ?? 'POST', headers: { authorization: opts.auth ?? 'Bearer t', origin: 'capacitor://localhost' }, body: opts.body ?? {} };
  await handler(req, res, () => ({ userClient: w.userClient, adminClient: w.adminClient, fetchImpl: f.impl, now: () => 1700000000000 }));
  return out;
}

// ── link checks ──
check('Google link: asks for 400 px', googlePictureUrl({ picture: GOOD }) === 'https://lh3.googleusercontent.com/a/ACg8ocJxyz=s400-c');
for (const [name, url] of [
  ['other host', 'https://evil.example.com/a.jpg'],
  ['look-alike host', 'https://lh3.googleusercontent.com.evil.example/a.jpg'],
  ['http', 'http://lh3.googleusercontent.com/a/x'],
  ['port', 'https://lh3.googleusercontent.com:8443/a/x'],
  ['credentials', 'https://u:p@lh3.googleusercontent.com/a/x'],
  ['not a link', 'javascript:alert(1)'],
] as const) check(`refuses ${name}`, googlePictureUrl({ picture: url }) === null);
check('no picture in the sign-in record', googlePictureUrl({}) === null && googlePictureUrl(null) === null);

// ── bytes checks ──
check('sniff: png / jpeg', sniffImage(png) === 'png' && sniffImage(jpgWithExif) === 'jpeg');
check('sniff: html labelled as an image is refused', sniffImage(Buffer.from('<!doctype html><html>hello</html>')) === null);
check('sniff: svg is refused', sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')) === null);

{
  const f = fakeFetch({ status: 302, headers: { location: 'https://evil.example.com/x' } });
  const r = await fetchCapped(GOOD, f.impl);
  check('redirect: refused, not followed, manual mode', !r.ok && r.reason === 'redirect' && f.calls.length === 1 && f.calls[0].init.redirect === 'manual', r);
}
{
  const f = fakeFetch({ status: 200, body: Buffer.alloc(MAX_BYTES + 10), headers: { 'content-length': String(MAX_BYTES + 10) } });
  const r = await fetchCapped(GOOD, f.impl);
  check('too large by its header: refused', !r.ok && r.reason === 'too_large', r);
}
{
  const f = fakeFetch({ status: 200, body: Buffer.alloc(MAX_BYTES + 10) }); // no length header: counted while reading
  const r = await fetchCapped(GOOD, f.impl);
  check('too large while reading (no header): refused', !r.ok && r.reason === 'too_large', r);
}
{
  const f = fakeFetch((_u, init) => new Promise<Resp>((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))));
  const t0 = Date.now();
  const r = await fetchCapped(GOOD, f.impl, { timeoutMs: 150 });
  check('timeout: gives up, retry later', !r.ok && r.reason === 'network' && r.retry === true && Date.now() - t0 < 2000, r);
}

// ── the whole import ──
{
  const w = world();
  const f = fakeFetch({ status: 200, body: jpgWithExif, headers: { 'content-type': 'image/jpeg' } });
  const r = await call(w, f);
  const up = w.db.uploads[0];
  const meta = up ? await sharp(up.bytes).metadata() : null;
  check('imports: 200, imported, link on the profile', r.status === 200 && r.json.status === 'imported' && w.db.avatar === r.json.avatarUrl, r);
  check('stored where the profile guard accepts it', avatarAllowed(String(w.db.avatar), U), w.db.avatar);
  check('file name social-media/<uid>/avatar_google_<ts>.jpg', up?.path === `${U}/avatar_google_1700000000000.jpg`, up?.path);
  check('re-encoded 400×400 JPEG without metadata', meta?.format === 'jpeg' && meta.width === 400 && meta.height === 400 && !meta.exif && !meta.icc && !meta.xmp, meta && { f: meta.format, w: meta.width, exif: !!meta.exif });
  check('recorded once as imported', w.db.records.join() === 'imported');
  check('fetched only the Google link', f.calls.length === 1 && f.calls[0].url.startsWith('https://lh3.googleusercontent.com/'));
  const again = await call(w, f);
  check('second call: nothing fetched again', again.json.status === 'has_photo' && f.calls.length === 1, again.json);
}
{
  const w = world({ imported: 'refused' });
  const f = fakeFetch({ status: 200, body: png });
  const r = await call(w, f);
  check('already decided: never tried again', r.json.status === 'already' && f.calls.length === 0, r.json);
}
{
  const w = world({ avatar: `https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/${U}/avatar_1.jpg` });
  const f = fakeFetch({ status: 200, body: png });
  const r = await call(w, f);
  check('has a photo: left alone, nothing fetched', r.json.status === 'has_photo' && f.calls.length === 0 && w.db.records.length === 0, r.json);
}
{
  const w = world({ raceAvatar: `https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/${U}/mine.jpg` });
  const f = fakeFetch({ status: 200, body: png });
  const r = await call(w, f);
  check('photo picked meanwhile wins; the copy is removed', r.json.status === 'has_photo' && w.db.avatar!.endsWith('/mine.jpg') && w.db.removed.length === 1, { r: r.json, db: w.db.avatar });
}
{
  const w = world({ meta: { full_name: 'X' } });
  const f = fakeFetch({ status: 200, body: png });
  const r = await call(w, f);
  check('no Google picture: recorded, nothing fetched', r.json.status === 'no_picture' && f.calls.length === 0 && w.db.records.join() === 'no_picture', r.json);
}
{
  const w = world({ meta: { picture: 'https://evil.example.com/x.jpg' } });
  const f = fakeFetch({ status: 200, body: png });
  const r = await call(w, f);
  check('sign-in record with a foreign host: nothing fetched', r.json.status === 'no_picture' && f.calls.length === 0, r.json);
}
{
  const w = world();
  const f = fakeFetch({ status: 200, body: Buffer.from('<html>not an image</html>'), headers: { 'content-type': 'image/jpeg' } });
  const r = await call(w, f);
  check('wrong type behind an image label: refused and recorded', r.json.status === 'refused' && w.db.avatar === null && w.db.records.join() === 'refused', r.json);
}
{
  const w = world();
  const f = fakeFetch({ status: 200, body: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]) });
  const r = await call(w, f);
  check('JPEG header but broken file: refused', r.json.status === 'refused' && w.db.avatar === null, r.json);
}
{
  const w = world();
  const f = fakeFetch({ status: 503 });
  const r = await call(w, f);
  check('Google 503: retry later, not recorded', r.json.status === 'retry_later' && w.db.records.length === 0, r.json);
}
{
  const w = world({ uploadError: true });
  const f = fakeFetch({ status: 200, body: png });
  const r = await call(w, f);
  check('upload fails: retry later, profile untouched', r.json.status === 'retry_later' && w.db.avatar === null && w.db.records.length === 0, r.json);
}
{
  const w = world();
  const f = fakeFetch({ status: 200, body: png });
  const r = await call(w, f, { body: { url: 'https://evil.example.com/x.jpg', userId: '00000000-0000-4000-8000-0000000000bb' } });
  check('the request body is ignored (no URL or user from the phone)', r.json.status === 'imported' && f.calls[0].url.startsWith('https://lh3.googleusercontent.com/') && w.db.uploads[0].path.startsWith(U), r.json);
}
{
  const w = world({ badToken: true });
  const f = fakeFetch({ status: 200, body: png });
  const a = await call(w, f);
  const b = await call(world(), f, { auth: '' });
  const c = await call(world(), f, { method: 'GET' });
  const d = await call(world({ noAdmin: true }), f);
  check('bad token 401, no token 401, GET 405, not configured 503; nothing fetched',
    a.status === 401 && b.status === 401 && c.status === 405 && d.status === 503 && f.calls.length === 0, [a.status, b.status, c.status, d.status]);
}
check('public link shape', publicAvatarUrl(`${U}/a.jpg`) === `https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/${U}/a.jpg`);

// ── app side: when the phone asks ──
const base = { authenticated: true, uid: U, onboardingCompleted: true, avatarUrl: null, providers: ['google'], alreadyDone: false };
check('app asks: Google account, onboarded, no photo', shouldImportGoogleAvatar(base));
check('app asks: stock portrait counts as no photo', shouldImportGoogleAvatar({ ...base, avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=400' }));
check('app waits during onboarding (off the sign-in path)', !shouldImportGoogleAvatar({ ...base, onboardingCompleted: false }));
check('app skips: email account', !shouldImportGoogleAvatar({ ...base, providers: ['email'] }));
check('app skips: already has a photo', !shouldImportGoogleAvatar({ ...base, avatarUrl: `https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/${U}/a.jpg` }));
check('app skips: decided before on this phone', !shouldImportGoogleAvatar({ ...base, alreadyDone: true }));
check('app skips: signed out', !shouldImportGoogleAvatar({ ...base, authenticated: false, uid: null }));
check('final answers stop the asking; retry_later does not',
  ['imported', 'already', 'has_photo', 'no_picture', 'refused'].every(isFinalImportStatus) && !isFinalImportStatus('retry_later') && !isFinalImportStatus(undefined));

// ── app side stays harmless while the endpoint isn't deployed (owner, 1.1.1): source checks ──
{
  const { readFileSync } = await import('node:fs');
  const app = readFileSync('src/features/profile/importGoogleAvatar.ts', 'utf8');
  const once = app.slice(app.indexOf('async function importOnce('), app.indexOf('async function importRequest('));
  check('import call never throws (try/catch around the request) and has a timeout',
    /try \{\s*await importRequest\(uid, ctrl\?\.signal\);\s*\} catch \{/.test(once) && once.includes('ctrl.abort()') && /IMPORT_TIMEOUT_MS = 15_000/.test(app));
  check('a failed answer (404 / 405 / 5xx) is not remembered: asked again next launch',
    /if \(!r\.ok\) return;/.test(app) && app.indexOf('if (!r.ok) return;') < app.indexOf('markDone(uid);'));
  check('the decision step cannot leave an unhandled rejection', /const check = async \(\) => \{\s*try \{\s*await decide\(\);\s*\} catch \{/.test(app));
  check('nothing is shown to the user (no toast, alert or error UI)', !/toast|alert\(|showError|setError/i.test(app));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
