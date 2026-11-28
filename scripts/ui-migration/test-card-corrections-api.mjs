// Offline test for /api/cards/correct ("Wrong car?", DECISIONS D48). No network: the handler (the JS copy Vercel runs)
// gets a fetch stand-in answering Supabase Auth, the RPCs and Storage like the live project would. Also checks the JS
// copy matches the TypeScript source.
// Run: node scripts/ui-migration/test-card-corrections-api.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler, { ERRORS } from '../../api/cards/correct.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`); };

const UID = '00000000-0000-4000-8000-0000000000aa';
const CARD = '00000000-0000-4000-8000-0000000000c1';
const GOOD = 'fixture-good-token';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const PHOTO = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')}`;

function fakeSupabase({ rpcError = null, adult = false, owner = UID, expired = [] } = {}) {
  const calls = [];
  const files = new Set();
  const impl = async (url, init = {}) => {
    const u = new URL(typeof url === 'string' ? url : url.url);
    const headers = new Headers(init.headers || {});
    const body = init.body && typeof init.body === 'string' ? (() => { try { return JSON.parse(init.body); } catch { return init.body; } })() : init.body;
    calls.push({ path: u.pathname, method: init.method || 'GET', auth: headers.get('authorization'), apikey: headers.get('apikey'), body });
    if (u.pathname === '/auth/v1/user') {
      return headers.get('authorization') === `Bearer ${GOOD}` ? json(200, { id: UID, aud: 'authenticated', role: 'authenticated' }) : json(401, { msg: 'invalid JWT' });
    }
    if (u.pathname === '/rest/v1/rpc/apex_is_adult') return json(200, adult);
    if (u.pathname === '/rest/v1/rpc/apex_expired_correction_photos') return json(200, expired);
    if (u.pathname === '/rest/v1/rpc/apex_clear_correction_photo') return json(200, null);
    if (u.pathname === '/rest/v1/garage') return json(200, { image_url: PHOTO, user_id: owner });
    if (u.pathname.startsWith('/storage/v1/object/correction-photos/') && (init.method || 'GET') === 'POST') {
      files.add(decodeURIComponent(u.pathname.replace('/storage/v1/object/correction-photos/', ''))); return json(200, { Key: 'x' });
    }
    if (u.pathname === '/storage/v1/object/correction-photos' && init.method === 'DELETE') {
      for (const p of (body?.prefixes || [])) files.delete(p); return json(200, []);
    }
    if (u.pathname === '/rest/v1/rpc/apex_card_correction') {
      if (rpcError) return json(400, { code: 'P0001', message: rpcError });
      const b = body;
      if (b.p_action === 'revert') return json(200, { ok: true, identity_source: 'ai', identity: null, corrections_left_for_card: 1, corrections_left_today: 27 });
      return json(200, { ok: true, identity_source: 'user', photo_stored: !!b.p_photo_path && adult,
        identity: { make: b.p_make, model: b.p_model, generation: b.p_generation, registry_id: b.p_registry_id, is_other: b.p_is_other },
        corrections_left_for_card: 2, corrections_left_today: 29 });
    }
    return json(404, { message: `unexpected ${u.pathname}` });
  };
  return { impl, calls, files };
}

function mockRes() {
  return { statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; },
    status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
}
const call = async (body, { token = GOOD, fake = fakeSupabase(), method = 'POST' } = {}) => {
  const res = mockRes();
  await handler({ method, headers: token ? { authorization: `Bearer ${token}` } : {}, body }, res, fake.impl);
  return { res, fake };
};

process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-service-key';
const PICK = { action: 'correct', cardId: CARD, make: 'Ferrari', model: 'SF90 Spider', generation: 'F173', registryId: 'ferrari-sf90-spider' };

delete process.env.CARD_CORRECTIONS;
let { res, fake } = await call(PICK);
check('flag unset → 404 CORRECTIONS_OFF ("Not available right now"), nothing called', res.statusCode === 404 && res.body.code === 'CORRECTIONS_OFF' && fake.calls.length === 0, JSON.stringify(res.body));
process.env.CARD_CORRECTIONS = 'off';
({ res } = await call(PICK));
check('flag off → 404', res.statusCode === 404);
process.env.CARD_CORRECTIONS = 'on';

({ res } = await call(PICK, { method: 'GET' }));
check('GET → 405', res.statusCode === 405);
({ res, fake } = await call(PICK, { token: null }));
check('no token → 401, nothing called', res.statusCode === 401 && fake.calls.length === 0);
({ res } = await call(PICK, { token: 'bad' }));
check('bad token → 401', res.statusCode === 401);
({ res } = await call({ ...PICK, cardId: 'not-a-uuid' }));
check('bad card id → 400', res.statusCode === 400);
({ res } = await call({ ...PICK, action: 'delete' }));
check('unknown action → 400', res.statusCode === 400);

({ res, fake } = await call(PICK));
const rpcCall = fake.calls.find(c => c.path === '/rest/v1/rpc/apex_card_correction');
check('correct → 200, response shape', res.statusCode === 200 && res.body.ok === true && res.body.identity_source === 'user' && res.body.identity.model === 'SF90 Spider' && res.body.identity.generation === 'F173' && res.body.identity.registryId === 'ferrari-sf90-spider' && res.body.correctionsLeftForCard === 2 && res.body.correctionsLeftToday === 29, JSON.stringify(res.body));
check('RPC called with the service key and the verified user id (not one from the body)', rpcCall && rpcCall.apikey === 'fixture-service-key' && rpcCall.body.p_user_id === UID && rpcCall.body.p_card_id === CARD, JSON.stringify(rpcCall));
check('no garage, profile or ledger write by the endpoint', !fake.calls.some(c => /\/rest\/v1\/(garage|profiles|economy_ledger|scan_receipts)/.test(c.path) && c.method !== 'GET'));
check('no photo touched without opt-in', !fake.calls.some(c => c.path.startsWith('/storage/') && c.method === 'POST') && !fake.calls.some(c => c.path === '/rest/v1/rpc/apex_is_adult'));

({ res } = await call({ ...PICK, userId: '00000000-0000-4000-8000-0000000000ff' }));
check('a user id in the body is ignored', res.statusCode === 200);

({ res, fake } = await call({ action: 'correct', cardId: CARD, other: true, make: 'Aptera Paradigm', model: 'ignored', generation: 'x' }));
const otherCall = fake.calls.find(c => c.path === '/rest/v1/rpc/apex_card_correction');
check('"Other": free text sent as the name, model / generation / registry cleared', res.statusCode === 200 && otherCall.body.p_is_other === true && otherCall.body.p_make === 'Aptera Paradigm' && otherCall.body.p_model === '' && otherCall.body.p_generation === null && otherCall.body.p_registry_id === null, JSON.stringify(otherCall.body));

({ res } = await call({ action: 'revert', cardId: CARD }));
check('revert → 200, AI identity', res.statusCode === 200 && res.body.identity_source === 'ai' && res.body.identity === null, JSON.stringify(res.body));

for (const [code, [status, msg]] of Object.entries(ERRORS)) {
  if (code === 'invalid_action') continue;
  ({ res } = await call(PICK, { fake: fakeSupabase({ rpcError: `apex:${code}` }) }));
  check(`database error apex:${code} → ${status} "${msg.slice(0, 40)}…"`, res.statusCode === status && res.body.code === code && res.body.error === msg, JSON.stringify(res.body));
}
({ res } = await call(PICK, { fake: fakeSupabase({ rpcError: 'something exploded' }) }));
check('unknown database error → 500, no details leaked', res.statusCode === 500 && !/exploded/.test(JSON.stringify(res.body)));

// photo: opted in but not an adult → nothing uploaded
({ res, fake } = await call({ ...PICK, sharePhoto: true }, { fake: fakeSupabase({ adult: false }) }));
check('opt-in but not an adult → no upload, nothing stored', res.statusCode === 200 && res.body.photoShared === false && fake.files.size === 0 && !fake.calls.some(c => c.path.startsWith('/storage/v1/object/correction-photos/')));
// adult + opt-in → file in the private bucket under the user's folder
({ res, fake } = await call({ ...PICK, sharePhoto: true }, { fake: fakeSupabase({ adult: true }) }));
const files = [...fake.files];
check('adult + opt-in → one file in correction-photos/<user id>/, path passed to the RPC', res.body.photoShared === true && files.length === 1 && files[0].startsWith(`${UID}/${CARD}-`), JSON.stringify({ files, body: res.body }));
// adult + opt-in but the correction is refused → the uploaded file is removed again
({ res, fake } = await call({ ...PICK, sharePhoto: true }, { fake: fakeSupabase({ adult: true, rpcError: 'apex:card_limit' }) }));
check('refused correction → the uploaded photo is removed again', res.statusCode === 429 && fake.files.size === 0, JSON.stringify([...fake.files]));
// someone else's card: the photo is never copied
({ res, fake } = await call({ ...PICK, sharePhoto: true }, { fake: fakeSupabase({ adult: true, owner: '00000000-0000-4000-8000-0000000000bb' }) }));
check('photo of a card you do not own is never copied', fake.files.size === 0);
// expired photos are removed with each call
({ res, fake } = await call(PICK, { fake: fakeSupabase({ expired: [`${UID}/old.jpg`] }) }));
check('expired photos (12 months) are removed and their rows cleared', fake.calls.some(c => c.path === '/storage/v1/object/correction-photos' && c.method === 'DELETE' && c.body?.prefixes?.includes(`${UID}/old.jpg`)) && fake.calls.some(c => c.path === '/rest/v1/rpc/apex_clear_correction_photo'));

delete process.env.SUPABASE_SERVICE_ROLE_KEY;
({ res } = await call(PICK));
check('no service key configured → 503, nothing claimed', res.statusCode === 503);

// the JS copy is the TypeScript source with types removed
const ts = fs.readFileSync(path.join(repo, 'src/api/cards/correct.ts'), 'utf8');
const js = fs.readFileSync(path.join(repo, 'api/cards/correct.js'), 'utf8');
const msgs = [...ts.matchAll(/\[(\d{3}), '((?:[^'\\]|\\.)+)'\]/g)].map(m => m[2].replace(/\\'/g, "'"));
check('every error message in the TS source is in the JS copy', msgs.length === 7 && msgs.every(m => js.includes(m)), `${msgs.length} found; missing: ${msgs.filter(m => !js.includes(m)).join(' | ')}`);
check('JS copy has the flag check and the service-role-only call', js.includes("CARD_CORRECTIONS !== \"on\"") && js.includes('apex_card_correction'));

console.log(failed ? `\n${failed} FAILED, ${passed} passed` : `\nALL PASSED (${passed})`);
process.exitCode = failed ? 1 : 0;
