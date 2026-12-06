// Offline test for protected-change window 2 (A3.1 / A3.2, review fix 1; DECISIONS D24, D26, D27).
// 1. /api/scans/ingest is retired: 410, no fetch at all.
// 2. /api/analyze calls consume_scan_quota once per request, before any AI call, with the right caps; over-cap,
//    guest-cap and network-cap answers are 429 with no AI call; an unknown refusal, an RPC error or a broken answer is
//    503 "Scanner is busy" (fails closed); the kill switch GLOBAL_DAILY_SCAN_BUDGET=0 reaches the RPC as 0.
// No network: globalThis.fetch is replaced before the bundles are imported. Any request that is not the fake Supabase
// is recorded as "external" and fails (so a real AI call is impossible).
// Run: node scripts/ui-migration/test-scan-quota.mjs
const SUPA = 'http://supabase.test';
process.env.SUPABASE_URL = SUPA;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-service-role';
process.env.VISION_PROVIDER = 'cloudflare';
delete process.env.VISION_SCANNING_ENABLED;
delete process.env.CLOUDFLARE_SCANNING_ENABLED;
delete process.env.CLOUDFLARE_ACCOUNT_ID;
delete process.env.CLOUDFLARE_AUTH_TOKEN;
delete process.env.GEMINI_API_KEY;

const UID = '00000000-0000-4000-8000-0000000000aa';
const GOOD = 'fixture-good-token';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const state = { calls: [], quota: () => json(200, { allowed: true, code: 'OK', cap: 10, is_pro: false, remaining: 7 }) };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(typeof url === 'string' ? url : url.url ?? String(url));
  const body = init.body && typeof init.body === 'string' ? (() => { try { return JSON.parse(init.body); } catch { return null; } })() : null;
  if (u.origin !== SUPA) {
    state.calls.push({ kind: 'external', host: u.host });
    throw new Error(`external request blocked in test: ${u.host}`);
  }
  state.calls.push({ kind: 'supabase', path: u.pathname, body });
  if (u.pathname === '/auth/v1/user') {
    const auth = new Headers(init.headers || {}).get('authorization');
    return auth === `Bearer ${GOOD}` ? json(200, { id: UID, aud: 'authenticated', role: 'authenticated' }) : json(401, { msg: 'invalid JWT' });
  }
  if (u.pathname === '/rest/v1/rpc/check_and_consume_rate_limit') return json(200, { allowed: true, remaining: 29, reset_seconds: 60 });
  if (u.pathname === '/rest/v1/rpc/consume_scan_quota') return state.quota(body);
  return json(404, { message: `unexpected ${u.pathname}` });
};

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

function call(handler, { token, ip = '203.0.113.7', body, method = 'POST' } = {}) {
  return new Promise(resolve => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(k, v) { headers[k.toLowerCase()] = v; return this; },
      getHeader(k) { return headers[k.toLowerCase()]; },
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ status: this.statusCode, body: payload, headers }); return this; },
      send(payload) { resolve({ status: this.statusCode, body: payload, headers }); return this; },
      end() { resolve({ status: this.statusCode, body: null, headers }); return this; },
    };
    const req = {
      method,
      headers: { 'x-vercel-forwarded-for': ip, origin: 'http://localhost', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      socket: { remoteAddress: '127.0.0.1' },
      body: body ?? { imageBase64: 'A'.repeat(400), mimeType: 'image/jpeg', idempotencyKey: `k-${Math.random()}` },
    };
    const timer = setTimeout(() => resolve({ status: 'timeout', body: null, headers }), 20000);
    Promise.resolve(handler(req, res)).catch(e => resolve({ status: 'threw', body: String(e), headers })).finally(() => clearTimeout(timer));
  });
}

const quietly = async fn => {
  const saved = [console.log, console.warn, console.error, console.info];
  console.log = console.warn = console.error = console.info = () => {};
  try { return await fn(); } finally { [console.log, console.warn, console.error, console.info] = saved; }
};
const quotaCalls = () => state.calls.filter(c => c.path === '/rest/v1/rpc/consume_scan_quota');
const external = () => state.calls.filter(c => c.kind === 'external');

// ---- 1. ingest retired ----
{
  const { default: ingest } = await import('../../api/scans/ingest.js');
  state.calls = [];
  const r = await quietly(() => call(ingest, { body: { imageDataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(400), userId: 'x' } }));
  check('ingest: 410 ENDPOINT_RETIRED', r.status === 410 && r.body?.code === 'ENDPOINT_RETIRED', JSON.stringify(r));
  check('ingest: no-store', r.headers['cache-control'] === 'no-store');
  check('ingest: no request at all (no AI, no database)', state.calls.length === 0, JSON.stringify(state.calls));
  const g = await quietly(() => call(ingest, { method: 'GET' }));
  check('ingest: GET also 410', g.status === 410);
}

// ---- 2. analyze quota ----
const { default: analyze } = await import('../../api/analyze.js');

async function scenario(name, quota, opts, expect) {
  state.calls = [];
  state.quota = quota;
  const r = await quietly(() => call(analyze, opts));
  expect(r);
  return r;
}

await scenario('signed-in over the free cap', () => json(200, { allowed: false, code: 'USER_DAILY_LIMIT_EXCEEDED', cap: 10, is_pro: false, remaining: 0, resets_at: '2026-11-23T00:00:00Z' }), { token: GOOD }, r => {
  check('free cap: 429 USER_DAILY_LIMIT_EXCEEDED', r.status === 429 && r.body?.code === 'USER_DAILY_LIMIT_EXCEEDED', JSON.stringify(r.body));
  check('free cap: text says 10', /limit of 10 scans/.test(r.body?.error || ''), r.body?.error);
  check('free cap: cap 10, isPro false, resetsAt passed', r.body?.cap === 10 && r.body?.isPro === false && r.body?.resetsAt === '2026-11-23T00:00:00Z');
  check('free cap: no AI call', external().length === 0, JSON.stringify(external()));
  const q = quotaCalls();
  check('free cap: quota RPC called once', q.length === 1, String(q.length));
  const a = q[0]?.body || {};
  check('free cap: RPC args (user, IP, caps 10/30/500/3/100/100)', a.p_user_id === UID && a.p_client_ip === '203.0.113.7' && a.p_free_cap === 10 && a.p_pro_cap === 30 && a.p_global_cap === 500 && a.p_guest_ip_cap === 3 && a.p_guest_pool_cap === 100 && a.p_ip_cap === 100, JSON.stringify(a));
});

await scenario('Pro over 30', () => json(200, { allowed: false, code: 'USER_DAILY_LIMIT_EXCEEDED', cap: 30, is_pro: true, remaining: 0 }), { token: GOOD }, r => {
  check('Pro cap: 429 with 30 and isPro true', r.status === 429 && r.body?.cap === 30 && r.body?.isPro === true && /limit of 30 scans/.test(r.body?.error || ''), JSON.stringify(r.body));
  check('Pro cap: no AI call', external().length === 0);
});

// Protected window 7 (Update 1, 2026-12-06): the monthly Pro cap has its own code and message.
await scenario('Pro over the monthly cap', () => json(200, { allowed: false, code: 'USER_MONTHLY_LIMIT_EXCEEDED', scope: 'month', cap: 300, month_cap: 300, is_pro: true, remaining: 0, remaining_month: 0, resets_at: '2027-01-01T00:00:00Z' }), { token: GOOD }, r => {
  check('monthly cap: 429 USER_MONTHLY_LIMIT_EXCEEDED (not 503 SCANNER_BUSY)', r.status === 429 && r.body?.code === 'USER_MONTHLY_LIMIT_EXCEEDED', JSON.stringify(r.body));
  check('monthly cap: exact text "monthly scan limit of 300 scans. Limit resets on the 1st."', r.body?.error === 'You have reached your monthly scan limit of 300 scans. Limit resets on the 1st.', r.body?.error);
  check('monthly cap: cap 300, isPro true, resetsAt = 1st of next month', r.body?.cap === 300 && r.body?.isPro === true && r.body?.resetsAt === '2027-01-01T00:00:00Z', JSON.stringify(r.body));
  check('monthly cap: no AI call', external().length === 0, JSON.stringify(external()));
});

await scenario('guest over the IP cap', () => json(200, { allowed: false, code: 'GUEST_DAILY_LIMIT_EXCEEDED', cap: 3 }), { ip: '198.51.100.9' }, r => {
  check('guest: 429 "Sign in to keep scanning today."', r.status === 429 && r.body?.error === 'Sign in to keep scanning today.', JSON.stringify(r.body));
  const a = quotaCalls()[0]?.body || {};
  check('guest: RPC gets user null and the trusted IP', a.p_user_id === null && a.p_client_ip === '198.51.100.9', JSON.stringify(a));
  check('guest: no auth call, no AI call', !state.calls.some(c => c.path === '/auth/v1/user') && external().length === 0);
});

await scenario('guest pool used up', () => json(200, { allowed: false, code: 'GUEST_BUDGET_EXHAUSTED' }), {}, r => {
  check('guest pool: 429 sign-in text', r.status === 429 && r.body?.error === 'Sign in to keep scanning today.');
});

await scenario('network cap', () => json(200, { allowed: false, code: 'IP_DAILY_LIMIT_EXCEEDED', cap: 100 }), { token: GOOD }, r => {
  check('network cap: 429 network text', r.status === 429 && /this network/.test(r.body?.error || ''), JSON.stringify(r.body));
});

for (const [label, quota] of [
  ['global budget reached (unknown code)', () => json(200, { allowed: false, code: 'GLOBAL_BUDGET_EXHAUSTED' })],
  ['RPC error (function missing / no service key)', () => json(404, { code: 'PGRST202', message: 'Could not find the function' })],
  ['RPC 500', () => json(500, { message: 'boom' })],
  ['broken answer (no allowed field)', () => json(200, { ok: true })],
  ['network failure to the database', () => { throw new Error('ECONNRESET'); }],
]) {
  await scenario(label, quota, { token: GOOD }, r => {
    check(`${label}: 503 SCANNER_BUSY "Scanner is busy, try again later."`, r.status === 503 && r.body?.code === 'SCANNER_BUSY' && r.body?.error === 'Scanner is busy, try again later.' && r.body?.maintenance === false, JSON.stringify(r));
    check(`${label}: no AI call`, external().length === 0, JSON.stringify(external()));
  });
}

await scenario('allowed', () => json(200, { allowed: true, code: 'OK', cap: 10, is_pro: false, remaining: 7 }), { token: GOOD }, r => {
  check('allowed: X-Scans-Remaining 7', r.headers['x-scans-remaining'] === '7', JSON.stringify(r.headers));
  const iq = state.calls.findIndex(c => c.path === '/rest/v1/rpc/consume_scan_quota');
  const ie = state.calls.findIndex(c => c.kind === 'external');
  check('allowed: quota counted before any AI request', iq >= 0 && (ie === -1 || iq < ie), `quota@${iq}, external@${ie}`);
  check('allowed: quota RPC called exactly once', quotaCalls().length === 1, String(quotaCalls().length));
  check('allowed: not refused by the quota step', r.status !== 429 && r.body?.code !== 'SCANNER_BUSY', JSON.stringify(r.body)?.slice(0, 200));
});

// kill switch and env overrides (read per request)
process.env.GLOBAL_DAILY_SCAN_BUDGET = '0';
process.env.USER_DAILY_SCAN_CAP = '12';
process.env.PRO_DAILY_SCAN_CAP = '40';
await scenario('kill switch', () => json(200, { allowed: false, code: 'GLOBAL_BUDGET_EXHAUSTED' }), { token: GOOD }, r => {
  const a = quotaCalls()[0]?.body || {};
  check('kill switch: GLOBAL_DAILY_SCAN_BUDGET=0 reaches the RPC as 0 (not the 500 default)', a.p_global_cap === 0, JSON.stringify(a));
  check('env: USER_DAILY_SCAN_CAP=12 and PRO_DAILY_SCAN_CAP=40 passed', a.p_free_cap === 12 && a.p_pro_cap === 40, JSON.stringify(a));
  check('kill switch: 503 busy, no AI call', r.status === 503 && external().length === 0);
});
process.env.GLOBAL_DAILY_SCAN_BUDGET = 'abc';
delete process.env.USER_DAILY_SCAN_CAP;
delete process.env.PRO_DAILY_SCAN_CAP;
await scenario('bad env value', () => json(200, { allowed: false, code: 'GLOBAL_BUDGET_EXHAUSTED' }), { token: GOOD }, r => {
  const a = quotaCalls()[0]?.body || {};
  check('env: a non-number budget falls back to the config value', Number.isFinite(a.p_global_cap) && a.p_global_cap > 0, JSON.stringify(a));
});
delete process.env.GLOBAL_DAILY_SCAN_BUDGET;

console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
